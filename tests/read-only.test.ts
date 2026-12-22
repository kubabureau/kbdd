/* A base connected read-only: every tool reads it, and every tool that writes
 * into it refuses, with one refusal.
 *
 *     node tests/read-only.test.ts
 *
 * Read-only is a fact about this machine's connection, kept in the connections
 * base's `read-only:`, and not a fact about the base (ADR-0012): the base's own
 * checkout on another machine stays writable. So the registry is where it is
 * written, and the base's `base.yaml` may not say it.
 *
 * Each write path into a base is asked here, and each refusal leaves the disk
 * as it was. The last test counts the writes in the shell, so a new one has to
 * be named here, with its guard, before the run is green again.
 */
import "./machine-guard.ts";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { parseBase } from "../core/base.ts";
import { Refused } from "../core/refusal.ts";
import { apply, inspect } from "../shell/built.ts";
import { connect, disconnect, listing } from "../shell/connections.ts";
import { declare, undeclare } from "../shell/knowledge.ts";
import { admit, save } from "../shell/notes.ts";
import { TOOLS, methods } from "../shell/mcp.ts";
import { BASE_FILE, MACHINE, MAP_LAYOUT, REGISTRY as MACHINE_REGISTRY, onMachine } from "../shell/paths.ts";
import { byMachineRule, isRegistry, readOnlyAs, writable } from "../shell/registry.ts";
import { ROOT, freePort, ok, rejects, report, temporary } from "./harness.ts";
import { validate } from "./schema.ts";
import type { Roster } from "../core/connection-screen.ts";

/* A registry with its comments in it: the edit is text, and keeping them is
   half of what that buys (ADR-0006). */
const REGISTRY_TEXT = `# The connections base of this test.

name: connections
knowledge: []

# What is connected here.
bases:
  already-here: ../already-here
`;

const top = temporary("read-only-");

function registry(){
  const at = join(temporary("read-only-home-"), "connections");
  mkdirSync(dirname(join(at, BASE_FILE)), { recursive: true });
  writeFileSync(join(at, BASE_FILE), REGISTRY_TEXT, "utf8");
  return at;
}

let count = 0;
/* A base with one note, under declared knowledge. */
function base(itself: string){
  const root = join(top, `${itself}-${++count}`);
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, BASE_FILE), `name: ${itself}\nknowledge:\n  - kb\n`, "utf8");
  writeFileSync(join(root, "kb/one.md"), "# One\n", "utf8");
  return root;
}

/* A base whose built note is out of step with its build: a diagram drawn into
   a note that was never built. */
