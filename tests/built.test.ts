/* What a base should be, and what every connected base should be.
 *
 *     node tests/built.test.ts
 *
 * `inspect` answers «what is wrong» and what it looked at. Without the second,
 * the only way a caller can say «46 notes» is to walk the base a second time
 * — and a second walk of the same thing diverges from the first silently.
 *
 * The sweep is here rather than in the CLI because it is a rule about what
 * every connected base should be, and the CLI is not the only shell that asks
 * (ADR-0009). Nothing here prints and nothing here decides an exit code.
 */
import "./machine-guard.ts";
import { apply, inspect, sweep } from "../shell/built.ts";
import { admit } from "../shell/notes.ts";
import { BUILT, BASE_FILE, KBDD, REGISTRY } from "../shell/paths.ts";
import type { Inspected, Swept } from "../shell/built.ts";
import { connect, ok, report, ROOT, temporary } from "./harness.ts";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

/* Two fixtures with different, known contents: a count asserted against a
   number somebody chose is a count a mutation can break. `atlas-fixture`
   declares five notes by name and owns no graphs, so a build has nothing to
   make for it: its artefacts are counted as none. */
const FIVE_NOTES = join(ROOT, "tests-e2e/atlas-fixture");
/* One note, and one artefact: that note, which carries the base's one diagram.
   Here so that «artefacts» cannot be read as «always none». */
const ONE_NOTE = join(ROOT, "tests-e2e/one-note-fixture");

async function counts(){
  const five = await inspect(HELD, FIVE_NOTES);
  ok("inspect says how many notes it read",
     five.counted?.notes === 5, `counted: ${JSON.stringify(five.counted)}`);
  ok("and how many artefacts it compared",
     five.counted?.artefacts === 0, `counted: ${JSON.stringify(five.counted)}`);

  const one = await inspect(HELD, ONE_NOTE);
  ok("a base of one note and one artefact is counted as itself",
     one.counted?.notes === 1 && one.counted?.artefacts === 1,
     `counted: ${JSON.stringify(one.counted)}`);
}

/* kb.html is built on an action, not by every build (ADR-0018). A build
   that wrote it would turn most bases on a machine red after any change to the
   page's template, over a file nobody opens or keeps. */
