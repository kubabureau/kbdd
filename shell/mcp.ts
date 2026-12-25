/* The base, for an agent.
 *
 *     node shell/mcp.ts
 *
 * A third shell beside `cli.ts` and `serve.ts`, and the same rule holds: not
 * one rule of its own, everything through `core/`. The person's agent does the
 * reasoning; this hands it evidence and refuses what the base refuses
 * (ADR-0013).
 *
 * A base is an argument of every call (ADR-0006), said as a path or as the name
 * it is connected under. A name ties every call to what is connected on this
 * machine, and that is accepted: an agent has no way to learn a path, so with
 * paths alone a person would have to supply one for every base but the
 * repository the agent stands in. The registry *is* the machine's state,
 * curated by hand on the connection screen, so the dependency is the one it
 * exists for.
 *
 * Local and unauthenticated, like the server: it speaks over a pipe to a
 * process on this machine, started by the client that owns it.
 *
 * What the tools are is not decided here. ADR-0013 decides it: evidence the
 * core already holds, which, without a tool, costs an agent a throwaway script
 * for each question. `kb/00-meta/working-with-mcp.md` lists the tools and what
 * is deliberately absent — the next free ADR number, which no base declares,
 * and a reverse index, for which no client has shown a case.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { type Inspected, type Swept, inspect, sweep } from "./built.ts";
import { connect, disconnect, listing } from "./connections.ts";
import { declare, undeclare } from "./knowledge.ts";
import { type Methods, answer, pump } from "./rpc.ts";
import { BASE_FILE, REGISTRY } from "./paths.ts";
import { baseAt, byMachineRule, connected, declaring } from "./registry.ts";
import { save } from "./notes.ts";
import { leadsOutside, readInside, within } from "./walk.ts";
import { knowledgeFiles, linkLookup, readBase } from "./read-base.ts";
import { type Base, outsideBase, outsideKnowledge, parseBase } from "../core/base.ts";
import { noteTargets } from "../core/links.ts";
import { Refused } from "../core/refusal.ts";
import { TOLD } from "../core/language.ts";

const NAME = "kbdd";
/* The package's own version, read from its manifest: `package.json` sits one
   folder above this module in the working copy and above `shell/` in the built
   package alike. A literal here would be a second place to bump, and would
   stay behind. */
const VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as
                 { version: string }).version;

/* Versions of the protocol this speaks. The client proposes one and the server
   answers with one it supports; a client asking for something else is answered
   with the newest here rather than refused, which is what the specification
   asks for. The surface used — tools and nothing else — has not changed across
   any of them. */
const SPOKEN = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

/* What a tool is called with: whatever the agent sent, read by the tool that
   needs it. The schema below says what is expected, and nothing enforces it. */
type Args = Record<string, unknown>;

/* The part of JSON Schema the contract is written in, and no more of it: a
   keyword outside this list is refused by a test, so the subset grows only by
   a decision. `minItems` and `maxItems` are here for one pair, a
   broken link's note and target. `additionalProperties` as a schema is a map
   whose keys nobody lists ahead: a base's neighbours, by link word. */
export interface Schema {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false | Schema;
  items?: Schema;
  enum?: unknown[];
  anyOf?: Schema[];
  minItems?: number;
  maxItems?: number;
}

/* A declaration rather than an arrow, so the compiler reads a call as the end
   of the path: an arrow's `never` is not followed through a call.

   A plain error, with no marker of its own: `tools/call` answers every throw
   from a tool as `isError`, a refusal and a crash alike, because both are the
   agent's to read. */
function refuse(message: string): never {
  throw new Error(message);
}

/* The base a call is about: a path, the word it is connected under, or the name
   it declares for itself. The disk answers first, so a folder here is never
   shadowed by a name connected months ago; the order and its argument live in
   `baseAt`. A refusal names what is connected, because «not a base» without
   that is a dead end for whoever cannot see the machine. */