function drifting(itself: string){
  const root = base(itself);
  mkdirSync(join(root, ".kbdd/data/graphs"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/graphs/g.yaml"),
                "id: g\ntitle: G\ntarget_note: kb/one.md\nnodes:\n  - {id: a, label: A}\n", "utf8");
  return root;
}

const text = (root: string) => readFileSync(join(root, BASE_FILE), "utf8");

/* The refusal itself, with its code: the shells word it, a page says it by the
   code, and a status comes from it. */
function refusedReadOnly(name: string, run: () => unknown, word: string){
  try { run(); ok(name, false, "nothing was refused"); }
  catch (err){ isReadOnly(name, err, word); }
}
async function refusedReadOnlyLater(name: string, run: () => Promise<unknown>, word: string){
  try { await run(); ok(name, false, "nothing was refused"); }
  catch (err){ isReadOnly(name, err, word); }
}
const isReadOnly = (name: string, err: unknown, word: string) =>
  ok(name, err instanceof Refused && err.code === "base-read-only"
     && (err.params as { name: string }).name === word, String(err));

/* The key, read by the registry's rule and refused by a project's. */
function theKey(){
  const said = parseBase(`${REGISTRY_TEXT}\nread-only:\n  - already-here\n`, BASE_FILE, { machine: true });
  ok("the registry lists its read-only connections",
     JSON.stringify(said.readOnly) === JSON.stringify(["already-here"]), JSON.stringify(said.readOnly));
  ok("and a registry without the key lists none",
     parseBase(REGISTRY_TEXT, BASE_FILE, { machine: true }).readOnly.length === 0);
  ok("an empty list is none too",
     parseBase(`${REGISTRY_TEXT}read-only: []\n`, BASE_FILE, { machine: true }).readOnly.length === 0);
  /* A word nobody connected would leave the base it was meant for writable, in
     silence: a typo is the commonest way to get one. */
  rejects("a word that is not connected is refused",
          () => parseBase(`${REGISTRY_TEXT}read-only:\n  - not-here\n`, BASE_FILE, { machine: true }),
          "'read-only' names 'not-here', which is not connected");
  rejects("and so is a list that is not a list of words",
          () => parseBase(`${REGISTRY_TEXT}read-only: already-here\n`, BASE_FILE, { machine: true }),
          "'read-only' has to be a list");
  rejects("and a word named twice",
          () => parseBase(`${REGISTRY_TEXT}read-only:\n  - already-here\n  - already-here\n`, BASE_FILE,
                          { machine: true }),
          "names 'already-here' twice");
  /* A base that says it is read-only says something about every machine it is
     checked out on, its author's included: that is the registry's to say. */
  rejects("a project's own base.yaml may not say it",
          () => parseBase("name: mine\nread-only: true\n", BASE_FILE),
          "'read-only' is said by the connections base");
}

/* Connecting read-only is one more line, in the same file, as text. */
function connecting(){
  const at = registry();
  const before = text(at);
  const near = base("calls-itself-this");
  const said = connect(at, near, { readOnly: true });
  ok("connecting read-only answers that it did", said.readOnly === true, JSON.stringify(said));
  const after = text(at);
  ok("the word goes under read-only:", /\nread-only:\n {2}- calls-itself-this\n/.test(after), after);
  ok("and nothing else in the hand-written file moves",
     after.split("\n").filter((l) => !l.includes("calls-itself-this")
                                     && !l.startsWith("read-only:") && !l.startsWith("# "))
       .join("\n").trim() === before.split("\n").filter((l) => !l.startsWith("# ")).join("\n").trim()
     && after.startsWith("# The connections base of this test."),
     after);
  ok("the base is read-only here, by the word it is connected under",
     readOnlyAs(at, near) === "calls-itself-this", String(readOnlyAs(at, near)));

  const second = base("another");
  connect(at, second, { readOnly: true });
  ok("a second one joins the same list",
     /\nread-only:\n {2}- calls-itself-this\n {2}- another\n/.test(text(at)), text(at));

  const plain = base("plain");
  const writableOne = connect(at, plain);
  ok("connecting without the flag connects a writable base",
     writableOne.readOnly === false && readOnlyAs(at, plain) === null, JSON.stringify(writableOne));

  /* A refusal leaves nothing behind, the read-only line included. */
  const was = text(at);
  rejects("a name the registry refuses is refused read-only too",
          () => connect(at, base("x"), { name: "https", readOnly: true }), "URL scheme");
  ok("and the registry is as it was", text(at) === was, text(at));

  /* The connections base is the list: it is written by every connect, so it is
     never read-only (ADR-0012). */
  rejects("the connections base is never connected read-only",
          () => connect(at, at, { readOnly: true }), "cannot be connected read-only");
  ok("which leaves the registry as it was", text(at) === was, text(at));
}

/* Taking the line out takes the mark out with it; connecting again without the
   flag is a writable connection. */
function disconnecting(){
  const at = registry();
  const near = base("leaving");
  connect(at, near, { readOnly: true });
  disconnect(at, "leaving");
  ok("disconnecting takes the word out of both lists",
     !text(at).includes("leaving"), text(at));
  ok("and the registry still reads", parseBase(text(at), BASE_FILE, { machine: true }).readOnly.length === 0);
  /* A key left standing with nothing under it reads the same, but the next
     person to open the file should find an empty list, not a residue. */
  ok("the last mark out leaves an empty list", /\nread-only: \[\]\n/.test(text(at)), text(at));
  connect(at, near);
  ok("connected again without the flag, the base is writable", readOnlyAs(at, near) === null, text(at));
}

/* What `bases` answers: the field is always there, and it is the registry's,
   so even a base that cannot be read says it. */
function listed(){
  const at = registry();
  const ro = base("kept");
  const rw = base("open");
  connect(at, ro, { readOnly: true });
  connect(at, rw);
  const broken = base("broken");
  connect(at, broken, { readOnly: true });
  writeFileSync(join(broken, BASE_FILE), "name: [not a name\n", "utf8");
  const row = (word: string) => listing(at).find((r) => r.name === word);
  ok("a read-only base is listed read-only", row("kept")?.read_only === true, JSON.stringify(row("kept")));
  ok("a writable one is not", row("open")?.read_only === false, JSON.stringify(row("open")));
  ok("the connections base is not", row("connections")?.read_only === false, JSON.stringify(row("connections")));
  ok("and a base that cannot be read still says it, because the registry says it",
     row("broken")?.read_only === true && "error" in (row("broken") ?? {}), JSON.stringify(row("broken")));
}

/* The guard: one function, one refusal, for every write. */
function theGuard(){
  const at = registry();
  const near = base("guarded");
  connect(at, near, { readOnly: true });
  refusedReadOnly("a read-only base is refused, under the word it is connected by",
                  () => writable(at, near), "guarded");
  ok("a base connected under no word is writable", (() => { writable(at, base("loose")); return true; })());
  ok("so is the connections base", (() => { writable(at, at); return true; })());
  /* The same folder by another way in is the same base. */
  const link = join(top, "a-link-to-it");
  symlinkSync(near, link);
  refusedReadOnly("and a path through a link to it is the same base", () => writable(at, link), "guarded");
  /* Named in the registry by a path that leads through a link: the folder
     answers, not the spelling. */
  const at2 = registry();
  connect(at2, link, { readOnly: true, name: "by-link" });
  refusedReadOnly("a base connected by a link is refused by its own path", () => writable(at2, near), "by-link");

  /* On a file system that ignores case, as macOS's does by default, one folder
     answers to every spelling of its name. A guard that compares spellings
     leaves the same base named in another case writable. */
  const cased = join(top, "MyBase");
  mkdirSync(join(cased, ".kbdd/data"), { recursive: true });
  writeFileSync(join(cased, BASE_FILE), "name: cased\nknowledge: []\n", "utf8");
  const other = join(top, "mybase");
  if (!existsSync(other)) ok("(a case-sensitive file system: one folder has one spelling here)", true);
  else {
    const at3 = registry();
    connect(at3, cased, { readOnly: true, name: "cased" });
    refusedReadOnly("a base named in another case is the same read-only base", () => writable(at3, other), "cased");
    ok("and the connections base named in another case is the registry",
       isRegistry(at3, join(dirname(at3), "CONNECTIONS")) && byMachineRule(at3, join(dirname(at3), "Connections")));
    ok("and the machine's own place named in another case is on the machine",
       onMachine(join(dirname(MACHINE), basename(MACHINE).toUpperCase(), "connections")));
  }
}

/* Every use case that writes into a base refuses first, and leaves the disk as
   it was; `kbdd check` writes nothing and answers. */
async function theUseCases(){
  const at = registry();
  const near = base("kept-as-it-is");
  connect(at, near, { readOnly: true });
  const before = snapshot(near);

  await refusedReadOnlyLater("saving a note is refused", () => save(at, near, "kb/two.md", "# Two\n"),
                             "kept-as-it-is");
  refusedReadOnly("and so is admitting one, which the page's write asks",
                  () => admit(at, near, "kb/one.md", "# One, changed\n"), "kept-as-it-is");
  refusedReadOnly("declaring knowledge is refused", () => declare(at, near, "elsewhere"), "kept-as-it-is");
  refusedReadOnly("and undeclaring it", () => undeclare(at, near, "kb"), "kept-as-it-is");
  await refusedReadOnlyLater("building the base is refused", () => apply(at, near), "kept-as-it-is");
  ok("and nothing in the base changed", snapshot(near) === before, snapshot(near));

  const seen = await inspect(at, near);
  ok("checking it answers, because it writes nothing", seen.counted.notes === 1, JSON.stringify(seen.counted));
  ok("and says it is read-only here", seen.readOnly === true, JSON.stringify(seen));

  /* The same acts on a writable base succeed: the refusal is the mark's, not
     the base's. */
  const open = base("written-into");
  connect(at, open);
  await save(at, open, "kb/two.md", "# Two\n");
  ok("a writable base takes the same note", readFileSync(join(open, "kb/two.md"), "utf8") === "# Two\n");
  ok("and checking it says it is not read-only", (await inspect(at, open)).readOnly === false);
}

/* Every file of a base and what is in it, to say that nothing changed. */
function snapshot(root: string): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))){
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(`${full}\n${readFileSync(full, "utf8")}`);
    }
  };
  walk(root);
  return out.join("\n---\n");
}

