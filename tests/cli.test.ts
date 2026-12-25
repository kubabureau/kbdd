/* The command, as a person types it.
 *
 *     node tests/cli.test.ts
 *
 * `kbdd` is one binary with several verbs, and two of those verbs
 * hand off to a module of their own. This suite holds that seam: with the
 * verb left among the arguments, `kbdd serve` would go looking for a base
 * called «serve», because the server takes its first bare word for the
 * registry.
 *
 * Nothing here needs a browser or a base of its own beyond the fixtures already
 * in the repository.
 */
import "./machine-guard.ts";
import { execFileSync, spawn } from "node:child_process";
import { type AddressInfo, createServer } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { listing as listed } from "../shell/connections.ts";
import { childFailure, freePort, ok, report, ROOT, temporary } from "./harness.ts";

const CLI = join(ROOT, "shell/cli.ts");
/* A base to work on, and — for `serve` — a registry to hold. They are not the
   same thing: a project names its neighbours and one registry answers for the
   names, so the server is handed the machine the tests own (ADR-0007). */
const FIXTURE = join(ROOT, "tests-e2e/atlas-fixture");
const MACHINE = join(ROOT, "tests-e2e/machine/connections");

/* The machine, spelled out. `KBDD_HOME` is set relative by the npm script and
   resolved against the working directory, so a child started somewhere else
   would look for the registry under that somewhere else — and a sweep has to be
   startable from a folder that is not a base, which is the whole point of it. */
const HOME = resolve(process.env.KBDD_HOME ?? ".");
const env = (home: string) => ({ ...process.env, KBDD_HOME: home });

/* What a run of the command said, on both streams, and how it ended: its exit
   code, or `timeout` when a test had to stop it. */
interface Seen { out: string; code: number | "timeout" | null }

/* With a limit: a verb that should refuse and starts a server instead would
   hold the suite for ever, and a limit makes it a failure. */
const said = (args: string[], cwd = ROOT, home = HOME): Seen => {
  try {
    return { out: execFileSync("node", [CLI, ...args],
                               { cwd, encoding: "utf8", env: env(home), timeout: 20000 }), code: 0 };
  } catch (err){
    const failed = childFailure(err);
    return { out: (failed.stdout ?? "") + (failed.stderr ?? ""), code: failed.status };
  }
};

/* Started and stopped, because the only way to find out that a long-running verb
   parsed its arguments is to let it get as far as saying so. */
function started(args: string[], ms = 8000){
  return new Promise<{ out: string; why: string }>((done) => {
    const child = spawn("node", [CLI, ...args], { cwd: ROOT });
    let out = "";
    const finish = (why: string) => { clearTimeout(timer); child.kill(); done({ out, why }); };
    const timer = setTimeout(() => finish("timeout"), ms);
    child.stdout.on("data", (b) => { out += b; if (out.includes("http://")) finish("ready"); });
    child.stderr.on("data", (b) => { out += b; if (out.includes("not a base")) finish("refused"); });
    child.on("exit", () => finish("exited"));
  });
}

function verbs(){
  const usage = said(["нет-такой-команды"]);
  ok("an unknown verb prints the usage and fails", usage.code === 2, usage.out);
  ok("and the usage names the long-running verbs too",
     usage.out.includes("serve") && usage.out.includes("mcp"), usage.out);
  /* The verbs are a plain object, and every object answers for these: looked up
     by any word, `toString` would run as a verb, return a string for an exit
     code, and die in node's own validation with a stack trace. */
  for (const verb of ["toString", "constructor", "hasOwnProperty"]){
    const inherited = said([verb]);
    ok(`and so does ${verb}, which the verbs only inherit`,
       inherited.code === 2 && inherited.out.startsWith("usage:"), inherited.out.slice(0, 200));
  }

  const check = said(["check", FIXTURE]);
  ok("a verb that works on one base still takes it as an argument",
     check.out.includes("ok") || check.out.includes("DRIFT"), check.out);

  /* The check that belongs to the base-taking verbs and to no other. */
  const nowhere = said(["check", join(ROOT, "tests")]);
  ok("and refuses to stand somewhere that is not a base",
     nowhere.code === 2 && nowhere.out.includes("not a base"), nowhere.out);
}

async function longRunning(){
  const up = await started(["serve", MACHINE, "--port", String(await freePort())]);
  ok("`serve` does not mistake its own verb for the base it was given",
     !up.out.includes("not a base"), up.out.slice(0, 300));
  ok("and gets far enough to say where it answers",
     up.why === "ready", `${up.why}: ${up.out.slice(0, 300)}`);

  /* A flag with its value left out. Taken for `undefined`, the missing value is
     a host node reads as every interface: `--host` typed alone would answer the
     whole network, under a line that prints `http://undefined:4398`. */
  const exited = (args: string[]) => new Promise<Seen>((done) => {
    const child = spawn("node", [CLI, "serve", MACHINE, ...args], { cwd: ROOT });
    let out = "";
    const timer = setTimeout(() => { child.kill(); done({ out, code: "timeout" }); }, 8000);
    child.stdout.on("data", (b) => { out += b; });
    child.stderr.on("data", (b) => { out += b; });
    child.on("exit", (code) => { clearTimeout(timer); done({ out, code }); });
  });
  const refused = (seen: Seen) => seen.code === 2 && seen.out.includes("--host") && !seen.out.includes("http://");
  const last = await exited(["--port", "4398", "--host"]);
  ok("`serve --host` with no address refuses rather than answering everywhere",
     refused(last), `${last.code}: ${last.out.slice(0, 300)}`);
  /* And the other form of a value left out: the next flag where it should be. */
  const before = await exited(["--host", "--port", "4398"]);
  ok("and so does `--host` followed by another flag instead of an address",
     refused(before), `${before.code}: ${before.out.slice(0, 300)}`);

  /* A port that is not one. Not a number would die in node's validation with a
     stack trace; out of range the same; and 0, which node takes for «any free
     port», would listen somewhere and print `http://127.0.0.1:0` — an address
     that leads nowhere, under the line whose whole job is to say where. */
  const badPort = (seen: Seen) => seen.code === 2 && seen.out.includes("--port")
    && !seen.out.includes("http://") && !seen.out.includes("    at ");
  for (const [said, port] of [["not a number", "abc"], ["not whole", "4398.5"],
                              ["zero", "0"], ["past the last", "65536"]]){
    const seen = await exited(["--port", port]);
    ok(`\`serve --port\` refuses a port that is ${said}`, badPort(seen),
       `${seen.code}: ${seen.out.slice(0, 300)}`);
  }
  /* A port somebody else holds: node's unhandled `EADDRINUSE` is a crash of
     twenty lines, and the person needs one, with the way out. */
  const holder = createServer().listen(0, "127.0.0.1");
  await new Promise((done) => holder.once("listening", done));
  const held = (holder.address() as AddressInfo).port;
  const taken = await exited(["--port", String(held)]);
  holder.close();
  ok("`serve` on a port in use says so in one line, with 2",
     taken.code === 2 && taken.out.includes(`port ${held}`) && taken.out.includes("--port")
     && !taken.out.includes("    at "), `${taken.code}: ${taken.out.slice(0, 400)}`);
  /* And the last port is still one: the refusal starts past it, not on it. */
  const top = await started(["serve", MACHINE, "--port", "65535"]);
  ok("but takes the last port there is", top.why === "ready" && top.out.includes(":65535"),
     `${top.why}: ${top.out.slice(0, 300)}`);

  /* `mcp` takes a base per call and none for the run, so standing anywhere is
     correct — including in a folder that is not a base. */
  const answered = await new Promise<string>((done) => {
    const child = spawn("node", [CLI, "mcp"], { cwd: join(ROOT, "tests") });
    let out = "";
    child.stdout.on("data", (b) => { out += b; if (out.includes("\n")) { child.kill(); done(out); } });
    child.stderr.on("data", (b) => { out += b; });
    setTimeout(() => { child.kill(); done(out); }, 8000);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {},
                clientInfo: { name: "t", version: "0" } } }) + "\n");
  });
  ok("`mcp` answers from a folder that is not a base, because it takes one per call",
     answered.includes('"jsonrpc"') && !answered.includes("not a base"), answered.slice(0, 300));
}