function at(params: Args | undefined): string {
  const baseArg = params?.base;
  /* The first answer a new agent sees when the server was started outside a
     base, which is the ordinary way: it says which argument and where the
     choices are, rather than two words with nowhere to go. */
  if (typeof baseArg !== "string" || !baseArg.trim())
    refuse("base is missing: name it in the argument `base`, by its path, the word it is connected under "
           + "or the name it declares; the tool `bases` lists what is connected here");
  const root = baseAt(REGISTRY, baseArg);
  if (!root){
    /* «Nobody answers to this» and «two bases do» are different circumstances,
       and an agent told the first when it was the second goes looking in the
       wrong place. `baseAt` refuses both by answering nothing; which it was is
       `declaring`'s to say (ADR-0007). */
    const { found, unreadable } = declaring(REGISTRY, baseArg);
    if (found.length > 1)
      refuse(`two bases call themselves '${baseArg}', so the name means neither: `
             + found.join(", "));
    /* With a base on this machine unreadable, «no base declares that» is a
       guess: the one that would have is exactly the one that did not answer. */
    if (unreadable.length)
      refuse(`whether '${baseArg}' is a base cannot be told: `
             + `${unreadable.length} connected base(s) could not be read — `
             + unreadable.map((b) => `${b.word} (${b.why})`).join("; "));
    const names = Object.keys(connected(REGISTRY));
    refuse(`'${baseArg}' is not a base on disk, a word connected here, or a name any base declares`
           + (names.length ? `. Connected: ${names.join(", ")}` : ", and nothing is connected"));
  }
  return root;
}

/* What a base declares, read by the rule of the place it sits in: the
   registry names projects by absolute path, a project names them by name
   (ADR-0006, ADR-0007). One rule for every tool, because a tool that reads it
   with no rule refuses the connections base over a path it is allowed to hold. */
function declarationOf(root: string): Base {
  return parseBase(readInside(root, BASE_FILE), BASE_FILE,
                   { machine: byMachineRule(REGISTRY, root) });
}


/* A note to read: a path that stays in the base, a note, under what it declared
   as knowledge, and a file that is there. The same rules as a write, so an agent
   cannot read what it could not write there: a key file kept beside
   the notes is no note. */
function existing(root: string, params: Args | undefined){
  const path = String(params?.path ?? "");
  if (!path) refuse("path is missing");
  const outside = outsideBase(path);
  if (outside) throw outside;
  const away = leadsOutside(root, path);
  if (away) throw away;
  const beyond = outsideKnowledge(declarationOf(root), path);
  if (beyond) throw beyond;
  if (!path.endsWith(".md"))
    throw new Refused("not-a-note", { path }, `only notes are read, and ${path} is not a note: a note ends in .md`);
  if (!existsSync(join(root, path))) refuse(`no such note: ${path}`);
  return path;
}


/* The word this machine connected a base under — what `name` is in a sweep, so
   that the field does not mean two things depending on whether a base was named.
   Not the folder, which is where a base happens to sit: a third word, neither
   its identity nor this machine's word for it (ADR-0007), and an agent reading
   it beside `declares` would take the two for a contradiction.

   `null` for a base reached by its path and connected under nothing. A root
   connected twice is named by the word it was asked by, and asked any other way
   by neither: picking one of two is the guess `disconnect` refuses too.

   It reads the registry even when the base was given by a path, so a registry
   that cannot be read refuses `check` by path as well. Answering `null`
   instead would say «connected under nothing» about a file that says
   otherwise — the lie `connected` throws rather than tell. */
function connectedAs(root: string, asked: string){
  const all = connected(REGISTRY);
  const words = Object.keys(all).filter((word) => all[word] === root);
  if (words.includes(asked.trim())) return asked.trim();
  return words.length === 1 ? words[0] : null;
}

/* What a tool answers: one object, which goes to the client twice — as
   `structuredContent`, which its declared shape holds, and written out as the
   text block, for a client that reads text. One object for both, so the two
   cannot say different things.

   `note` alone answers text and nothing structured. An agent client hands the
   model `structuredContent` when there is one, and a note sent as
   `{ path, text }` reaches the model as an escaped string (Claude Code does
   this); the file itself is what an agent reads. */
interface Answer { structured?: Record<string, unknown>; text: string }

function toolAnswer(value: object): Answer {
  return { structured: value as Record<string, unknown>, text: JSON.stringify(value, null, 2) };
}