/* The command: `--read-only` on `connect`, the refusal on every verb that
   writes, and `check` answering. A machine of its own, named by KBDD_HOME, so
   the command's registry is this test's. */
function theCommand(){
  const home = temporary("read-only-machine-");
  const at = join(home, "connections");
  mkdirSync(dirname(join(at, BASE_FILE)), { recursive: true });
  writeFileSync(join(at, BASE_FILE), REGISTRY_TEXT, "utf8");
  const cli = (...args: string[]) => {
    const run = spawnSync("node", [join(ROOT, "shell/cli.ts"), ...args],
                          { cwd: top, encoding: "utf8", env: { ...process.env, KBDD_HOME: home } });
    return { code: run.status, out: run.stdout, err: run.stderr };
  };
  const near = base("by-command");
  const connected = cli("connect", near, "--read-only");
  ok("connect --read-only connects read-only, and says so",
     connected.code === 0 && connected.out.includes("read-only")
     && readOnlyAs(at, near) === "by-command", JSON.stringify(connected));
  const before = snapshot(near);

  const built = cli("build", "by-command");
  ok("build refuses it, as a base it could not answer for",
     built.code === 2 && built.err.includes("connected read-only"), JSON.stringify(built));
  const page = cli("spa", "by-command");
  ok("and so does spa, which writes its page into the base",
     page.code === 2 && page.err.includes("connected read-only") && !existsSync(join(near, ".kbdd/kb.html")),
     JSON.stringify(page));
  ok("nothing in the base changed", snapshot(near) === before, snapshot(near));
  const checked = cli("check", "by-command");
  ok("check answers for it", checked.code === 0 && checked.out.includes("ok  by-command"), JSON.stringify(checked));

  /* Drift in a read-only base is still drift, and still red. What it is not is
     a thing to build here: that build is refused, so the line says where the
     base is rebuilt instead. */
  const stale = drifting("stale-here");
  cli("connect", stale, "--read-only");
  const red = cli("check", "stale-here");
  ok("check of a read-only base with drift is red", red.code === 1 && red.out.includes("1 out of step"),
     JSON.stringify(red));
  ok("and does not tell to build what it would refuse to build", !red.out.includes("kbdd build"), red.out);
  ok("but says the copy here is read-only and is rebuilt where the base is written",
     /out of step with its build and read-only here: it is rebuilt where the base is written/.test(red.out),
     red.out);
  const writable = drifting("stale-open");
  cli("connect", writable);
  const open = cli("check", "stale-open");
  ok("a writable base with drift is still told to build",
     open.code === 1 && open.out.includes("Run: kbdd build stale-open"), open.out);

  /* A sweep builds what it may and says what it may not: a read-only base is
     not a base that could not be read. */
  const all = cli("build", "--all");
  ok("build --all passes it by with its own word, and the run stays green",
     all.code === 0 && /^ {2}read-only by-command — not built here$/m.test(all.out), JSON.stringify(all));
  ok("and the sweep wrote nothing into it", snapshot(near) === before, snapshot(near));

  const listed = cli("bases");
  ok("bases says which one is read-only",
     /by-command — 1 notes, read-only/.test(listed.out), listed.out);
  const json = cli("bases", "--json");
  ok("and bases --json says it in read_only",
     (JSON.parse(json.out) as { bases: { name: string; read_only: boolean }[] }).bases
       .find((b) => b.name === "by-command")?.read_only === true, json.out);

  const elsewhere = cli("build", "by-command", "--read-only");
  ok("--read-only on another verb is refused",
     elsewhere.code === 2 && elsewhere.err.includes("--read-only is for connect"), JSON.stringify(elsewhere));

  cli("disconnect", "by-command");
  const again = cli("connect", near);
  ok("connected again without the flag, it is writable",
     again.code === 0 && readOnlyAs(at, near) === null && cli("build", "by-command").code === 0,
     JSON.stringify(again));
}