/* What `kbdd check` prints: the fault rather than the work.
 *
 * A line per artefact whether or not anything is wrong is the tool showing it
 * has worked; at five bases the answer drowns in it (ADR-0009). The fixture is
 * built first so that «green» means green rather than «never built here». */
function speaks(){
  said(["build", FIXTURE]);
  const green = said(["check", FIXTURE]);
  /* The fixture's notes are Russian and it declares no language, so it also
     carries the language notice, which is no line per artefact. */
  ok("a green base is one line, not one per artefact",
     green.out.trim().split("\n").filter((line) => !line.startsWith("  lang ")).length === 1, green.out);
  ok("and that line says what was looked at",
     green.out.includes("5 notes, 0 artefacts\n"), green.out);
}

/* A base whose notes are in another base language than it declares
 * is told which to declare. A notice: the base stays green, the code stays 0. */
function language(){
  const made = (declares: string) => {
    const root = temporary("kbdd-language-");
    mkdirSync(join(root, ".kbdd/data"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"), `name: in-russian\nknowledge: [kb]\n${declares}`, "utf8");
    mkdirSync(join(root, "kb"));
    writeFileSync(join(root, "kb/a.md"), "# Заметка\n\nТекст заметки по-русски.\n", "utf8");
    return root;
  };
  const told = said(["check", made("")]);
  ok("Russian notes in a base that declares no language are told to declare ru",
     told.out.includes("  lang most notes are in ru, and the base declares en. Declare `language: ru` in .kbdd/data/base.yaml"),
     told.out);
  ok("and it is a notice: the base stays ok and the code 0", told.code === 0 && told.out.startsWith("  ok  in-russian"), told.out);
  const quiet = said(["check", made("language: ru\n")]);
  ok("a base that declares the language its notes are in hears nothing of it",
     quiet.code === 0 && !quiet.out.includes("lang"), quiet.out);
  /* A base may declare a language the tool has no words for. It is
     green, and the measure, which tells only English from Russian, is silent. */
  const german = said(["check", made("language: de\n")]);
  ok("a base that declares German is green and hears no notice",
     german.code === 0 && german.out.startsWith("  ok  in-russian") && !german.out.includes("lang"), german.out);
  const regional = said(["check", made("language: en-GB\n")]);
  ok("a base that declares a region of English is told to declare ru",
     regional.out.includes("most notes are in ru, and the base declares en-GB. Declare `language: ru`"), regional.out);
}

/* A link that names a section its note does not have is a broken link, and
 * the report says which kind: the file it names is there, so the bare line
 * reads as a mistake of the tool's until the sentence under it says what is
 * missing. */
function sectionsOfLinks(){
  const made = (link: string) => {
    const root = temporary("kbdd-sections-");
    mkdirSync(join(root, ".kbdd/data"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"), "name: with-sections\nknowledge: [kb]\n", "utf8");
    mkdirSync(join(root, "kb"));
    writeFileSync(join(root, "kb/a.md"), `# A\n\n[b](${link}) [gone](missing.md)\n`, "utf8");
    writeFileSync(join(root, "kb/b.md"), "# B\n\n## The Part\n", "utf8");
    return root;
  };
  const lost = said(["check", made("b.md#no-such-heading")]);
  ok("a link to a section its note does not have turns the base red", lost.code === 1 && lost.out.includes("2 broken"), lost.out);
  ok("its line is the line of any broken link", /^ DRIFT kb\/a\.md -> b\.md#no-such-heading$/m.test(lost.out), lost.out);
  ok("and a sentence says the note is there and the section is not",
     lost.out.includes("       1 of these names a section its note does not have: the note is there, the heading is not\n"), lost.out);
  const found = said(["check", made("b.md#the-part")]);
  ok("a link to a section that is there is not reported, and the sentence is not said",
     found.out.includes("1 broken") && !found.out.includes("b.md#") && !found.out.includes("a section its note"), found.out);
}

/* A link that leads out of the base is not read, and `kbdd check` says so. A base
 * holding one stays green: nothing is wrong with what it declared, and the
 * notes behind the link are somebody else's. Silent, the base would look as if
 * the link's notes were simply not there. */
function linksOut(){
  const root = temporary("kbdd-links-out-");
  const away = temporary("kbdd-away-");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"), "name: with-a-link-out\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"));
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  writeFileSync(join(away, "secret.md"), "# S\n", "utf8");
  symlinkSync(join(away, "secret.md"), join(root, "kb/secret.md"));
  said(["build", root]);
  const seen = said(["check", root]);
  ok("a base with a link out of it stays green", seen.code === 0, seen.out);
  ok("counts only what it read", seen.out.includes("1 note,"), seen.out);
  ok("and names the link it did not follow", seen.out.includes("kb/secret.md"), seen.out);
}

/* The same for the base's own data files: a data folder or a single graph that
 * is a link out of the base is not read, and `kbdd check` names it under the same
 * word and stays green, as it does for a note. */
function dataLinksOut(){
  const root = temporary("kbdd-data-out-");
  const away = temporary("kbdd-away-");
  mkdirSync(join(root, ".kbdd/data/graphs"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"), "name: with-data-out\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"));
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  writeFileSync(join(away, "g.yaml"), "id: g\ntitle: G\nnodes:\n  - {id: n, label: N}\n", "utf8");
  symlinkSync(join(away, "g.yaml"), join(root, ".kbdd/data/graphs/g.yaml"));
  symlinkSync(away, join(root, ".kbdd/data/schema"));
  said(["build", root]);
  const seen = said(["check", root]);
  ok("a base with a data file or folder linked out of it stays green", seen.code === 0, seen.out);
  ok("and names both links it did not follow",
     seen.out.includes(".kbdd/data/graphs/g.yaml —") && seen.out.includes(".kbdd/data/schema —"), seen.out);
}

/* A reading of the neighbours that fell behind is a notice, as the language
 * notice is: the base stays green and the code stays 0 (ADR-0024). A connections
 * base reads every base on the machine, so with a stale reading counted as
 * drift it is red after any new note anywhere, and so is every sweep.
 *
 * A machine of its own: its connections base holds the measurement, as a real
 * one does, and a project beside it holds another. */
function staleReadings(){
  const home = temporary("kbdd-readings-home-");
  const here = join(ROOT, "tests");
  const registry = join(home, "connections");
  const near = temporary("kbdd-near-");
  const project = temporary("kbdd-measured-");
  const base = (root: string, config: string) => {
    mkdirSync(join(root, ".kbdd/data/measures"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"), config, "utf8");
  };
  const measured = (root: string) => {
    writeFileSync(join(root, ".kbdd/data/measures/m.yaml"),
                  "id: m\ntitle: M\nkind: cross-base\ntarget_note: measures.md\n", "utf8");
    writeFileSync(join(root, "measures.md"), "# Measures\n", "utf8");
  };
  base(near, "name: near\nknowledge: [kb]\n");
  mkdirSync(join(near, "kb"));
  writeFileSync(join(near, "kb/a.md"), "# A\n", "utf8");
  const connections = (readOnly: string) =>
    base(registry, `name: connections\nknowledge: [measures.md]\nbases:\n  near: ${near}\n  measured: ${project}\n${readOnly}`);
  connections("");
  measured(registry);
  /* The project names its neighbour by the name that neighbour declares. */
  base(project, "name: measured\nknowledge: [measures.md, drawn.md]\nbases:\n  n: near\n");
  measured(project);
  writeFileSync(join(project, "drawn.md"), "# Drawn\n", "utf8");
  const graph = (label: string) => {
    mkdirSync(join(project, ".kbdd/data/graphs"), { recursive: true });
    writeFileSync(join(project, ".kbdd/data/graphs/g.yaml"),
                  `id: g\ntitle: G\ntarget_note: drawn.md\nnodes:\n  - {id: a, label: ${label}}\n`, "utf8");
  };
  graph("A");

  said(["build", "--all"], here, home);
  const fresh = said(["check", "--all"], here, home);
  ok("a machine just built is green and hears of no stale reading",
     fresh.code === 0 && !fresh.out.includes("stale") && fresh.out.includes("3 bases: 3 ok, 0 red"), fresh.out);

  /* A neighbour gains a note, and nothing else changes. */
  writeFileSync(join(near, "kb/b.md"), "# B\n", "utf8");
  const all = said(["check", "--all"], here, home);
  ok("a stale reading does not redden the sweep", all.code === 0, `${all.code}: ${all.out}`);
  ok("each base that holds one keeps its one green line",
     /^ {2}ok {2}connections — 1 note, 1 artefact$/m.test(all.out)
     && /^ {2}ok {2}measured — 2 notes, 2 artefacts$/m.test(all.out), all.out);
  ok("and under it a notice names the note and the build that refreshes it",
     all.out.includes("  stale measures.md — a reading of the neighbours is behind them. Run: kbdd build connections\n")
     && all.out.includes("  stale measures.md — a reading of the neighbours is behind them. Run: kbdd build measured\n"),
     all.out);
  ok("and the summary counts the bases ok", all.out.includes("3 bases: 3 ok, 0 red"), all.out);
  ok("no line calls a stale reading drift", !all.out.includes("DRIFT") && !all.out.includes("out of sync"), all.out);

  const one = said(["check", "measured"], here, home);
  ok("one base with a stale reading answers 0, with the same lines",
     one.code === 0 && one.out.startsWith("  ok  measured — ")
     && one.out.includes("  stale measures.md — ") && one.out.trim().split("\n").length === 2, one.out);

  /* The base's own data changes as well: that is drift, the code is 1, and
     the stale reading is still a notice beside it. */
  graph("B");
  const red = said(["check", "measured"], here, home);
  ok("a diagram out of step is still drift, and worth 1",
     red.code === 1 && red.out.includes(" DRIFT drawn.md\n")
     && red.out.includes("out of sync. Run: kbdd build measured"), `${red.code}: ${red.out}`);
  ok("and the stale reading beside it is still a notice, not a second DRIFT line",
     red.out.includes("  stale measures.md — ") && !red.out.includes(" DRIFT measures.md"), red.out);
  ok("and the header counts the drift alone", red.out.includes("measured — 2 notes, 2 artefacts: 1 out of step\n"), red.out);

  /* Read-only here: the build that refreshes it is refused on this machine,
     so the notice does not send the person into that refusal (ADR-0012). */
  graph("A");
  connections("read-only:\n  - measured\n");
  const kept = said(["check", "measured"], here, home);
  ok("a stale reading in a base connected read-only names no build here",
     kept.code === 0 && kept.out.includes("  stale measures.md — ")
     && kept.out.includes("refreshed where the base is written") && !kept.out.includes("Run: kbdd build"), kept.out);
  connections("");

  const built = said(["build", "measured"], here, home);
  ok("a build refreshes the reading and says so", built.out.includes("updated  measures.md"), built.out);
  const after = said(["check", "measured"], here, home);
  ok("and after it the base hears nothing of a stale reading",
     after.code === 0 && !after.out.includes("stale"), after.out);
}

/* A machine of fixtures and nothing else.
 *
 * The registry the suite runs against connects this checkout itself, so a sweep
 * that builds would rewrite the repository's own artefacts — and rewrite them
 * against a registry that is not the person's, leaving their `kbdd check` red after a
 * test run. A sweep is about a machine, so the way to test one is to give it a
 * machine rather than to borrow somebody's. */
const FIXTURE_BASES = {
  "atlas-fixture": join(ROOT, "tests-e2e/atlas-fixture"),
  neighbour: join(ROOT, "tests-e2e/atlas-neighbour"),
  "one-note-fixture": join(ROOT, "tests-e2e/one-note-fixture"),
};
const OWN = mkdtempSync(join(tmpdir(), "kbdd-home-"));
const EXTRA: Record<string, string> = {};
/* Connect a base to that machine, or none, and write the registry out. Named
   apart from the harness's `connect`, which writes to the machine the whole run
   shares — this one is nobody else's. */
const registry = (bases: Record<string, string>) => {
  const at = join(OWN, "connections/.kbdd/data");
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, "base.yaml"),
    "name: connections\ntypes:\n  - {id: index, label: Указатели}\ndefault: index\n"
    + "knowledge: []\nbases:\n"
    + Object.entries(bases).map(([n, where]) => `  ${n}: ${where}`).join("\n") + "\n", "utf8");
};
const link = (name?: string, root?: string) => {
  if (name) EXTRA[name] = root!;
  registry({ ...FIXTURE_BASES, ...EXTRA });
};
/* Four names: three fixtures and the registry, which `connected()` puts in
   itself because it is a base like any other. */
const WALKED = ["connections", "atlas-fixture", "neighbour", "one-note-fixture"];

/* Every name the command prints, the command takes back.
 *
 * `kbdd check` names a base by what it declares (ADR-0007). An argument that took a
 * path or a connection word and nothing else would mean that, on any machine
 * where the two differ, the tool prints words that cannot be typed. `neighbour`
 * here is connected to a base calling itself `atlas-neighbour`, which is what
 * makes this visible: on a machine where the two names are chosen alike, the
 * fault does not show. */
function everyPrintedNameIsTypeable(){
  link();
  const swept = said(["check", "--all"], ROOT, OWN);
  ok("the sweep names a base by what it declares, not by the word connecting it",
     swept.out.includes("atlas-neighbour")
     /* Not `\b`: a hyphen is a word boundary, so `\bneighbour` matches inside
        the declared name it is meant to be told apart from. */
     && !/(?:^|\s)neighbour —/m.test(swept.out),
     swept.out);

  const byWord = said(["check", "neighbour"], ROOT, OWN);
  const byName = said(["check", "atlas-neighbour"], ROOT, OWN);
  ok("and that printed name, given back, reaches the same base",
     byName.out === byWord.out && byName.code === byWord.code,
     `${JSON.stringify(byName)} vs ${JSON.stringify(byWord)}`);
  ok("rather than being read as a folder that is missing a config",
     !byName.out.includes("is not a base"), byName.out);

  /* And the refusal when the third answer cannot be given. Two bases calling
     themselves one word is a different trouble from a folder without a config,
     and a sentence about a config would send a person to look at a path that
     has nothing to do with it.

     On a machine of its own, not the one above: `link` writes the shared
     registry for good, and two extra bases in it would change what every later
     sweep counts. */
  const twin = (name: string) => {
    const root = join(temporary("kbdd-twin-"), "base");
    mkdirSync(join(root, ".kbdd/data"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"),
                  `name: ${name}\ntypes:\n  - {id: index, label: Указатели}\n`
                  + "default: index\nknowledge: []\n", "utf8");
    return root;
  };
  const twins = temporary("kbdd-twinhome-");
  mkdirSync(join(twins, "connections/.kbdd/data"), { recursive: true });
  writeFileSync(join(twins, "connections/.kbdd/data/base.yaml"),
    "name: connections\ntypes:\n  - {id: index, label: Указатели}\ndefault: index\n"
    + `knowledge: []\nbases:\n  one: ${twin("both-say-this")}\n`
    + `  other: ${twin("both-say-this")}\n`, "utf8");

  const both = said(["check", "both-say-this"], ROOT, twins);
  ok("a word two bases call themselves is refused in words that name that trouble",
     both.code === 2 && both.out.includes("two bases call themselves")
     && both.out.includes("both-say-this"), both.out);
  ok("and not as a folder somewhere that happens to be missing a config",
     !both.out.includes("is not a base"), both.out);
}

/* The quantifier. `--all` is not another command wearing a flag: the lines are
   the same lines, there are simply more of them (ADR-0009). */
/* What is connected, without asking whether it is in order.
 *
 * The three circumstances a registry line can be in, read without a sweep: a
 * sweep builds every base in memory to answer a question this one does not ask.
 * The unreadable line is the point — it is printed under the word it is
 * connected by, and that word is what a person needs to go and fix it. */
function listing(){
  const here = join(ROOT, "tests");
  const gone = join(tmpdir(), "kbdd-no-base-was-ever-here");
  const mute = mkdtempSync(join(tmpdir(), "kbdd-mute-"));
  mkdirSync(join(mute, ".kbdd/data"), { recursive: true });
  writeFileSync(join(mute, ".kbdd/data/base.yaml"), "types: [unclosed\n", "utf8");
  registry({ ...FIXTURE_BASES, gone, "cannot-be-read": mute });

  const out = said(["bases"], here, OWN).out;
  ok("`bases` names a base by what it declares, with a count and a path",
     /ok {2}atlas-fixture — \d+ notes {2}\//.test(out), out);
  ok("and says which are named here but not on this disk",
     /^ {2}absent gone — not a base here/m.test(out), out);
  ok("and says which cannot be read, by the word connecting them",
     /^ {2}unreadable cannot-be-read — /m.test(out), out);
  /* A listing that listed. That one line says «cannot be read» is the answer,
     not a failure to give one. */
  ok("and is worth nothing either way, being a listing",
     said(["bases"], here, OWN).code === 0, out);

  /* The same list for a script, as the agent's `bases` answers it: one
     function computes both, and the text is that answer written out, so a hook
     may ask either shell. */
  const json = said(["bases", "--json"], here, OWN);
  ok("`bases --json` prints the agent's answer, byte for byte",
     json.code === 0
       && json.out === JSON.stringify({ bases: listed(join(OWN, "connections")) }, null, 2) + "\n",
     json.out);
  /* Read leniently: text that is not JSON already failed above, and a throw here
     would take the rest of the suite down with it. */
  let rows: { name: string; neighbours: unknown; error?: string }[] = [];
  try { rows = JSON.parse(json.out).bases ?? []; } catch { /* failed above */ }
  ok("and each base carries the neighbours it declares, link word to declared name",
     JSON.stringify(rows.find((b) => b.name === "atlas-fixture")?.neighbours)
       === JSON.stringify({ neighbour: "atlas-neighbour", kbdd: "kbdd-public" }), json.out);
  ok("and a base that cannot be read says why, with no neighbours",
     rows.some((b) => b.name === "cannot-be-read" && b.error && b.neighbours === null), json.out);
  /* A flag that silently means nothing is a flag somebody will believe. */
  const elsewhere = said(["check", "--json"], here, OWN);
  ok("and `--json` on another verb is refused, not ignored",
     elsewhere.code === 2 && elsewhere.out.includes("--json"), elsewhere.out);
  /* The word this machine chose and the name the base declares are different
     things, and the sweep prints the second. When they differ a listing has to
     show both, or the registry cannot be keyed back. */
  const folder = mkdtempSync(join(tmpdir(), "kbdd-two-words-"));
  mkdirSync(join(folder, ".kbdd/data"), { recursive: true });
  writeFileSync(join(folder, ".kbdd/data/base.yaml"),
                "name: calls-itself-this\ntypes:\n  - {id: index, label: Указатели}\n"
                + "default: index\nknowledge: []\n", "utf8");
  registry({ "plugged-in-as-that": folder });
  const two = said(["bases"], here, OWN).out;
  ok("and shows both words when the declared name is not the connection",
     /calls-itself-this \(as plugged-in-as-that\)/.test(two), two);

  for (const dir of [mute, folder]) rmSync(dir, { recursive: true, force: true });
}

/* Naming a base from the command, not only from a browser — on a machine
 * where the server is not running, the registry would otherwise be edited by
 * hand, which is how a list of paths acquires a typo.
 *
 * Every refusal here is the verb's own. The guard that stops the other verbs
 * being run outside a base would answer first and answer wrongly: the folder a
 * person is connecting is quite often not a base yet, and «stand somewhere
 * else» is not the sentence for it.
 */
function wiring(){
  const here = join(ROOT, "tests");
  const dirs: string[] = [];
  const base = (itself: string) => {
    const root = join(mkdtempSync(join(tmpdir(), "kbdd-wire-")), itself);
    dirs.push(dirname(root));
    mkdirSync(join(root, ".kbdd/data"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"),
                  `name: ${itself}\ntypes:\n  - {id: index, label: Указатели}\n`
                  + "default: index\nknowledge: []\n", "utf8");
    return root;
  };
  registry(FIXTURE_BASES);

  const near = base("says-this-of-itself");
  const added = said(["connect", near], here, OWN);
  ok("`kbdd connect` takes a folder and answers with the name and the path",
     added.code === 0 && added.out.includes("connected says-this-of-itself")
     && added.out.includes(near), added.out);
  ok("and the listing has it from then on",
     said(["bases"], here, OWN).out.includes("says-this-of-itself"),
     said(["bases"], here, OWN).out);

  /* `--as` and not a second bare word: the argument of every other verb is a
     base, and it is taken out before the path is looked for — otherwise the name
     is read as the folder. */
  const chosen = said(["connect", "--as", "chosen-word", base("other")], here, OWN);
  ok("`--as` names the connection, wherever in the line it stands",
     chosen.code === 0 && chosen.out.includes("connected chosen-word"), chosen.out);
  const empty = said(["connect", "--as"], here, OWN);
  ok("and `--as` without a name is refused rather than read as one",
     empty.code === 2 && empty.out.includes("--as"), empty.out);

  const gone = said(["disconnect", "chosen-word"], here, OWN);
  ok("`kbdd disconnect` takes the line back out",
     gone.code === 0 && gone.out.includes("disconnected chosen-word"), gone.out);
  ok("and the listing no longer has it",
     !said(["bases"], here, OWN).out.includes("chosen-word"),
     said(["bases"], here, OWN).out);

  /* The refusals, and which of them answers. `connect` on a folder that is no
     base has its own sentence, and the generic one would send the person to
     stand somewhere else instead of telling them what to do here. */
  const plain = said(["connect", here], here, OWN);
  ok("a folder that is not a base is refused by connect itself",
     plain.code === 2 && plain.out.includes("Create one there (kbdd init"), plain.out);
  ok("and not by the guard about standing outside a base",
     !plain.out.includes("Connected here:"), plain.out);

  const nothing = said(["disconnect"], here, OWN);
  ok("disconnect with nothing named is refused rather than taking where you stand",
     nothing.code === 2 && nothing.out.includes("disconnect takes the base"), nothing.out);
  const stranger = said(["disconnect", "never-connected-anything-like-this"], here, OWN);
  ok("and a word nothing is connected as says so, and lists what is",
     stranger.code === 2 && stranger.out.includes("nothing is connected as")
     && stranger.out.includes("atlas-fixture"), stranger.out);

  /* The registry itself is the line that cannot go: the list it would leave is
     its own. */
  const itself = said(["disconnect", "connections"], here, OWN);
  ok("and the connections base is refused, being what the list is made of",
     itself.code === 2 && itself.out.includes("always open"), itself.out);

  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
}

function sweeps(){
  link();
  const NOT_A_BASE = join(ROOT, "tests");
  const all = said(["check", "--all"], NOT_A_BASE, OWN);
  ok("`--all` answers for every connected base",
     WALKED.every((n) => all.out.includes(n)), all.out);
  /* A sweep is about the machine, not about where the person is standing, so
     the guard that refuses a folder without `.kbdd/` must not apply to it. */
  ok("and does not ask to be standing in a base",
     !all.out.includes("not a base"), all.out);

  /* `--all` is the quantifier of `build` and `check` (ADR-0009): asked of
     another verb it means nothing, and silently meaning «this one» is worse
     than saying so. */
  const nope = said(["atlas", "--all"]);
  ok("and no other verb takes it, silence being the wrong answer",
     nope.code === 2 && nope.out.includes("--all"), nope.out);
  /* Five bases and five lines is not yet an answer to «is anything wrong». */
  ok("and ends by saying how many bases it walked and how many are red",
     /\n4 bases: \d+ ok/.test(all.out), all.out);
  /* Every base here answered, so none is unanswered. A sweep with a single
     base, and that one silent, cannot tell: «the answered» and «the silent» are
     the same count there, and reading every answered base as unanswered would
     go unseen. */
  ok("and counts no base unanswered where every base answered",
     /, 0 unanswered,/.test(all.out), all.out);
}

/* The other half. A sweep that says «broken» and leaves the fixing to five
   visits solves the half that a visit already solved (ADR-0009). */
function rebuilds(){
  link();
  const here = join(ROOT, "tests");
  const all = said(["build", "--all"], here, OWN);
  ok("`build --all` rebuilds every connected base",
     WALKED.every((n) => all.out.includes(n)), all.out);
  const after = said(["check", "--all"], here, OWN);
  ok("and leaves nothing out of step behind it", after.code === 0, after.out);
}

/* What the sweep is worth, in the two codes the command has: 2 is «could
   not answer», 1 is «a base is red». It invents no third meaning and takes the
   worst of what it met — and an absent base is worth neither (ADR-0009).

   Runs last: it connects bases the checks above counted, and a machine is a
   machine for the length of one suite. */
function codes(){
  const here = join(ROOT, "tests");
  const made = [];

  link("gone", join(tmpdir(), "kbdd-no-base-was-ever-here"));
  /* Connecting rewrites the registry base's own `base.yaml`, which is a source
     like any other, so the registry base is genuinely out of step until it is
     built. Rebuilt here so that the next line is about an absent base and nothing else. */
  said(["build", "--all"], here, OWN);
  const away = said(["check", "--all"], here, OWN);
  ok("a name the disk has not does not redden the sweep", away.code === 0, away.out);
  ok("and its line is marked absent", /^ {2}absent gone$/m.test(away.out), away.out);

  /* Valid, declared, and never built: drift, which is the ordinary red. It
     draws a diagram into its note because a base of one note and no graphs
     keeps nothing built — kb.html is not part of a build, so without a diagram
     «never built» is no drift (ADR-0018). */
  const red = mkdtempSync(join(tmpdir(), "kbdd-red-"));
  made.push(red);
  mkdirSync(join(red, ".kbdd/data"), { recursive: true });
  writeFileSync(join(red, ".kbdd/data/base.yaml"),
                "name: red\ntypes:\n  - {id: index, label: Указатели}\ndefault: index\n"
                + "knowledge:\n  - README.md\n", "utf8");
  mkdirSync(join(red, ".kbdd/data/graphs"), { recursive: true });
  writeFileSync(join(red, ".kbdd/data/graphs/g.yaml"),
                "id: g\ntitle: G\ntarget_note: README.md\nnodes:\n  - {id: a, label: A}\n", "utf8");
  writeFileSync(join(red, "README.md"), "---\ntype: index\nupdated: 2026-09-07\n---\n\n# Красная\n",
                "utf8");
  link("red", red);
  const oneRed = said(["check", "--all"], here, OWN);
  ok("one base out of step makes the whole sweep worth 1", oneRed.code === 1, oneRed.out);

  const unreadable = mkdtempSync(join(tmpdir(), "kbdd-unreadable-"));
  made.push(unreadable);
  mkdirSync(join(unreadable, ".kbdd/data"), { recursive: true });
  writeFileSync(join(unreadable, ".kbdd/data/base.yaml"), "types: [unclosed\n", "utf8");
  link("unreadable", unreadable);
  const cannot = said(["check", "--all"], here, OWN);
  ok("and a base that cannot be read outweighs a red one, at 2",
     cannot.code === 2, cannot.out);
  ok("and the red base is still named, because the sweep did not stop at it",
     cannot.out.includes("red"), cannot.out);
  /* The parser's complaint runs to several lines with a caret; in a sweep the
     line of that base is one line, as `kbdd bases` already writes it. */
  const noLine = cannot.out.split("\n").findIndex((l) => l.includes("unreadable —"));
  ok("and its line is one line, not the parser's whole complaint",
     noLine >= 0 && !/^\s*\^\s*$/m.test(cannot.out) && !cannot.out.includes("types: [unclosed"), cannot.out);
  const built = said(["build", "--all"], here, OWN);
  ok("and so in a sweep of builds", built.code === 2 && !built.out.includes("types: [unclosed"), built.out);

  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  rmSync(OWN, { recursive: true, force: true });
}

/* A registry that cannot be read, asked from a folder that is not a base.
 *
 * Resolved when the module loads, before `run()` and its `try`, the base would
 * kill every verb — `bases` among them, which never uses it — with the YAML
 * parser's stack and exit code 1. 1 says «a base is red»; this is «could not
 * answer», which is 2. */
function unreadableRegistry(){
  const home = mkdtempSync(join(tmpdir(), "kbdd-broken-machine-"));
  const away = mkdtempSync(join(tmpdir(), "kbdd-not-a-base-"));
  mkdirSync(join(home, "connections", ".kbdd/data"), { recursive: true });
  writeFileSync(join(home, "connections", ".kbdd/data/base.yaml"), "bases: [unclosed\n", "utf8");
  for (const verb of [["bases"], ["check"], ["build"], ["check", "--all"]]){
    const seen = said(verb, away, home);
    ok(`${verb.join(" ")} over an unreadable registry answers 2`, seen.code === 2, `${seen.code}: ${seen.out}`);
    /* The parser's own words stay — its caret under the column is what fixes
       the file; the stack of the tool's insides does not. */
    ok(`and says why with no stack of the tool (${verb.join(" ")})`,
       !/\n\s+at /.test(seen.out) && !seen.out.includes("node_modules"), seen.out);
  }
  rmSync(home, { recursive: true, force: true });
  rmSync(away, { recursive: true, force: true });
}

/* The scenario behind ADR-0007.
 *
 * A project names its neighbour by that neighbour's own `name:`, so the word it
 * is plugged in under here is nobody's business but this machine's. Resolved by
 * the connection word, the two are the same word only by luck, and renaming the
 * connection makes every cross-base link stop being checked without a single
 * line saying so. */
function renaming(){
  const here = join(ROOT, "tests");
  /* The neighbour fixture, which declares `tool: kbdd-public` and writes six links
     through it. */
  const near = FIXTURE_BASES.neighbour;
  registry({
    plugged: near,
    /* The tool's own repository, connected under a word nobody has written
       down anywhere. It calls itself `kbdd-public`, and that is what the fixture's
       `bases:` names. */
    "under-any-word-at-all": ROOT,
  });
  /* Built against this registry first: the page embeds its neighbours'
     addresses, so drift would redden the assertion for the wrong reason. */
  said(["build", near], here, OWN);
  const out = said(["check", near], here, OWN);
  ok("a neighbour is found though its connection is called something else",
     !out.out.includes("unchecked"), out.out);
  ok("and the base is green, because nothing went unchecked",
     out.code === 0, out.out);
}

/* What a base is called in the output.
 *
 * Three words are available, and the folder is the wrong one. A base's identity
 * is the name it declares (ADR-0007); the folder is where it happens to sit on
 * this disk, and the connection is what this machine plugged it in under. The
 * fixture below makes all three differ, which no base on this machine does. */
function namedByItself(){
  const here = join(ROOT, "tests");
  const root = mkdtempSync(join(tmpdir(), "kbdd-folder-name-"));
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"),
                "name: calls-itself-this\ntypes:\n  - {id: index, label: Указатели}\n"
                + "default: index\nknowledge: []\n", "utf8");
  registry({ "plugged-in-as-that": root });
  said(["build", root], here, OWN);

  const one = said(["check", root], here, OWN);
  ok("a base is called what it calls itself, not what its folder is called",
     one.out.includes("calls-itself-this"), one.out);
  const all = said(["check", "--all"], here, OWN);
  ok("and the sweep calls it the same thing",
     all.out.includes("calls-itself-this"), all.out);
  /* The other verb that walks the registry says the same word, or the two
     commands disagree about what a base is called. */
  const built = said(["build", "--all"], here, OWN);
  ok("and so does the sweeping build",
     built.out.includes("calls-itself-this"), built.out);

  rmSync(root, { recursive: true, force: true });
}

/* Why a link went unchecked, in the words of what is actually known.
 *
 * «not on this machine» would be said about a name, and a name is not a
 * machine: the base may be sitting right there under another word, and a
 * renamed connection would cost its links their checking in silence. And two bases claiming
 * one name is a third thing again — the tool refuses rather than guesses
 * (ADR-0007), and refusing without saying so is the same silence. */
function sayingWhy(){
  const here = join(ROOT, "tests");
  const main = mkdtempSync(join(tmpdir(), "kbdd-main-"));
  const note = (to: string) => {
    mkdirSync(join(main, ".kbdd/data"), { recursive: true });
    mkdirSync(join(main, "notes"), { recursive: true });
    writeFileSync(join(main, ".kbdd/data/base.yaml"),
                  "name: main\ntypes:\n  - {id: index, label: Указатели}\ndefault: index\n"
                  + `knowledge:\n  - notes\nbases:\n  far: ${to}\n`, "utf8");
    writeFileSync(join(main, "notes/a.md"), "# A\n\n[x](far:whatever.md)\n", "utf8");
  };
  const named = (itself: string) => {
    const root = mkdtempSync(join(tmpdir(), "kbdd-twin-"));
    mkdirSync(join(root, ".kbdd/data"), { recursive: true });
    writeFileSync(join(root, ".kbdd/data/base.yaml"),
                  `name: ${itself}\ntypes:\n  - {id: index, label: Указатели}\n`
                  + "default: index\nknowledge: []\n", "utf8");
    return root;
  };

  note("nobody-answers-to-this");
  registry({ main });
  said(["build", main], here, OWN);
  const none = said(["check", main], here, OWN);
  ok("an unresolved name is reported as a name nothing answers to",
     none.out.includes("nothing is connected as"), none.out);
  ok("and the tool stops claiming the base is not on this machine",
     !none.out.includes("not on this machine"), none.out);

  note("twin");
  const a = named("twin"), b = named("twin");
  registry({ main, first: a, second: b });
  said(["build", main], here, OWN);
  const many = said(["check", main], here, OWN);
  ok("and two bases claiming one name are reported as two, not as none",
     many.out.includes("two bases"), many.out);

  /* The third circumstance. A base on this machine that cannot be parsed
     declares nothing, and the base the link wanted is exactly the one that could
     not answer — so «nothing is connected as that» is a guess dressed as a fact,
     and must not pass as green. */
  note("nobody-answers-to-this");
  const mute = named("readable-for-now");
  writeFileSync(join(mute, ".kbdd/data/base.yaml"), "types: [unclosed\n", "utf8");
  registry({ main, "cannot-be-read": mute });
  said(["build", main], here, OWN);
  const silent = said(["check", main], here, OWN);
  ok("a link is not called absent while a base here could not be read",
     !silent.out.includes("nothing is connected as"), silent.out);
  ok("it says the answer cannot be told, and how many bases were silent",
     /cannot be told/.test(silent.out) && /1 connected base\(s\) could not be read/.test(silent.out),
     silent.out);
  ok("and names the silent one by its connection word and its trouble",
     /cannot-be-read — /.test(silent.out), silent.out);
  /* «Could not answer» is what 2 means, and an absent base is worth nothing
     (ADR-0009). A base whose neighbour cannot be looked up is in the first
     case, not the second. */
  ok("and it is worth 2, not the 0 that an absent base is worth", silent.code === 2, silent.out);
  /* The header is the line a person scans. `ok` over a report that ends in 2 is
     the same silence one line higher up. */
  ok("and the base's own line does not read ok over an unfinished answer",
     /^ {2}unanswered main —/m.test(silent.out) && !/^ {2}ok {2}main/m.test(silent.out), silent.out);
  /* Against the lines above it rather than against «no base is ok»: the
     registry here is green, because kb.html is not part of a build (ADR-0018),
     and the promise the summary makes is not to contradict the report it
     sums. */
  const sweep = said(["check", "--all"], here, OWN);
  const green = (sweep.out.match(/^ {2}ok {2}/gm) ?? []).length;
  ok("and the sweep counts it apart from ok and from red",
     /1 unanswered/.test(sweep.out) && new RegExp(`: ${green} ok,`).test(sweep.out)
       && !/^ {2}ok {2}main/m.test(sweep.out),
     sweep.out);

  /* Silent and red at once. Silence outranks the fault on the base's own line,
     so the summary counts the base once, as unanswered: counted red as well, the
     two words would sum to more bases than there are. The fault is still said on
     the line, because it is the half a person can go and fix. */
  writeFileSync(join(main, "notes/a.md"), "# A\n\n[x](far:whatever.md) и [y](missing.md)\n", "utf8");
  const both = said(["check", "--all"], here, OWN);
  ok("a base both silent and red is said with its fault on its own line",
     /^ {2}unanswered main — .*1 broken.*1 unanswered/m.test(both.out), both.out);
  ok("and the sweep counts it unanswered and not red",
     /, 0 red,/.test(both.out) && /1 unanswered/.test(both.out), both.out);

  for (const dir of [main, a, b, mute]) rmSync(dir, { recursive: true, force: true });
}

/* `kbdd spa` builds kb.html and only that: the page of a whole base, taken on
   an action (ADR-0018), and nothing else beside it. */
function wholePageOnly(){
  const root = join(temporary("kbdd-spa-"), "base");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"),
                "name: calls-itself-this\nknowledge: [kb]\n", "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  const taken = said(["spa", root]);
  ok("spa writes kb.html and nothing else",
     taken.code === 0 && readdirSync(join(root, ".kbdd")).sort().join() === "data,kb.html", taken.out);
  /* The page shows the images its notes name from the project's files, and
     it lies one folder down from the base's root. */
  ok("and the page is told where the project's files are from it",
     readFileSync(join(root, ".kbdd/kb.html"), "utf8").includes('"filesAt":"../"'));

  /* `.kbdd/kb.html` is ignored by git, but a committed link is checked out all
     the same. Written through, it would replace whatever file it leads to with
     the page. */
  const away = join(dirname(root), "victim");
  writeFileSync(away, "precious", "utf8");
  rmSync(join(root, ".kbdd/kb.html"));
  symlinkSync(away, join(root, ".kbdd/kb.html"));
  const refused = said(["spa", root]);
  ok("spa refuses a kb.html that is a link out of the base",
     refused.code === 2 && refused.out.includes("does not resolve inside the base"), refused.out);
  ok("and the file it led to is untouched", readFileSync(away, "utf8") === "precious");
}

/* The atlas is a screen of the server and nothing else (ADR-0006). There is no
   `atlas` verb to write it as a file: asked for, it is an unknown verb, and no
   file appears. */
/* A flag the command does not know is refused. Taken as a base (`kbdd check
   -h`) or passed over (`kbdd check --alll` checking the working folder alone
   and exiting 0), it would let a hook meant to sweep every base pass in
   silence. */
function unknownFlags(){
  for (const args of [["check", "-h"], ["check", "--alll"], ["build", "--force"], ["bases", "--jsn"]]){
    const seen = said(args);
    ok(`${args.join(" ")} is refused with 2, naming the flag`,
       seen.code === 2 && seen.out.includes(`unknown flag '${args[1]}'`), seen.out);
  }
}

function noAtlasVerb(){
  const root = join(temporary("kbdd-atlas-"), "base");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"),
                "name: calls-itself-this\nknowledge: [kb]\nbases:\n  far: nobody-declares-this\n",
                "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  const asked = said(["atlas", root]);
  ok("atlas is not a verb: the usage, and 2",
     asked.code === 2 && asked.out.startsWith("usage:"), asked.out.slice(0, 200));
  ok("and the usage does not offer it", !/\batlas\b/.test(asked.out), asked.out);
  ok("and it wrote nothing", readdirSync(join(root, ".kbdd")).join() === "data");
}

/* Asked for, the usage and the version are answers, on stdout with 0: 2 is
   the code for a base that cannot be read, and a stranger's first
   `kbdd --help` is not that. */
function helpAndVersion(){
  for (const asked of ["--help", "-h", "help"]){
    const seen = said([asked]);
    ok(`${asked} prints the usage with 0`, seen.code === 0 && seen.out.startsWith("usage:"), seen.out.slice(0, 200));
  }
  const usage = said(["--help"]).out;
  ok("the usage names init with its flags, and serve with its own",
     usage.includes("kbdd init [folder] [--name name] [--language")
     && usage.includes("kbdd serve [--host address] [--port n] [registry]") && !usage.includes("serve|mcp"), usage);
  const version = said(["--version"]);
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
  ok("--version prints the package's version with 0",
     version.code === 0 && version.out === `${manifest.version}\n`, version.out);
}

/* A flag is a verb's, and a flag on another verb is refused by name rather than
   passed over. */
function flagsOfAVerb(){
  for (const [args, says] of [[["check", "--name", "x"], "--name is for init"],
                              [["init", "--as", "x"], "--as is for connect"],
                              [["serve", "--all"], "--all is for build and check"],
                              [["init", "--name"], "--name wants"]] as const){
    const seen = said([...args]);
    ok(`${args.join(" ")} is refused with 2`, seen.code === 2 && seen.out.includes(says), seen.out);
  }
}

/* `serve` takes no base, and `mcp` takes nothing: a base handed to either
   would be read as something else, or not read at all. */
function serveTakesNoBase(){
  const here = temporary("kbdd-serve-args-");
  const home = join(here, "home");
  const project = join(here, "project");
  mkdirSync(join(project, ".kbdd/data"), { recursive: true });
  writeFileSync(join(project, ".kbdd/data/base.yaml"), "name: project\nknowledge: []\n", "utf8");
  said(["connect", project], here, home);
  for (const [args, why] of [[["serve", "nothing-is-called-this"], "no folder"],
                             [["serve", "project"], "a base connected here"],
                             [["serve", project], "the path of a base connected here"],
                             [["serve", join(home, "connections"), project], "two words"]] as const){
    const seen = said([...args], here, home);
    ok(`serve refuses ${why}`, seen.code === 2 && seen.out.includes("serve takes no base"), seen.out);
  }
  const mcp = said(["mcp", "project"], here, home);
  ok("mcp refuses an argument", mcp.code === 2 && mcp.out.includes("mcp takes no argument"), mcp.out);
}

/* `kbdd init`, as a person types it; what it refuses is held by
   connections.test.ts, and this is the shell around it. */
function initialising(){
  const here = temporary("kbdd-init-");
  const home = join(here, "home");
  const made = said(["init", "notes", "--name", "my-notes", "--language", "ru"], here, home);
  ok("init makes a base in a new folder and says so with 0",
     made.code === 0 && made.out.includes("made the base my-notes") && made.out.includes("knowledge"), made.out);
  const config = readFileSync(join(here, "notes/.kbdd/data/base.yaml"), "utf8");
  ok("which declares the name and the language it was given",
     config.includes("name: my-notes") && config.includes("language: ru"), config);
  const checked = said(["check", "my-notes"], here, home);
  ok("and is connected under that name, and green", checked.code === 0 && checked.out.includes("ok"), checked.out);
  const named = said(["init", "plain"], here, home);
  ok("with no name, the folder names it",
     named.code === 0 && named.out.includes("made the base plain"), named.out);
  const again = said(["init", "notes"], here, home);
  ok("init over a base is refused", again.code === 2 && again.out.includes("Connect it instead"), again.out);
  mkdirSync(join(here, "full"));
  writeFileSync(join(here, "full/a.md"), "# A\n", "utf8");
  const full = said(["init", "full"], here, home);
  ok("and so is a folder with something in it", full.code === 2 && full.out.includes("is not empty"), full.out);
  /* Any language a base may declare, not only one the tool has words for: the
     base declares the tag, and the comments the tool writes are in English,
     as everything it writes into such a base is. */
  const german = said(["init", "german", "--language", "de-AT"], here, home);
  const declared = german.code === 0 ? readFileSync(join(here, "german/.kbdd/data/base.yaml"), "utf8") : "";
  ok("a language with no words here is declared as it was given",
     german.code === 0 && declared.includes("language: de-AT") && !declared.includes("language: en"),
     german.out + declared);
  ok("and the comments are English", declared.includes("What the base knows about itself"), declared);
  const english = said(["init", "other", "--language", "english"], here, home);
  ok("a word that is not a language tag is refused, and nothing is made",
     english.code === 2 && english.out.includes("not a language tag") && !existsSync(join(here, "other")),
     english.out);
  const lower = said(["init", "other", "--language", "de-at"], here, home);
  ok("a tag not in its canonical form is refused with the form to write",
     lower.code === 2 && lower.out.includes("de-AT"), lower.out);
}

/* The entry checks the node version before any TypeScript loads: below the
   floor node strips no types, and `cli.ts` would die on load with a stack trace.
   Run as a copy beside a manifest of the test's own, so the floor can be put
   above the node running the test, and below it. */
function nodeTooOld(){
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as
    { bin: Record<string, string> };
  ok("the command is the launcher, not cli.ts", manifest.bin.kbdd === "shell/kbdd.js", JSON.stringify(manifest.bin));
  const copy = (floor: string) => {
    const at = temporary("kbdd-launch-");
    mkdirSync(join(at, "shell"));
    writeFileSync(join(at, "package.json"), JSON.stringify({ type: "module", engines: { node: `>=${floor}` } }), "utf8");
    writeFileSync(join(at, "shell/kbdd.js"), readFileSync(join(ROOT, "shell/kbdd.js"), "utf8"), "utf8");
    writeFileSync(join(at, "shell/cli.ts"), "process.stdout.write('loaded\\n');\n", "utf8");
    try {
      return { out: execFileSync("node", [join(at, "shell/kbdd.js")], { encoding: "utf8" }), code: 0 };
    } catch (err){
      const failed = childFailure(err);
      return { out: (failed.stdout ?? "") + (failed.stderr ?? ""), code: failed.status };
    }
  };
  const [major, minor] = process.versions.node.split(".").map(Number);
  for (const floor of [`${major + 1}.0`, `${major}.${minor + 1}`]){
    const old = copy(floor);
    ok(`below a floor of ${floor} it says so with 2, and loads nothing`,
       old.code === 2 && old.out.includes(`needs node ${floor}`) && !old.out.includes("loaded"), old.out);
  }
  for (const floor of [`${major}.${minor}`, `${major - 1}.99`]){
    const fresh = copy(floor);
    ok(`at or above a floor of ${floor} it loads the command`, fresh.code === 0 && fresh.out === "loaded\n", fresh.out);
  }
}

verbs();
unreadableRegistry();
speaks();
language();
sectionsOfLinks();
linksOut();
dataLinksOut();
staleReadings();
renaming();
namedByItself();
sayingWhy();
everyPrintedNameIsTypeable();
listing();
wiring();
sweeps();
rebuilds();
await longRunning();
/* Last, and deliberately: it connects a base that is not there, and every
   suite after it in this file would read a machine with a line gone stale.
   The machine is regenerated between suites, not within one. */
codes();
noAtlasVerb();
unknownFlags();
wholePageOnly();
helpAndVersion();
flagsOfAVerb();
serveTakesNoBase();
initialising();
nodeTooOld();
report();