/* Shorthand for the declared shapes below, so each reads as the answer it
   describes. An object is closed: a field it does not list fails the tests,
   which is how a change of shape is noticed. Every field it lists is required
   unless named in `optional`. */
const closed = (properties: Record<string, Schema>, optional: string[] = []): Schema =>
  ({ type: "object", properties, additionalProperties: false,
     required: Object.keys(properties).filter((name) => !optional.includes(name)) });
const listOf = (items: Schema): Schema => ({ type: "array", items });
const text: Schema = { type: "string" };
const textOrNull: Schema = { type: ["string", "null"] };
const count: Schema = { type: "integer" };
const yesNo: Schema = { type: "boolean" };

/* What `check` finds in one base, the same in `check` and after `save_note`.
   `broken` is a pair, the note and the target it names, and `no_section`
   holds the pairs of it whose note is there and lacks the section named. */
const INSPECTED: Record<string, Schema> = {
  counted: closed({ notes: count, artefacts: count }),
  declares: textOrNull,
  drift: listOf(text),
  stale_readings: listOf(text),
  broken: listOf({ type: "array", items: text, minItems: 2, maxItems: 2 }),
  no_section: listOf({ type: "array", items: text, minItems: 2, maxItems: 2 }),
  unchecked: listOf(closed({ note: text, target: text, base: text, wanted: text, why: { anyOf: [
    closed({ kind: { enum: ["many"] } }),
    closed({ kind: { enum: ["unreadable"] },
             unreadable: listOf(closed({ word: text, root: text, why: text })) }),
    closed({ kind: { enum: ["none"] } }),
  ] } })),
  silent: yesNo,
  unmet: listOf(closed({ note: text, why: text, hand: text })),
  outside: listOf(text),
  read_only: yesNo,
  language: closed({ declared: text, notes: { enum: [...TOLD] } }),
};

/* `language` is there only when the notes are in another base language than
   the declared one. `declared` is the tag as the base declares it,
   any language tag (ADR-0019); `notes` is one the measure tells. */
const INSPECTED_OPTIONAL = ["language"];

/* One base's answer in the contract's words. `staleReadings` is
   `stale_readings` on the wire, beside `drift`; `noSection` is `no_section`,
   beside `broken`; `readOnly` is `read_only` and comes after `outside`, and
   `language` follows only when there is one. */
const inspectedOnWire = ({ counted, declares, drift, staleReadings, broken, noSection, readOnly, language, ...found }: Inspected) =>
  ({ counted, declares, drift, stale_readings: staleReadings, broken, no_section: noSection, ...found, read_only: readOnly,
     ...(language ? { language } : {}) });

/* One base of a sweep in the contract's words: the answer spread beside the
   name, or `absent`, or `error` with why it could not be read. */
const sweptOnWire = ({ name, root, ...rest }: Swept<Inspected>) =>
  (rest.kind === "answered" ? { name, root, ...inspectedOnWire(rest.answer) }
    : rest.kind === "absent" ? { name, root, absent: true } : { name, root, error: rest.why });

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  /* Every tool declares one but `note`, which answers the file (see Answer). */
  outputSchema?: Schema;
  run(params: Args): Answer | Promise<Answer>;
}

/* How the person sorts a base on this machine (ADR-0027). */
const sorted = { category: textOrNull, project: textOrNull, side: textOrNull };

