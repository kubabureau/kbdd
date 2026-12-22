/* The built artefacts a base should have, as data.
 *
 * A module of its own, not part of the CLI, because every shell needs the same
 * answers: a write through MCP has to rebuild the base it wrote into.
 * The base's root is an argument of each call, not a constant of the process,
 * so any shell can ask about any base without starting a subprocess.
 *
 * Nothing here prints and nothing here decides an exit code. Both are the
 * caller's, and they differ: the CLI writes lines for a person, the shell hands
 * an agent a list it can act on. What must not differ is the answer, and that
 * is why it is computed once, here.
 *
 * Still a shell: it reads files and writes files. Every rule it applies is the
 * core's.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type Base, outsideBase, outsideKnowledge } from "../core/base.ts";
import { Refused } from "../core/refusal.ts";

import { drawings } from "./assemble.ts";
import { writeAtomic } from "./atomic.ts";
import { block, inject } from "../core/block.ts";
import { type Mismatch, mismatch } from "../core/language.ts";
import type { Unmet } from "../core/required.ts";
import { MEASURES, sameButForReadings } from "../core/measures.ts";
import { isBase } from "./paths.ts";
import { connected, readOnlyAs, writable } from "./registry.ts";
import { type Unchecked, type BaseRead, dangling, neighbourAt, readBase, unmet } from "./read-base.ts";
import { leadsOutside } from "./walk.ts";

const read = (root: string, rel: string) => readFileSync(join(root, rel), "utf8");

/* The note a diagram is written into, when it is one of the base's own notes.
 *
 * The data names it, and the data comes with the base: a cloned base whose
 * graph names `../x`, a file of the project or a note that is a link out of the
 * base would make the build write a block there, with text the data chooses. So
 * it is held to the rules every other write into a note is held to, in the same
 * order (`admit` in `notes.ts`), and refused before anything is read. The last
 * question is the walk's: a note the base reads, which also leaves out a dot
 * folder under declared knowledge. */
function targetOf(root: string, base: Base, notes: Set<string>, source: string, path: string): string {
  const said = (refused: Refused) =>
    new Refused(refused.code, refused.params, `${source}: target_note: ${refused.message}`);
  const outside = outsideBase(path);
  if (outside) throw said(outside);
  const away = leadsOutside(root, path);
  if (away) throw said(away);
  if (!path.endsWith(".md"))
    throw said(new Refused("not-a-note", { path }, `a diagram is written only into a note, and a note ends in .md: ${path}`));
  const beyond = outsideKnowledge(base, path);
  if (beyond) throw said(beyond);
  if (!existsSync(join(root, path)))
    throw new Error(`${source}: target_note '${path}' does not exist. `
                    + "Notes are hand-written; create it first.");
  if (!notes.has(path))
    throw said(new Refused("not-a-note", { path }, `${path} is not a note of this base`));
  return path;
}

/* A file the base should have, as [path, content]. */
export type BuiltFile = [string, string];

/* What `outputs` answers: the files, and the base as it was read to make them. */
interface Outputs { files: BuiltFile[]; baseRead: BaseRead }

/* Every file the base should have, with the content it should hold. Nothing is
   written here: the build writes, `kbdd check` compares, and both ask this. */