/* The agent's shell: `read_only` on `connect`, and the refusal from every tool
   that writes. The machine the tests share, put back on exit by the harness. */
async function theAgent(){
  const call = async (name: string, args: Record<string, unknown>) => {
    const answered = await methods["tools/call"]({ name, arguments: args }) as
      { content: { text: string }[]; isError: boolean; structuredContent?: Record<string, unknown> };
    const schema = TOOLS.find((tool) => tool.name === name)?.outputSchema;
    const misfit = !answered.isError && schema ? validate(schema, answered.structuredContent) : null;
    if (misfit) ok(`${name} answers in its declared shape`, false, misfit);
    return { bad: answered.isError, text: answered.content[0].text, said: answered.structuredContent ?? {} };
  };
  const near = base("by-agent");
  const before = snapshot(near);
  const connected = await call("connect", { path: near, read_only: true });
  ok("connect with read_only connects read-only, and answers it",
     !connected.bad && connected.said.read_only === true
     && readOnlyAs(MACHINE_REGISTRY, near) === "by-agent", connected.text);
  const plain = await call("connect", { path: base("by-agent-open") });
  ok("and without it answers a writable one", !plain.bad && plain.said.read_only === false, plain.text);
  const odd = await call("connect", { path: base("by-agent-odd"), read_only: "yes" });
  ok("read_only that is not true or false is refused", odd.bad && odd.text.includes("read_only is true or false"),
     odd.text);

  const listed = await call("bases", {});
  ok("bases says it", (listed.said.bases as { name: string; read_only: boolean }[])
       .find((b) => b.name === "by-agent")?.read_only === true, listed.text);
  for (const [tool, args] of [["save_note", { base: "by-agent", path: "kb/two.md", text: "# Two\n" }],
                              ["declare", { base: "by-agent", path: "kb" }],
                              ["undeclare", { base: "by-agent", path: "kb" }]] as const){
    const seen = await call(tool, args);
    ok(`${tool} refuses it`, seen.bad && seen.text.includes("connected read-only"), seen.text);
  }
  const checked = await call("check", { base: "by-agent" });
  ok("check answers for it", !checked.bad, checked.text);
  const [one] = checked.said.bases as { read_only?: boolean }[];
  ok("and says it is read-only here, so its drift is not built here", one?.read_only === true, checked.text);
  const other = await call("check", { base: "by-agent-open" });
  ok("a writable base is checked as not read-only",
     (other.said.bases as { read_only?: boolean }[])[0]?.read_only === false, other.text);
  ok("and nothing in the base changed", snapshot(near) === before, snapshot(near));
}