const basesTool: Tool = {
  name: "bases",
  description: "Every base connected on this machine: the word it is connected "
    + "under (`name`), what it calls itself (`declares`, null when it declares "
    + "no name), where it is, what it declares as knowledge, and the neighbours "
    + "it declares (`neighbours`: link word to the name the neighbour declares, "
    + "as its `bases:` writes them; empty when it declares none), and the "
    + "language it declares (`language`: the tag as its `language:` writes it, "
    + "`en` when it declares none); a note written into a base is written in its "
    + "language. The two names "
    + "differ when it was connected under another word, and that is not a "
    + "fault. Either may be given as `base` to the other tools, and so may a "
    + "path to a base that is not connected at all. `read_only` is true for a "
    + "base this machine connected read-only: every tool reads it, and every tool "
    + "that writes into it refuses. A base that cannot be read says why in `error`, "
    + "with `knowledge`, `neighbours` and `language` null; `read_only` is still there, "
    + "because the registry says it, not the base. `category`, `project` and "
    + "`side` are how the person sorts the bases of this machine: the bases of one "
    + "project share `project` and differ by `side`; each is null when the registry "
    + "does not say it or its `categories:` cannot be read.",
  inputSchema: { type: "object", properties: {} },
  outputSchema: closed({ bases: listOf({ anyOf: [
    closed({ name: text, declares: textOrNull, root: text, knowledge: listOf(text),
             neighbours: { type: "object", additionalProperties: text }, language: text,
             read_only: yesNo, ...sorted }),
    closed({ name: text, root: text, knowledge: { type: "null" }, neighbours: { type: "null" },
             language: { type: "null" }, read_only: yesNo, ...sorted, error: text }),
  ] }) }),
  /* The command's `bases --json` prints the same rows: one answer, computed
     in `connections.ts`. */
  run: () => toolAnswer({ bases: listing(REGISTRY) }),
};

const notesTool: Tool = {
  name: "notes",
  description: "Every note of a base: path, type, status and title. The declared "
    + "knowledge, walked — nothing outside it is looked at.",
  inputSchema: { type: "object", properties: { base: { type: "string" } }, required: ["base"] },
  /* `type` is never null here: the core's Note always has one, and a base's
     default fills it in. The schema allows null all the same; an answer
     narrower than its schema breaks no client. */
  outputSchema: closed({ notes: listOf(closed({ path: text, type: textOrNull, status: text, title: text })) }),
  run: (params) => {
    const { payload } = readBase(REGISTRY, at(params));
    return toolAnswer({ notes: payload.notes.map(({ path, type, status, title }) =>
      ({ path, type, status, title })) });
  },
};

const noteTool: Tool = {
  name: "note",
  description: "One note, as it is on disk.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, path: { type: "string" } },
                 required: ["base", "path"] },
  run: (params) => {
    const root = at(params);
    const path = existing(root, params);
    const file = readFileSync(join(root, path), "utf8");
    return { text: file };
  },
};

const vocabularyTool: Tool = {
  name: "vocabulary",
  description: "What the base says a note may be: declared types, the one a note "
    + "without a type takes, and what it requires a note to carry. A base that "
    + "declared none is not strict, and says so.",
  inputSchema: { type: "object", properties: { base: { type: "string" } }, required: ["base"] },
  outputSchema: closed({
    types: listOf(closed({ id: text, label: text, color: textOrNull })),
    default: text,
    strict: { type: "boolean" },
    required: { type: ["array", "null"], items: closed({
      when: closed({ type: textOrNull, status: { type: ["array", "null"], items: text } }),
      section: textOrNull, label: textOrNull, backlink: { type: "boolean" }, id: textOrNull }) },
  }),
  run: (params) => {
    const root = at(params);
    const base = declarationOf(root);
    return toolAnswer({ types: base.types, default: base.default, strict: base.strict,
                  required: base.required });
  },
};

const insideTool: Tool = {
  name: "inside",
  description: "What is on the disk inside a project: folders and notes, with how "
    + "many `.md` are under each folder. The same walk the connection screen "
    + "shows, and the only one that looks past what the base declared — which "
    + "is how there is anything to declare in the first place. It proposes "
    + "nothing: the count is a fact, and which of it is knowledge is a "
    + "person's answer. `at` is a path from the project's root, empty for the "
    + "root itself. `parent` is the path one level up, null at the root. "
    + "`error` is there only when the folder could not be read, and says why.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, at: { type: "string" } },
                 required: ["base"] },
  outputSchema: closed({ at: text, parent: textOrNull, error: text,
                         entries: listOf(closed({ name: text, path: text, folder: { type: "boolean" },
                                                  notes: { type: "integer" } })) }, ["error"]),
  run: (params) => {
    const root = at(params);
    const { at: here, parent, entries, error } = within(root, params?.at);
    return toolAnswer({ at: here, parent, entries, ...(error === undefined ? {} : { error }) });
  },
};