export async function outputs(registry: string, root: string): Promise<Outputs> {
  /* A type outside the vocabulary is carried, so `inspect` can report it with
     every other fault; `apply` refuses it, and a note that is not UTF-8. */
  const baseRead = readBase(registry, root, {}, { strays: true });
  const files: BuiltFile[] = [];

  const blocks = drawings(baseRead.graphs);
  const notes = new Map<string, string>();
  const own = new Set(baseRead.payload.notes.map((n) => n.path));
  /* One id is one block in a note, graphs, views and measures together: ids
     are unique only within a file, and a second block of the same id in the
     same note would replace the first, with the check green. */
  const placed = new Map<string, string>();
  const place = (path: string, id: string, source: string) => {
    const key = `${path}\n${id}`;
    const first = placed.get(key);
    if (first !== undefined)
      throw new Error(`${source}: block '${id}' in ${path} is drawn by ${first} too; give one of them another id`);
    placed.set(key, source);
  };
  baseRead.graphs.forEach((graph, index) => {
    if (!graph.target_note) return;
    const path = targetOf(root, baseRead.base, own, graph.source, graph.target_note);
    place(path, graph.id, graph.source);
    const before = notes.get(path) ?? read(root, path);
    notes.set(path, inject(before, graph.id, block(graph.id, graph.source, blocks[index])));
  });
  /* A measurement reads the neighbours, so the neighbours are read — but only
     when something asks for one. A base with no measures never opens another. */
  if (baseRead.measures.length){
    const neighbours = Object.entries(baseRead.base.bases)
      .map(([name, said]) => [name, neighbourAt(registry, root, said)] as const)
      .filter((pair): pair is readonly [string, string] => pair[1] !== null)
      .map(([name, at]) => {
        const near = readBase(registry, at);
        return { name, notes: near.payload.notes, bases: near.base.bases };
      });
    for (const measure of baseRead.measures){
      const path = targetOf(root, baseRead.base, own, measure.source, measure.target_note);
      place(path, measure.id, measure.source);
      const before = notes.get(path) ?? read(root, path);
      notes.set(path, inject(before, measure.id,
        block(measure.id, measure.source, MEASURES[measure.kind](neighbours, baseRead.base.language))));
    }
  }

  for (const [path, text] of notes) files.push([path, text]);

  /* No page among them. `kb.html` embeds the text of every note, so as a built
     artefact it would go stale with any change to a note or to the page's
     template, and `kbdd check` would redden most bases over a file nobody
     opens. A person makes a page by an action: `kbdd spa` for a whole base, the
     Export action for a snapshot (ADR-0018). */
  return { files, baseRead };
}

/* How a file on disk stands to what the build gives it: as built; behind in
   nothing but what its measurements read; or out of step with the base's own
   sources. The second is not the third: a neighbour changed, the base did not
   (ADR-0024). */
type Standing = "built" | "stale-reading" | "drift";

/* What the build would change, and what it changed. One walk, so `apply` cannot
   diverge from the `inspect` that guards it. */
const compare = (root: string, { files, baseRead }: Outputs) => files.map(([path, text]) => {
  const full = join(root, path);
  const before = existsSync(full) ? readFileSync(full, "utf8") : null;
  const readings = baseRead.measures.filter((measure) => measure.target_note === path);
  const standing: Standing = before === text ? "built"
    : before !== null && sameButForReadings(before, text, readings) ? "stale-reading" : "drift";
  return { path, text, standing };
});

export async function apply(registry: string, root: string){
  /* Refused even when nothing is stale: building is a write, and a base this
     machine reads only is built by whoever writes it (ADR-0012). `inspect`
     writes nothing and is not guarded. */
  writable(registry, root);
  const built = await outputs(registry, root);
  const { baseRead } = built;
  if (baseRead.faults.length) throw new Error(baseRead.faults.map((u) => `${u.note}: ${u.why}`).join("\n"));
  /* A stale reading is written like drift: the build is what refreshes it. */
  const compared = compare(root, built);
  for (const file of compared) if (file.standing !== "built") writeAtomic(join(root, file.path), file.text);
  /* The files, and what the base calls itself — the same pair `inspect` answers
     with, so that the two verbs cannot disagree about what a base is named
     (ADR-0007). It costs nothing: the config was read to get here. */
  return { declares: baseRead.base.name,
           files: compared.map(({ path, standing }) => ({ path, changed: standing !== "built" })) };
}

/* Everything `kbdd check` asks of one base. Empty lists are the green answer,
   and the caller decides what green is worth. Declared rather than inferred
   from `inspect`, so a field added there is a change of this type that every
   shell reading it sees. The MCP shell writes `readOnly` as `read_only` and
   `staleReadings` as `stale_readings`, its wire names. */
export interface Inspected {
  counted: { notes: number; artefacts: number };
  declares: string | null;
  drift: string[];
  staleReadings: string[];
  broken: [string, string][];
  /* Those of `broken` whose note is there and lacks only the section the link
     names. Listed in `broken` too: a shell that counts red reads one list. */
  noSection: [string, string][];
  unchecked: Unchecked[];
  silent: boolean;
  unmet: Unmet[];
  outside: string[];
  readOnly: boolean;
  language?: Mismatch;
}