/* The page's server: a write into a read-only base is 403 with its code, the
   layout too, and the page is told the base is read-only. */
async function theServer(){
  const at = registry();
  const near = base("served");
  const open = base("served-open");
  connect(at, near, { readOnly: true });
  connect(at, open);
  const before = snapshot(near);
  const port = await freePort();
  const server = spawn(process.execPath, [join(ROOT, "shell/cli.ts"), "serve", "--port", String(port), at],
                       { cwd: top, env: { ...process.env, KBDD_NO_RELOAD: "1", KBDD_CEILING: top } });
  try {
    await new Promise<void>((ready, fail) => {
      let out = "";
      const timer = setTimeout(() => fail(new Error(`the server did not start: ${out}`)), 10000);
      server.stdout.on("data", (b) => { out += b; if (out.includes("http://")){ clearTimeout(timer); ready(); } });
      server.stderr.on("data", (b) => { out += b; });
    });
    const origin = `http://127.0.0.1:${port}`;
    const send = async (where: string, method: string, body: unknown) => {
      const answer = await fetch(`${origin}${where}`, { method, headers: { "content-type": "application/json" },
                                                         body: JSON.stringify(body) });
      const text = await answer.text();
      let refused: string | null = null;
      try { refused = (JSON.parse(text) as { refused?: string }).refused ?? null; } catch { refused = null; }
      return { status: answer.status, refused, text };
    };
    const note = await send("/served/write", "PUT", { path: "kb/one.md", text: "# Changed\n", was: "# One\n" });
    ok("the page's write of a note is 403, with the code",
       note.status === 403 && note.refused === "base-read-only", JSON.stringify(note));
    const layout = await send("/served/write", "PUT", { path: MAP_LAYOUT, text: "{}\n" });
    ok("and so is its write of the map layout",
       layout.status === 403 && layout.refused === "base-read-only", JSON.stringify(layout));
    const declared = await send("/bases", "POST", { do: "declare", name: "served", path: "kb" });
    ok("and the connection screen's declare",
       declared.status === 403 && declared.refused === "base-read-only", JSON.stringify(declared));
    ok("nothing in the base changed", snapshot(near) === before, snapshot(near));

    /* The connection screen: it shows the mark, and connects read-only through
       the same `connect` as the other shells. */
    const listed = await (await fetch(`${origin}/bases`)).json() as Roster;
    const mark = (name: string) => listed.bases.find((b) => b.name === name)?.readOnly;
    ok("the screen is told which bases are read-only",
       mark("served") === true && mark("served-open") === false, JSON.stringify(listed.bases));
    const shipped = base("shipped");
    const connected = await send("/bases", "POST", { do: "connect", path: shipped, name: "shipped", readOnly: true });
    ok("the screen connects a base read-only",
       connected.status === 200 && readOnlyAs(at, shipped) === "shipped"
       && (JSON.parse(connected.text) as Roster).bases.find((b) => b.name === "shipped")?.readOnly === true,
       JSON.stringify(connected));
    const plain = base("shipped-open");
    const writable = await send("/bases", "POST", { do: "connect", path: plain, name: "shipped-open", readOnly: false });
    ok("and a writable one when it is not asked to",
       writable.status === 200 && readOnlyAs(at, plain) === null, JSON.stringify(writable));
    const odd = base("shipped-odd");
    const yes = await send("/bases", "POST", { do: "connect", path: odd, name: "shipped-odd", readOnly: "yes" });
    ok("read-only that is not true or false is refused, and nothing is connected",
       yes.status === 400 && yes.refused === "read-only-not-yes-no" && !text(at).includes("shipped-odd"),
       JSON.stringify(yes));

    const page = await (await fetch(`${origin}/served`)).text();
    ok("the page of a read-only base is told so", page.includes('"readOnly":true'), page.slice(0, 200));
    const other = await (await fetch(`${origin}/served-open`)).text();
    ok("and the page of a writable one is not", !other.includes('"readOnly":true'));
    const written = await send("/served-open/write", "PUT", { path: "kb/one.md", text: "# Changed\n", was: "# One\n" });
    ok("a writable base on the same server takes the write", written.status === 200, JSON.stringify(written));
  } finally {
    server.kill();
  }
}