const knowledgeTool: Tool = {
  name: "knowledge",
  description: "The paths the base declared as knowledge, and how many notes each "
    + "comes to. A declared path that is not on disk is reported here rather "
    + "than left to stop the build: its `notes` is null and `error` says why.",
  inputSchema: { type: "object", properties: { base: { type: "string" } }, required: ["base"] },
  outputSchema: closed({ knowledge: listOf({ anyOf: [
    closed({ path: text, notes: { type: "integer" } }),
    closed({ path: text, notes: { type: "null" }, error: text }),
  ] }) }),
  run: (params) => {
    const root = at(params);
    const base = declarationOf(root);
    return toolAnswer({ knowledge: base.knowledge.map((path) => {
      try { return { path, notes: knowledgeFiles(root, [path]).files.length }; }
      catch (err){ return { path, notes: null, error: String((err as Error).message || err) }; }
    }) });
  },
};

const linksTool: Tool = {
  name: "links",
  description: "What a note names, where each target lands, and whether it is "
    + "there. A link into another base is a reference and says so.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, path: { type: "string" } },
                 required: ["base", "path"] },
  outputSchema: closed({ links: listOf(closed({ target: text, base: textOrNull, resolved: textOrNull,
                                                exists: { type: "boolean" } })) }),
  run: (params) => {
    const root = at(params);
    const path = existing(root, params);
    const base = declarationOf(root);
    const body = readFileSync(join(root, path), "utf8");
    /* By the rule `kbdd check` uses, so a link it calls broken is not there. */
    const lookup = linkLookup(REGISTRY, root, base.bases);
    return toolAnswer({ links: noteTargets(path, body, base.bases).map((link) =>
      ({ target: link.target, base: link.base, resolved: link.resolved, exists: lookup(link).exists })) });
  },
};

const checkTool: Tool = {
  name: "check",
  description: "What `check` would say, as a list of bases — one named, or every "
    + "base connected on this machine when none is. Each is named twice: "
    + "`name` is the word this machine connected it under (null for a base "
    + "given by a path and connected under none), `declares` what it calls "
    + "itself; the two differ when it was connected under another word, and "
    + "that is not a fault. Each carries what it "
    + "looked at (`counted`) and three lists: artefacts out of step with their "
    + "sources, links that lead nowhere, and notes that do not carry what the "
    + "base requires of them — each of those carries the `note` that falls "
    + "short, `why`, and the `hand` whose editing fixes it, which is the note "
    + "itself unless a closer stayed silent. Empty lists are the green answer. "
    + "A link that names a section (`note.md#heading`, or `#heading` for the note "
    + "itself) leads nowhere when the note has no such heading; `no_section` "
    + "repeats those of `broken` whose note is there and lacks only the section. "
    + "`stale_readings` names the notes whose reading of the neighbours is "
    + "behind them: a neighbour changed and this base did not, so it is a "
    + "notice, not a fault and not drift, and the next build of the base "
    + "refreshes it. "
    + "`outside` names the symbolic links out of the base the walk did not "
    + "follow, to notes and to the base's own data files alike; they are not a fault. "
    + "`language` is there only when most of the notes are written in another "
    + "base language than the one the base declares: `declared` and `notes`, "
    + "the language to declare; a notice, not a fault. "
    + "`read_only` is true when this machine connected the base read-only: its "
    + "drift is not built here, but where the base is written. "
    + "In a sweep a "
    + "base may instead carry `absent`, meaning the registry names it and the "
    + "disk has not got it, or `error`, meaning it is there and could not be read.",
  inputSchema: { type: "object", properties: { base: { type: "string" } } },
  outputSchema: closed({ bases: listOf({ anyOf: [
    closed({ name: textOrNull, root: text, ...INSPECTED }, INSPECTED_OPTIONAL),
    closed({ name: text, root: text, absent: { enum: [true] } }),
    closed({ name: text, root: text, error: text }),
  ] }) }),
  /* A list either way, so that «one base» and «all of them» are the same
     answer of different length rather than two shapes to tell apart. Asking
     about none means the machine, because this shell has no working directory
     to fall back to — the one place its default differs from the command's
     (ADR-0009). */
  run: async (params) => {
    if (params?.base === undefined) return toolAnswer({ bases: (await sweep(REGISTRY)).map(sweptOnWire) });
    const root = at(params);
    /* A string by now: `at` refuses anything else. */
    return toolAnswer({ bases: [{ name: connectedAs(root, params.base as string), root,
                            ...inspectedOnWire(await inspect(REGISTRY, root)) }] });
  },
};