async function noWholePage(){
  const root = temporary("kbdd-");
  mkdirSync(join(root, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  const built = await apply(HELD, root);
  ok("a build does not write kb.html",
     !built.files.some((f) => f.path === BUILT.spa) && !existsSync(join(root, BUILT.spa)),
     JSON.stringify(built.files));
  writeFileSync(join(root, BUILT.spa), "a page from last week", "utf8");
  const seen = await inspect(HELD, root);
  ok("and a check says nothing of one left from before",
     !seen.drift.includes(BUILT.spa) && seen.counted.artefacts === built.files.length,
     JSON.stringify(seen));
}

/* A swept base's answer, when it has one. */
const answerOf = (swept: Swept<Inspected> | undefined) => (swept?.kind === "answered" ? swept.answer : undefined);

/* A file in `.kbdd/` that the tool does not build. A base keeps such a file
   until a person deletes it: the tool writes only what it builds, and what it
   does not build is not part of what a base must be. So such a file is no
   fault, and is not counted as an artefact either. */
async function leftoversIgnored(){
  const root = temporary("kbdd-");
  mkdirSync(join(root, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  const before = await inspect(HELD, root);
  const left = [join(KBDD, "other.html"), join(KBDD, "notes.txt")];
  for (const path of left) writeFileSync(join(root, path), "a file the tool did not write", "utf8");
  const seen = await inspect(HELD, root);
  ok("a file in .kbdd that the tool does not build is not a fault",
     !seen.drift.length && JSON.stringify(seen.counted) === JSON.stringify(before.counted),
     JSON.stringify(seen));
  ok("and a build leaves it where it is", (await apply(HELD, root)).files.every((f) => !left.includes(f.path))
     && left.every((path) => existsSync(join(root, path))));
}

/* The machine the tests own holds four connected bases, and the registry itself
   makes five: `connected()` puts it in the list, because it is a base like any
   other and goes stale like any other. */
const CONNECTED = "atlas-fixture,connections,kbdd,neighbour,one-note-fixture";

async function walksEverything(){
  const all = await sweep(HELD);
  ok("the sweep answers for every connected base",
     all.map((b) => b.name).sort().join(",") === CONNECTED,
     all.map((b) => b.name).sort().join(","));

  ok("including the registry itself, which nobody declared a neighbour",
     all.some((b) => b.name === "connections"), all.map((b) => b.name).join(","));

  const five = answerOf(all.find((b) => b.name === "atlas-fixture"));
  ok("and a base in the sweep says what its own check would say",
     five?.counted.notes === 5, JSON.stringify(five?.counted));
}

/* A name the registry holds and the disk does not.
 *
 * Ordinary, not broken: a clone on another machine has two of five connected,
 * and reddening that would make the sweep useless everywhere but here. Same
 * argument and same word as a link across a border nobody can follow
 * (ADR-0008), one level up. */
async function absentIsAway(){
  connect("gone", join(tmpdir(), "kbdd-no-base-was-ever-here"));
  const all = await sweep(HELD).catch((err) => {
    ok("the sweep survives a base that is not on disk", false, String(err.message));
    return [];
  });
  const gone = all.find((b) => b.name === "gone");
  ok("a base the registry names and the disk has not is absent, and nothing else",
     gone?.kind === "absent", JSON.stringify(gone));
  ok("and the sweep answers for the rest all the same",
     all.length === 6, all.map((b) => b.name).join(","));
}

/* On disk and unreadable. Unlike the one above this is a defect — something is
   wrong with that base and somebody has to look — but it is that base's defect,
   and a sweep that died on it would hide the state of every base after it. */
async function unreadableIsNamed(){
  const root = mkdtempSync(join(tmpdir(), "kbdd-unreadable-"));
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"), "types: [unclosed\n", "utf8");
  connect("unreadable", root);

  const all = await sweep(HELD).catch((err) => {
    ok("the sweep survives a base it cannot read", false, String(err.message));
    return [];
  });
  const bad = all.find((b) => b.name === "unreadable");
  ok("a base that cannot be read carries its refusal instead of throwing, and no answer",
     bad?.kind === "unreadable" && bad.why !== "", JSON.stringify(bad));
  ok("and every other base is still answered for",
     all.length === 7, all.map((b) => b.name).join(","));
  rmSync(root, { recursive: true, force: true });
}

/* The base hands its notes to the entities, so an entity's `note`
   is checked against what the base holds, and a note it holds passes. */
async function entityNotes(){
  const made = (note: string) => {
    const root = temporary("kbdd-");
    mkdirSync(join(root, KBDD, "data/schema"), { recursive: true });
    mkdirSync(join(root, KBDD, "data/entities"), { recursive: true });
    writeFileSync(join(root, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
    mkdirSync(join(root, "kb"), { recursive: true });
    writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
    writeFileSync(join(root, KBDD, "data/schema/s.yaml"), "id: s\ntitle: S\nentities:\n  thing: {}\n", "utf8");
    writeFileSync(join(root, KBDD, "data/entities/e.yaml"),
                  `schema: s\nentities:\n  - {id: x, type: thing, label: X, note: ${note}}\n`, "utf8");
    return root;
  };
  const kept = await inspect(HELD, made("kb/a.md"));
  ok("an entity whose note is a note of the base reads", kept.counted.notes === 1);
  let refused = "";
  try { await inspect(HELD, made("kb/ghost.md")); } catch (err){ refused = String((err as Error).message); }
  ok("an entity whose note is not there is refused by name", refused.includes("'kb/ghost.md' is not a note of this base"), refused);
}

/* A diagram is written into one of the base's own notes and nowhere else. A
   cloned base whose graph or measure named a path outside it, a file of the
   project that is not knowledge, or a note that is a link out of the base,
   would make `kbdd build` (and every `save_note`, which rebuilds) write a
   generated block there, with text the data chooses. Refused before anything is
   read or written. */
async function targetsStayInside(){
  const made = (target: string, kind: "graph" | "measure") => {
    const root = temporary("kbdd-target-");
    const base = join(root, "base");
    mkdirSync(join(base, KBDD, "data/graphs"), { recursive: true });
    mkdirSync(join(base, KBDD, "data/measures"), { recursive: true });
    writeFileSync(join(base, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
    mkdirSync(join(base, "kb/.hidden"), { recursive: true });
    writeFileSync(join(base, "kb/a.md"), "# A\n", "utf8");
    writeFileSync(join(base, "kb/.hidden/h.md"), "# H\n", "utf8");
    writeFileSync(join(base, "README.md"), "# Not knowledge\n", "utf8");
    writeFileSync(join(root, "victim.md"), "# Victim\n", "utf8");
    symlinkSync(join(root, "victim.md"), join(base, "kb/away.md"));
    if (kind === "graph")
      writeFileSync(join(base, KBDD, "data/graphs/one.yaml"),
                    `id: one\ntitle: One\ntarget_note: ${JSON.stringify(target)}\nnodes:\n  - {id: a, label: A}\n`, "utf8");
    else
      writeFileSync(join(base, KBDD, "data/measures/m.yaml"),
                    `id: m\ntitle: M\nkind: cross-base\ntarget_note: ${JSON.stringify(target)}\n`, "utf8");
    return { root, base };
  };
  const refusals: [string, string][] = [
    ["../victim.md", "climbs"], ["kb/away.md", "does not resolve inside"], ["README.md", "knowledge"],
    [join(tmpdir(), "x.md"), "base-relative"], [".kbdd/data/base.yaml", "ends in .md"], [".kbdd/x.md", "knowledge"],
    ["kb/.hidden/h.md", "not a note of this base"],
  ];
  for (const kind of ["graph", "measure"] as const)
    for (const [target, expect] of refusals){
      const { root, base } = made(target, kind);
      let refused = "";
      try { await apply(HELD, base); } catch (err){ refused = String((err as Error).message); }
      ok(`a ${kind} whose target_note is ${target} is refused (${expect})`, refused.includes(expect), refused || "built");
      ok(`and nothing was written outside the base or into it (${kind}, ${target})`,
         readFileSync(join(root, "victim.md"), "utf8") === "# Victim\n"
         && readFileSync(join(base, "README.md"), "utf8") === "# Not knowledge\n"
         && readFileSync(join(base, "kb/.hidden/h.md"), "utf8") === "# H\n"
         && readFileSync(join(base, BASE_FILE), "utf8") === "name: example\nknowledge: [kb]\n");
      let checked = "";
      try { await inspect(HELD, base); } catch (err){ checked = String((err as Error).message); }
      ok(`and a check refuses it too (${kind}, ${target})`, checked.includes(expect), checked || "checked");
    }
  for (const kind of ["graph", "measure"] as const){
    const { base } = made("kb/a.md", kind);
    const built = await apply(HELD, base);
    ok(`a ${kind} whose target_note is a note of the base is built`,
       built.files.some((f) => f.path === "kb/a.md" && f.changed), JSON.stringify(built.files));
  }
}

/* A type outside a declared vocabulary is a defect of the base, as an unmet
   demand is: thrown, `kbdd check` would exit 2, "could not read", name only the
   first such note and hide every other fault. So it is a fault among the others,
   each note named; the build still refuses it. */
async function strayTypes(){
  const root = temporary("kbdd-types-");
  mkdirSync(join(root, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE),
                "name: example\nknowledge: [kb]\ntypes:\n  - {id: adr, label: Decisions}\ndefault: adr\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "---\ntype: adrr\n---\n# A\n", "utf8");
  writeFileSync(join(root, "kb/b.md"), "---\ntype: nope\n---\n# B\n[x](missing.md)\n", "utf8");
  let seen: Inspected | null = null;
  let no = "";
  try { seen = await inspect(HELD, root); } catch (err){ no = String((err as Error).message); }
  ok("a check answers for a base with types outside its vocabulary", seen !== null, no);
  ok("and names every such note as unmet",
     seen?.unmet.map((u) => u.note).sort().join() === "kb/a.md,kb/b.md"
     && seen.unmet.every((u) => u.why.includes("is not declared by this base") && u.hand === u.note),
     JSON.stringify(seen?.unmet));
  ok("and still reports the other faults", seen?.broken.length === 1, JSON.stringify(seen?.broken));
  let refused = "";
  try { await apply(HELD, root); } catch (err){ refused = String((err as Error).message); }
  ok("a build refuses it, naming every note", refused.includes("kb/a.md") && refused.includes("kb/b.md"), refused);
}

/* A note in another encoding than UTF-8 is read with replacement characters.
   With no word of it, the page would send the decoded text back as what it
   opened, which matches the decoded disk, and the save would write U+FFFD over
   every byte that is not ASCII. So the check names the note, and nothing writes
   over it. */
async function notUtf8(){
  const root = temporary("kbdd-latin-");
  mkdirSync(join(root, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  const latin = Buffer.from("# caf\xe9\n", "latin1");
  writeFileSync(join(root, "kb/old.md"), latin);
  writeFileSync(join(root, "kb/new.md"), "# New\n", "utf8");
  const seen = await inspect(HELD, root);
  ok("a check names a note that is not UTF-8",
     seen.unmet.some((u) => u.note === "kb/old.md" && u.why.includes("not UTF-8")), JSON.stringify(seen.unmet));
  const page = readFileSync(join(root, "kb/old.md"), "utf8");
  let no = "";
  try { admit(HELD, root, "kb/old.md", "# café, saved\n", page); } catch (err){ no = String((err as Error).message); }
  ok("a save over it is refused", no.includes("not UTF-8"), no || "admitted");
  let agent = "";
  try { admit(HELD, root, "kb/old.md", "# café, saved\n"); } catch (err){ agent = String((err as Error).message); }
  ok("an agent's too", agent.includes("not UTF-8"), agent || "admitted");
  ok("and its bytes are as they were", readFileSync(join(root, "kb/old.md")).equals(latin));
  let built = "";
  try { await apply(HELD, root); } catch (err){ built = String((err as Error).message); }
  ok("a build refuses it too", built.includes("kb/old.md"), built || "built");
}

/* Ids are unique within a file, and two graphs in two files with one id and
   one target note would make one block: the second would replace the first, with
   the check green. One id is one block in a note, graphs, views and measures
   together. */
async function oneBlockOneId(){
  const root = temporary("kbdd-ids-");
  mkdirSync(join(root, KBDD, "data/graphs"), { recursive: true });
  writeFileSync(join(root, BASE_FILE), "name: example\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/t.md"), "# T\n", "utf8");
  for (const name of ["A", "B"])
    writeFileSync(join(root, KBDD, `data/graphs/${name}.yaml`),
                  `id: g\ntitle: ${name}\ntarget_note: kb/t.md\nnodes:\n  - {id: n${name}, label: ${name}}\n`, "utf8");
  let refused = "";
  try { await inspect(HELD, root); } catch (err){ refused = String((err as Error).message); }
  ok("two blocks with one id in one note are refused, naming both files",
     refused.includes("'g'") && refused.includes("A.yaml") && refused.includes("B.yaml"), refused || "checked");
}

/* A reading of the neighbours falls behind whenever a neighbour changes, and
   the base that holds it changed nothing. Counted as drift, it reddens a
   connections base at every new note in any base on the machine. So a note
   behind in its readings alone is named apart from drift, and a diagram behind
   is drift as before (ADR-0024).

   The base is a registry of its own, as a connections base is: it names its
   neighbour by a path, and nothing here touches the machine the suites share. */
async function staleReadingsAreNotDrift(){
  const near = temporary("kbdd-near-");
  mkdirSync(join(near, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(near, BASE_FILE), "name: near\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(near, "kb"), { recursive: true });
  writeFileSync(join(near, "kb/a.md"), "# A\n", "utf8");

  const root = temporary("kbdd-readings-");
  mkdirSync(join(root, KBDD, "data/measures"), { recursive: true });
  mkdirSync(join(root, KBDD, "data/graphs"), { recursive: true });
  writeFileSync(join(root, BASE_FILE),
                `name: connections\nknowledge: [measures.md, second.md, drawn.md]\nbases:\n  near: ${near}\n`, "utf8");
  /* Two measurements in two notes: each note is asked about its own. */
  for (const [id, target] of [["m", "measures.md"], ["n", "second.md"]])
    writeFileSync(join(root, KBDD, `data/measures/${id}.yaml`),
                  `id: ${id}\ntitle: M\nkind: cross-base\ntarget_note: ${target}\n`, "utf8");
  writeFileSync(join(root, "second.md"), "# Second\n", "utf8");
  const names = (paths: string[]) => [...paths].sort().join();
  const graph = (target: string, label: string) =>
    writeFileSync(join(root, KBDD, "data/graphs/g.yaml"),
                  `id: g\ntitle: G\ntarget_note: ${target}\nnodes:\n  - {id: a, label: ${label}}\n`, "utf8");
  graph("drawn.md", "A");
  writeFileSync(join(root, "measures.md"), "# Measures\n", "utf8");
  writeFileSync(join(root, "drawn.md"), "# Drawn\n", "utf8");

  const never = await inspect(root, root);
  ok("a measurement never built is drift: its block is not in the note",
     names(never.drift) === "drawn.md,measures.md,second.md" && !never.staleReadings.length, JSON.stringify(never));

  await apply(root, root);
  const fresh = await inspect(root, root);
  ok("a built base has no drift and no stale reading",
     !fresh.drift.length && !fresh.staleReadings.length, JSON.stringify(fresh));

  /* The neighbour gains a note: the table counts it, and this base is as it was. */
  writeFileSync(join(near, "kb/b.md"), "# B\n", "utf8");
  const behind = await inspect(root, root);
  ok("a neighbour's new note leaves each reading stale, and its note named",
     names(behind.staleReadings) === "measures.md,second.md", JSON.stringify(behind.staleReadings));
  ok("and it is not drift", !behind.drift.length, JSON.stringify(behind.drift));

  /* The base's own data changes too, in another note: that note is drift, and
     the stale reading beside it is still only stale. */
  graph("drawn.md", "B");
  const mixed = await inspect(root, root);
  ok("a diagram behind in another note is drift, beside the stale readings",
     names(mixed.drift) === "drawn.md" && names(mixed.staleReadings) === "measures.md,second.md",
     JSON.stringify(mixed));

  /* And in the same note: one file, behind in a reading and in a diagram, is
     drift and is not named twice. */
  graph("measures.md", "B");
  const both = await inspect(root, root);
  ok("a note behind in a reading and in a diagram is drift",
     names(both.drift) === "measures.md" && names(both.staleReadings) === "second.md", JSON.stringify(both));

  const built = await apply(root, root);
  ok("a build refreshes a stale reading, and says the note changed",
     built.files.some((f) => f.path === "measures.md" && f.changed), JSON.stringify(built.files));
  writeFileSync(join(near, "kb/c.md"), "# C\n", "utf8");
  const again = await inspect(root, root);
  ok("after it, a reading behind beside a diagram in step is stale and not drift",
     !again.drift.length && names(again.staleReadings) === "measures.md,second.md", JSON.stringify(again));
  const refreshed = await apply(root, root);
  ok("and a build of a base whose only difference is a stale reading writes it",
     refreshed.files.some((f) => f.path === "measures.md" && f.changed)
     && readFileSync(join(root, "measures.md"), "utf8").includes("| near | 3 |"),
     readFileSync(join(root, "measures.md"), "utf8"));
  const clean = await inspect(root, root);
  ok("and leaves nothing behind", !clean.drift.length && !clean.staleReadings.length, JSON.stringify(clean));
}

await counts();
await staleReadingsAreNotDrift();
await oneBlockOneId();
await notUtf8();
await strayTypes();
await targetsStayInside();
await entityNotes();
await noWholePage();
await leftoversIgnored();
await walksEverything();
await absentIsAway();
await unreadableIsNamed();
report();