/* Every write the shell makes, counted by file, each with what guards it.
 *
 * The tests above prove each guard by its behaviour; this one makes a new write
 * fail the run until somebody names it here and says whether it writes into a
 * base, and, if it does, which test shows it refused. A write added beside an
 * existing one in a guarded use case changes the count too: whoever adds it
 * reads this list. */
const WRITES: Record<string, { count: number; why: string }> = {
  "shell/atomic.ts": { count: 4, why: "the write itself: every caller below is counted where it calls" },
  "shell/notes.ts": { count: 2, why: "save: after admit, which calls writable() first (theUseCases)" },
  "shell/knowledge.ts": { count: 1, why: "declare and undeclare: writable() first (theUseCases)" },
  "shell/built.ts": { count: 1, why: "apply: writable() first (theUseCases; build in theCommand)" },
  "shell/serve.ts": { count: 2, why: "the page's write, a note or the layout: writable() first (theServer)" },
  "shell/cli.ts": { count: 1, why: "spa writes kb.html into the base: writable() first (theCommand)" },
  "shell/connections.ts": { count: 5, why: "the registry, never read-only; and a base being made, which is not connected yet" },
};
function everyWriteIsNamed(){
  const WRITE = /\b(?:writeAtomic|writeFileSync|appendFileSync|renameSync|rmSync|rmdirSync|unlinkSync|mkdirSync|cpSync|copyFileSync|symlinkSync|truncateSync|createWriteStream)\(/g;
  const found: Record<string, number> = {};
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })){
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (rel.endsWith(".ts")){
        const calls = readFileSync(join(ROOT, rel), "utf8").match(WRITE)?.length ?? 0;
        if (calls) found[rel] = calls;
      }
    }
  };
  walk("shell");
  const known = Object.fromEntries(Object.entries(WRITES).map(([file, { count }]) => [file, count]));
  ok("every write in the shell is named here, with what guards it",
     JSON.stringify(found, Object.keys(found).sort()) === JSON.stringify(known, Object.keys(known).sort()),
     `found ${JSON.stringify(found)}, named ${JSON.stringify(known)}`);
  /* And no shell reaches the disk by the promise API, which the count above
     would not see. */
  const promised = readdirSync(join(ROOT, "shell"), { recursive: true })
    .filter((rel) => String(rel).endsWith(".ts"))
    .filter((rel) => readFileSync(join(ROOT, "shell", String(rel)), "utf8").includes("node:fs/promises"));
  ok("and none writes through node:fs/promises, which this does not count", promised.length === 0,
     promised.join(", "));
}

theKey();
connecting();
disconnecting();
listed();
theGuard();
await theUseCases();
theCommand();
await theAgent();
await theServer();
everyWriteIsNamed();
report();