const saveNoteTool: Tool = {
  name: "save_note",
  description: "Write a note, refusing before the file changes what the build "
    + "would refuse after: a type outside the declared vocabulary, a link that "
    + "leads nowhere, a path the project did not declare as knowledge, and what "
    + "the base requires a note of this type to carry. What is "
    + "worth saying and does not stop the write comes back as notices — among "
    + "them a note closed without saying what closed it, which `check` reds on. "
    + "The base is rebuilt afterwards, so nothing is left stale. When the rebuild "
    + "fails for a reason elsewhere in the base, the note stays written: the answer "
    + "has no `check` and says why in `unbuilt`. A hidden path and an instruction "
    + "file of an agent are refused, even under knowledge a person declared.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, path: { type: "string" },
                               text: { type: "string" } },
                 required: ["base", "path", "text"] },
  outputSchema: closed({ written: text, created: yesNo, type: text, notices: listOf(text),
                         rebuilt: listOf(text), check: closed(INSPECTED, INSPECTED_OPTIONAL), unbuilt: text },
                       ["check", "unbuilt"]),
  /* The rule and the act are the use case's (shell/notes.ts); this shell
     names the base and turns a refusal into a tool error. */
  run: async (params) => {
    const root = at(params);
    const text = params?.text;
    if (typeof text !== "string") refuse("text is missing");
    const saved = await save(REGISTRY, root, String(params?.path ?? ""), text, "agent");
    return toolAnswer(saved.check ? { ...saved, check: inspectedOnWire(saved.check) } : saved);
  },
};

/* The registry, written. Without these tools an agent reads the list and can
   do nothing about it, and a person is the only way a base gets connected —
   yet the machine's own list is exactly the sort of state an agent is asked
   to put in order.
 *
 * `create` is deliberately absent. Making a base is making a folder somebody
 * will version, and the two acts that only add and remove a line are the ones
 * worth handing over. */
const connectTool: Tool = {
  name: "connect",
  description: "Name a base on this machine from now on: one line into the "
    + "registry, and nothing else in that hand-written file is touched. The "
    + "folder has to be a base already. Without `name` the base's own declared "
    + "name is taken, and a free one derived from the folder if it declares none. "
    + "With `read_only` true the base is connected read-only on this machine: "
    + "every tool reads it, and every tool that writes into it refuses. The mark "
    + "is lifted only by a person, from the command line or the connection screen: "
    + "connecting for writing a base connected read-only, under any word or path, "
    + "is refused.",
  inputSchema: { type: "object",
                 properties: { path: { type: "string" }, name: { type: "string" },
                               read_only: { type: "boolean" } },
                 required: ["path"] },
  outputSchema: closed({ connected: text, root: text, read_only: yesNo, bases: listOf(text) }),
  run: (params) => {
    const path = String(params?.path ?? "");
    if (!path) refuse("path is missing");
    /* Nothing guessed: `"yes"` taken as true, or as false, connects a base
       other than the one asked for, and only one of the two can be undone
       without a loss (ADR-0012). */
    const readOnly = params?.read_only ?? false;
    if (typeof readOnly !== "boolean") refuse("read_only is true or false");
    let done: ReturnType<typeof connect>;
    try { done = connect(REGISTRY, path, { name: params?.name as string | undefined, readOnly, by: "agent" }); }
    catch (err){ refuse(String((err as Error).message || err)); }
    /* The list afterwards, because that is what the next call has to name and
       what the agent would otherwise ask for again. */
    return toolAnswer({ connected: done.name, root: done.root, read_only: done.readOnly,
                  bases: Object.keys(connected(REGISTRY)) });
  },
};