export async function inspect(registry: string, root: string): Promise<Inspected> {
  const built = await outputs(registry, root);
  const { baseRead } = built;
  const compared = compare(root, built);
  const links = dangling(registry, root, baseRead.payload.notes, baseRead.base.bases);
  /* The base language the notes are written in, when it is not the declared
     one. A notice, not a fault: absent when they agree, and no caller counts
     it red. */
  const language = mismatch(baseRead.base.language, baseRead.payload.notes.map((n) => n.body));
  return {
    /* What was looked at, so that saying so costs nobody a second walk. A caller
       that counted the notes itself would be a second answer to a question this
       one already answered, and two answers to one question diverge in
       silence (ADR-0009). */
    counted: { notes: baseRead.payload.notes.length, artefacts: built.files.length },
    /* What the base calls itself, which is its identity and the name a
       neighbour points at (ADR-0007). `null` when it declares none — then a
       caller falls back to something local, and says so by choosing. */
    declares: baseRead.base.name,
    drift: compared.filter((f) => f.standing === "drift").map((f) => f.path),
    /* The notes whose readings of the neighbours are behind them, and nothing
       else in the note is. A notice, not a fault: no caller counts it red, and
       the next build refreshes it (ADR-0024). */
    staleReadings: compared.filter((f) => f.standing === "stale-reading").map((f) => f.path),
    ...links,
    /* A neighbour nothing here could look up at all. Not absence — absence is an
       answer, and `absent` is what it is worth. This is silence: a base on this
       machine could not be read, so the one that would have declared the name is
       exactly the one that did not speak. The base under inspection may be
       spotless and the tool still cannot say its links land.

       Carried here rather than derived by each shell: `kbdd check` colours a line by
       it and the agent shell words a notice by it, and two derivations of one
       fact are two chances to disagree (ADR-0009). */
    silent: links.unchecked.some((u) => u.why.kind === "unreadable"),
    /* Only what the base declared it requires of a note; a base that declared
       nothing hears nothing of this (ADR-0001, ADR-0010). */
    unmet: [...baseRead.faults, ...unmet(baseRead.payload.notes, baseRead.base)],
    /* Links out of the base the walk did not follow. Not a fault: nothing the
       base declared is wrong, and what lies behind them is somebody else's. */
    outside: baseRead.outside,
    /* Whether this machine connected the base read-only. Drift in such a base
       is not built here — `apply` refuses it — but where the base is written,
       and a shell that told the person to build would send them into that
       refusal. The registry's to say, as in `bases` (ADR-0012), and
       read as there. */
    readOnly: readOnlyAs(registry, root) !== null,
    ...(language ? { language } : {}),
  };
}
/* One base of the sweep: what it is connected as and where, and then exactly
   one of three, told apart by `kind` — what the question answered, `absent`, or
   why it could not be read. */
export type Outcome<T> = { kind: "answered"; answer: T } | { kind: "absent" } | { kind: "unreadable"; why: string };
export type Swept<T> = { name: string; root: string } & Outcome<T>;

/* The same question, asked of every base this machine is connected to.
 *
 * Here rather than in the CLI because it is a rule about what all bases should
 * be, and the CLI is not the only shell that asks it (ADR-0009). The list is not
 * assembled: `connected(registry)` already holds it, and already holds the registry
 * itself, which is a base like any other and goes stale like any other.
 *
 * Still nothing printed and no exit code: each entry carries what that base's
 * own answer was, and what green is worth stays the caller's.
 *
 * What to ask is a parameter because `build --all` walks the same list past the
 * same two circumstances, and a second copy of «absent is passed by, unreadable is
 * carried» would be a second place for that rule to be got wrong.
 */
export function sweep(registry: string): Promise<Swept<Inspected>[]>;
export function sweep<T extends object>(registry: string, ask: (root: string) => Promise<T>): Promise<Swept<T>[]>;
export async function sweep(registry: string,
                            ask: (root: string) => Promise<object> = (root) => inspect(registry, root)){
  const swept: Swept<object>[] = [];
  for (const [name, root] of Object.entries(connected(registry))){
    /* Named here and absent there. A circumstance, not a defect: a clone on
       another machine has two of five connected, and reddening that would make
       the sweep useless everywhere but the machine it was written on. Its own
       word for the same reason a link across a border has one (ADR-0008). */
    if (!isBase(root)){ swept.push({ name, root, kind: "absent" }); continue; }
    try {
      swept.push({ name, root, kind: "answered", answer: await ask(root) });
    } catch (err){
      /* That base's defect, carried rather than thrown. A sweep that died here
         would report the state of everything before this base and nothing
         after, which is the failure mode a run stopping at the first fault
         always has: it hides how much is broken. */
      swept.push({ name, root, kind: "unreadable", why: String((err as Error).message || err) });
    }
  }
  return swept;
}