const disconnectTool: Tool = {
  name: "disconnect",
  description: "Stop this machine from naming a base. The line leaves the registry "
    + "and nothing on disk is touched — no note, no config, no folder. Takes the "
    + "word it is connected under, a path, or the name it declares. A base "
    + "connected read-only is refused: only a person lifts the mark.",
  inputSchema: { type: "object", properties: { base: { type: "string" } }, required: ["base"] },
  outputSchema: closed({ disconnected: text, root: text, bases: listOf(text) }),
  run: (params) => {
    let done: ReturnType<typeof disconnect>;
    try { done = disconnect(REGISTRY, params?.base, "agent"); }
    catch (err){ refuse(String((err as Error).message || err)); }
    return toolAnswer({ disconnected: done.name, root: done.root, bases: Object.keys(connected(REGISTRY)) });
  },
};

const declareTool: Tool = {
  name: "declare",
  description: "Add a path to what the base reads as knowledge. One line goes into "
    + "the config as text and the rest of the hand-written file is untouched. "
    + "A hidden path (a part that starts with a dot) and an instruction file of an "
    + "agent (CLAUDE.md, AGENTS.md and the like) are refused: a person declares them by hand.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, path: { type: "string" } },
                 required: ["base", "path"] },
  outputSchema: closed({ knowledge: listOf(text) }),
  run: (params) => editKnowledge(params, (registry, root, path) => declare(registry, root, path, "agent")),
};

const undeclareTool: Tool = {
  name: "undeclare",
  description: "Stop reading a path as knowledge. The files stay where they are.",
  inputSchema: { type: "object",
                 properties: { base: { type: "string" }, path: { type: "string" } },
                 required: ["base", "path"] },
  outputSchema: closed({ knowledge: listOf(text) }),
  run: (params) => editKnowledge(params, undeclare),
};

/* Every tool, in the order `tools/list` answers with. One const a tool, so a
   reader opens the one they need; the list is only the order. */
const TOOLS: Tool[] = [
  basesTool,
  notesTool,
  noteTool,
  vocabularyTool,
  insideTool,
  knowledgeTool,
  linksTool,
  checkTool,
  saveNoteTool,
  connectTool,
  disconnectTool,
  declareTool,
  undeclareTool,
];

/* Which base, and then the rule. What declaring means — the order between the
   model and the disk, what the connections base is not available for, which rule
   the config is read by — is `knowledge.ts`'s, and this shell is one of its two
   callers. A copy written out here diverges from it. */
function editKnowledge(params: Args, change: typeof undeclare){
  const root = at(params);
  try { return toolAnswer(change(REGISTRY, root, params?.path)); }
  catch (err){ return refuse(String((err as Error).message || err)); }
}

const listed = TOOLS.map(({ name, description, inputSchema, outputSchema }) =>
  ({ name, description, inputSchema, ...(outputSchema ? { outputSchema } : {}) }));

export const methods: Methods = {
  initialize: (params) => {
    const asked = (params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
    return {
      protocolVersion: typeof asked === "string" && SPOKEN.includes(asked) ? asked : SPOKEN[0],
      capabilities: { tools: {} },
      serverInfo: { name: NAME, version: VERSION },
    };
  },
  "notifications/initialized": () => null,
  "tools/list": () => ({ tools: listed }),
  "tools/call": async (params) => {
    const call = params as { name?: unknown; arguments?: Args } | undefined;
    const tool = TOOLS.find((t) => t.name === call?.name);
    /* Unknown tool is the protocol's fault, not the tool's: there was nothing to
       run. A tool that ran and refused is a result the agent reads. */
    if (!tool) throw Object.assign(new Error(`no such tool: ${call?.name}`), { code: -32602 });
    try {
      const { structured, text } = await tool.run(call?.arguments ?? {});
      return { content: [{ type: "text", text }], ...(structured ? { structuredContent: structured } : {}),
               isError: false };
    } catch (err){
      return { content: [{ type: "text", text: String((err as Error | null)?.message || err) }],
               isError: true };
    }
  },
};

export { TOOLS };

/* Started by the client that owns it, and only then. Imported — by the tests,
   which ask the tools directly — it starts nothing.

   Two ways in, one body: run as a file it starts itself, and `kbdd mcp` calls
   this. A client registers the command (ADR-0013); the file works too,
   because the tests and anyone with a checkout run it that way. */
export function listen(){
  pump(process.stdin, process.stdout, (message) => answer(message, methods));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) listen();
