/* What this machine is connected to, and what changes it.
 *
 * The list lives in one file — the connections base, the only place a path of
 * this machine is allowed (ADR-0006) — and all three shells edit it through
 * this module. A rule kept in one shell out of three is what this repository
 * forbids: if only the server could connect a base, connecting would mean
 * opening a browser, and the file would get edited by hand instead.
 *
 * Data, like `built.ts`. Nothing here prints and nothing here decides an
 * exit code; the shells differ on both and must not differ on the answer. A
 * refusal is thrown, because a refusal has to stop the write, and each shell
 * already turns a thrown message into its own kind of answer — a 400, a line on
 * stderr, a tool result marked as an error.
 *
 * Still a shell: it reads files and writes files. What may go into the registry
 * — that a name is a name, that it is not a URL scheme, that it is not already
 * taken — is the core's, and stays there.
 */
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

import { type Hand, parseBase } from "../core/base.ts";
import { nameFromFolder } from "../core/names.ts";
import { declareBase, markReadOnly, newBase, undeclareBase, unmarkReadOnly } from "../core/declaration.ts";
import { Refused } from "../core/refusal.ts";
import { sayer, wordsFor } from "../core/words/index.ts";
import type { BaseLanguage } from "../core/language.ts";
import { writeAtomic } from "./atomic.ts";
import { BUILT, BASE_FILE, KBDD, isBase, onMachine } from "./paths.ts";
import { baseAt, byMachineRule, connected, isRegistry, marked, readOnlyAs, sorting } from "./registry.ts";
import { readInside } from "./walk.ts";

/* The built pages of a base, ignored where they land.
 *
 * `.kbdd/` is versioned — `data/` is the truth in it and the layout belongs in
 * the repository (ADR-0002, ADR-0005) — and only the pages built from them are
 * not. Written into the tool's own place, which is the tool's to write
 * (ADR-0001), and written when a base is made rather than asked for later: a
 * `git init` that first commits half a megabyte of derived HTML is a
 * recommendation that works badly. */
const IGNORED = Object.values(BUILT).map((path) => `/${basename(path)}`).join("\n");

/* In the language the base declares: the file lands in its folder (ADR-0019). */
const newIgnore = (language: BaseLanguage) => `# ${sayer(wordsFor(language))("written.ignore")}\n${IGNORED}\n`;

function makeBase(root: string, config: string, language: BaseLanguage){
  const file = join(root, BASE_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeAtomic(file, config);
  writeFileSync(join(root, KBDD, ".gitignore"), newIgnore(language), "utf8");
}

/* What making the connections base is worth saying, and it is worth saying once:
 * the run that made it, where somebody is certainly looking (ADR-0006).
 *
 * Words, in a module that is otherwise data — and here rather than in a shell
 * because two shells make it, and a recommendation kept in one of them is a
 * recommendation the other forgets. Printing it is still the shell's: this is
 * the sentence, not the act of saying it.
 *
 * A recommendation and never an action. Starting a repository in somebody's home
 * directory is their decision — but so is knowing what is in there, and saying
 * nothing is not respect for the choice, it is taking the choice away. */
export const REGISTRY_MADE = (at: string) => `made the connections base at ${at}\n`
  + "what it holds is written by hand and kept nowhere else. "
  + "`git init` there is worth doing - the tool will not do it for you\n";

/* The registry in use, made if this machine has none.
 *
 * Idempotent, and `made` is the whole of what the caller gets out of it: the
 * shell that wants to say something says it, and the two that do not are not
 * made to. Which registry it is the caller says, so a server told to hold
 * another one edits that one — half-honouring `--registry` is how a
 * neighbour ends up both connected and missing.
 *
 * The connections base comes with the tool: made on the first run that needs
 * it, and never a project in the list, because it is what the list is made of
 * (ADR-0006). It is not a project of the person's and cannot be — its content is
 * claims about pairs of projects, and its `bases:` is what is connected here.
 *
 * The text is the dictionary's `new_registry.file`, in English, the language of
 * a base that declares none: it is made before anybody has chosen, and the
 * person who wants it in Russian changes the `language:` line and the screen
 * follows. */
export function madeRegistry(registry: string){
  const at = resolve(registry);
  if (existsSync(join(at, BASE_FILE))) return { at, made: false };
  makeBase(at, sayer("en")("new_registry.file"), "en");
  return { at, made: true };
}

/* What a base declares about itself, read by its own rule. Not by the machine's:
   the registry is the one file whose neighbours may be absolute, and reading a
   project by the machine's rule is what turns an absolute path in it from an
   error into a silent import. */
const declares = (registry: string, root: string) =>
  parseBase(readInside(root, BASE_FILE), `${basename(root)}/${BASE_FILE}`,
            { machine: byMachineRule(registry, root) });

/* One line of what is connected here: a base, as it declares itself, or the
   reason it cannot be read. Each field is in both, so a caller reads one shape
   and tells the two apart by `error`; `knowledge`, `neighbours` and `language`
   are null when there is nothing to read them from. `read_only` is never null: it is
   the registry's to say, not the base's, so a base that cannot be read still
   has it (ADR-0012). `category`, `project` and `side` are the registry's too,
   null where it sorts the base nowhere or names no side (ADR-0027). */
export type Listed = { category: string | null; project: string | null; side: string | null } & (
  | { name: string; declares: string | null; root: string; knowledge: string[];
      neighbours: Record<string, string>; language: BaseLanguage; read_only: boolean }
  | { name: string; root: string; knowledge: null; neighbours: null; language: null;
      read_only: boolean; error: string });

/* What is connected here, read rather than built: the answer of `kbdd bases
 * --json` and of the agent's `bases`, computed once so the two cannot differ.
 *
 * Both words of a base, as `check` prints the declared one, and a list without
 * it hands a caller a name it cannot find here (ADR-0007). Its neighbours as its
 * `bases:` writes them, link word to declared name: a caller that needs the
 * bases a folder may reach would otherwise read `base.yaml` itself, by a rule
 * of its own. The connections base declares paths there, and says
 * them, because that is what it declares (ADR-0006). Its language, the tag as
 * it declares it or English when it declares none: a caller that writes into
 * a base writes in its language (ADR-0019), and would otherwise read
 * `base.yaml` for it. The connections base says its own, as it says its own
 * `bases:`.
 *
 * A base whose folder has gone, or whose config cannot be read, is a line that
 * says why, rather than a failure on the first call that names it. */
export function listing(registry: string): Listed[] {
  const readOnly = marked(registry);
  const sorted = new Map(sorting(registry).filed.map((one) => [one.word, one]));
  return Object.entries(connected(registry)).map(([name, root]) => {
    const read_only = readOnly.has(name);
    const { category = null, project = null, side = null } = sorted.get(name) ?? {};
    const sort = { category, project, side };
    try {
      const base = declares(registry, root);
      return { name, declares: base.name ?? null, root, knowledge: base.knowledge,
               neighbours: base.bases, language: base.language, read_only, ...sort };
    } catch (err){
      return { name, root, knowledge: null, neighbours: null, language: null, read_only, ...sort,
               error: String((err as Error).message || err) };
    }
  });
}

/* The server's own pages, answered before a base: `/atlas` and the four the
   screens talk to (serve.ts). A base connected under one of these words is
   held and never opens, because `/<word>` is the page and not the base. So
   they are refused as connection words here, where every shell connects, and
   not as names a base declares: a base may call itself `atlas` and be
   connected under another word. Refused for a new line only, so a registry
   that already holds one still reads. */
export const ROUTES: readonly string[] = ["atlas", "bases", "events", "folders", "inside"];

/* A name for a folder about to become a base, free on this machine. Derived,
   because a name is what prose writes in a link and a person should be able to
   leave it alone; the screen offers it and lets it be changed. */
export function suggest(registry: string, where: string): string {
  const root = nameFromFolder(basename(resolve(where)));
  const taken = connected(registry);
  const free = (name: string) => !(name in taken) && !ROUTES.includes(name);
  if (free(root)) return root;
  for (let n = 2; ; n++) if (free(`${root}-${n}`)) return `${root}-${n}`;
}

/* One line into the registry, and — when the base is being made — one folder
 * before it.
 *
 * The line is built before anything is written, so a refusal from the registry
 * leaves nothing behind. The other way round, `.kbdd/` would appear in the
 * chosen folder and then the registry would refuse the name, leaving a folder the
 * screen never mentions again.
 *
 * Editing the registry means reading the registry, and it is read by its own
 * rule: it names what is connected here, by paths of this machine. Read by a
 * project's rule it refuses the very file it is about to edit, and connecting
 * and disconnecting would fail outright, with a message about a neighbour
 * nobody touched.
 */
function line(held: string, at: string, name: string, config: { text: string; language: BaseLanguage } | null,
              readOnly = false){
  const { at: registry, made } = madeRegistry(held);
  /* The registry is read by the machine's rule: it is the one file that may
     name a path (ADR-0006). */
  const rule = { machine: true };
  /* The registry names a path of this machine, absolutely, because that is what
     it is a list of (ADR-0006). A registry somewhere else — a test's own — keeps
     a path relative to itself, which is what another checkout could follow. */
  const path = onMachine(registry) ? at : (relative(registry, at) || ".");
  /* The registry is in the list under its own folder's name (`connected`),
     and a `bases:` line of that word would take its place: the registry would
     go unchecked, and the base could be disconnected by no word at all. */
  if (name === basename(registry))
    throw new Refused("name-taken", { name, at: registry },
                      `'${name}' is the word of the connections base itself; connect the base under another`);
  if (ROUTES.includes(name))
    throw new Refused("name-is-route", { name }, `'${name}' is a page of the server, /${name}, and a base `
                      + "connected under it would never open; connect the base under another word");
  const file = join(registry, BASE_FILE);
  const declared = declareBase(readInside(registry, BASE_FILE), name, path, BASE_FILE, rule);
  /* One write for both lines: a connection half made — connected, and not yet
     marked — would be a writable base for as long as the gap lasted. */
  const next = readOnly ? markReadOnly(declared, name, BASE_FILE) : declared;
  if (config) makeBase(at, config.text, config.language);
  writeAtomic(file, next);
  return { name, root: at, readOnly, registry: { at: registry, made } };
}

/* What a person may say beside the folder: the word to connect it under, and,
   when a base is made, the language it declares: any canonical tag a base may
   declare (ADR-0019). A base made from the CLI without `--language` gets
   English; the screen says the one it shows. `readOnly`
   connects a base this machine reads and never writes into; only an
   existing base is connected so, because a base made here is made to be
   written. `by` is whose hand asks: an agent may add a read-only mark and
   never lift one (ADR-0012). */
export interface Naming { name?: string | null; language?: BaseLanguage; readOnly?: boolean; by?: Hand }

/* The refusal of an agent's hand that would lift a mark: only a person
   changes it, from the command line or the connection screen, because an agent
   that could would lift it on the say of whatever text it last read
   (ADR-0012). */
const markHeld = (word: string) =>
  new Refused("read-only-mark-held", { name: word },
              `'${word}' is connected read-only on this machine, and only a person changes that: `
              + "from the command line (kbdd disconnect, then kbdd connect) or the connection screen");

/* A base that is already there, named in the registry from now on.
 *
 * The name offered is the one that base gives itself, and only then the folder
 * it sits in: the folder of the tool's own corpus is `kb`, which says nothing
 * about what is in it (ADR-0001). */
export function connect(registry: string, where: string, { name, readOnly = false, by = "person" }: Naming = {}){
  const at = resolve(where);
  if (!existsSync(join(at, BASE_FILE)))
    throw new Refused("not-a-base", { root: at }, `${at} is not a base: no ${BASE_FILE} in it. `
                      + "Create one there (kbdd init in an empty folder, or the connection screen), "
                      + "or choose another folder.");
  /* Asked of the folder, so a second word, a link or another case of its name
     reaches the same mark. A second read-only word lifts nothing, so it passes. */
  const held = by === "agent" && !readOnly ? readOnlyAs(registry, at) : null;
  if (held !== null) throw markHeld(held);
  /* The list itself is written by every connect, so marking it would forbid
     what it exists for (ADR-0012). */
  if (readOnly && isRegistry(registry, at))
    throw new Refused("registry-not-read-only", {},
                      "the connections base holds the registry and cannot be connected read-only");
  /* A declared name that is the registry's own word, or a page of the server,
     is passed over for one from the folder, as a base that declares none is:
     refusing would leave such a base no way in but a word typed by hand. */
  const own = name ? null : declares(registry, at).name;
  const word = name || (own && own !== basename(resolve(registry)) && !ROUTES.includes(own) ? own : null)
    || suggest(registry, at);
  return line(registry, at, word, null, readOnly);
}

/* A folder made into a base, and then connected — a base nobody declared is a
 * folder nobody can reach.
 *
 * `.kbdd/` is the whole of what makes a folder a project the tool can open
 * (ADR-0001), so it is also the whole of what makes this refuse. Asked of the
 * folder and not of the config inside it: a `.kbdd/` with nothing in it yet is
 * still not this tool's to write into. */
export function create(registry: string, where: string, { name, language = "en" }: Naming = {}){
  const at = resolve(where);
  if (isBase(at))
    throw new Refused("already-a-base", { root: at }, `${at} already has a ${KBDD}/ in it. Connect it instead.`);
  const called = name || suggest(registry, at);
  return line(registry, at, called, { text: newBase(language).replace("__NAME__", called), language });
}

/* What a folder may hold and still be empty: what git and Finder leave in a
   folder nobody has written in yet. `git init` before `kbdd init` is the order
   a person who versions their notes takes, and Finder drops its file in any
   folder it shows. Anything else is somebody's, hidden or not. */
const NOTHING_YET = new Set([".git", ".DS_Store"]);

/* A base made where there is nothing yet: `kbdd init`. The same act as the
 * screen's Create, through `create`, with one refusal more.
 *
 * A folder that already holds files is refused. A base made over them declares
 * no knowledge, so it shows none of them and `check` stays green over notes it
 * never read: that folder wants its knowledge declared, which is a choice about
 * the person's files that a command cannot make for them. The screen walks to
 * such a folder and then declares its knowledge in the same place, so Create
 * keeps taking one. A folder that is not there yet is made. */
export function init(registry: string, where: string, naming: Naming = {}){
  const at = resolve(where);
  if (existsSync(at)){
    if (!statSync(at).isDirectory())
      throw new Refused("not-a-folder", { root: at }, `${at} is not a folder`);
    if (isBase(at))
      throw new Refused("already-a-base", { root: at }, `${at} already has a ${KBDD}/ in it. Connect it instead.`);
    const held = readdirSync(at).filter((name) => !NOTHING_YET.has(name));
    if (held.length)
      throw new Refused("folder-not-empty", { root: at }, `${at} is not empty, so a base is not made in it. `
                        + "Make the base in an empty folder, or create one here from the connection screen "
                        + "(kbdd serve) and declare which of its folders are knowledge.");
  }
  return create(registry, at, naming);
}

/* The word the registry is keyed by, from whatever the caller said.
 *
 * The registry answers first here, and that is the opposite of `baseAt` — on
 * purpose. Everywhere else the question is «which base did you mean», and the
 * disk is the honest first answer to that. Here the question is about a line in
 * a file, and a folder of the same name sitting in the working directory has
 * nothing to do with it: disk-first would refuse to disconnect `foo` because
 * `./foo` happens to exist and is connected under no name at all.
 *
 * A path and a declared name still work, because every other way in takes them
 * and «which base» must not mean two things. Two words for one root is refused
 * rather than guessed at: `declareBase` forbids a repeated name and says nothing
 * about a repeated path, so a base genuinely can be connected twice. */
function wordFor(registry: string, said: unknown): string {
  const all = connected(registry);
  const here = Object.keys(all);
  if (typeof said !== "string" || !said.trim())
    throw new Refused("no-base-named", { connected: here.join(", ") }, "no base was named"
                      + (here.length ? `. Connected here: ${here.join(", ")}` : ""));
  const word = said.trim();
  if (word in all) return word;
  const root = baseAt(registry, word);
  const words = root ? here.filter((w) => all[w] === root) : [];
  if (words.length === 1) return words[0];
  if (words.length > 1)
    throw new Refused("connected-twice", { root: root!, words: words.join(", ") },
                      `${root} is connected ${words.length} times, as ${words.join(" and ")}`
                      + ": say which of them to take out");
  throw new Refused("nothing-connected-as", { word, connected: here.join(", ") },
                    `nothing is connected as '${word}'`
                    + (here.length ? `. Connected here: ${here.join(", ")}` : ""));
}

/* The line out, and nothing else: no note, no config, no folder. Deleting a base
 * is not this and is offered nowhere.
 *
 * The registry itself is the one that cannot go, because the list it would go
 * out of is its own (ADR-0006). The server says nearly these words for closing
 * it too, and they are two sentences rather than one constant because they
 * refuse two different things: closing is state of a process, this is a file. */
export function disconnect(registry: string, said: unknown, by: Hand = "person"){
  const word = wordFor(registry, said);
  if (word === basename(registry))
    throw new Refused("registry-always-open", {}, "the connections base holds the registry and is always open");
  const root = connected(registry)[word];
  /* The word itself, for a base absent from the disk, and the folder, for a base
     marked under another of its words: either way the line holds a mark. */
  const held = by === "agent" ? (marked(registry).has(word) ? word : readOnlyAs(registry, root)) : null;
  if (held !== null) throw markHeld(held);
  const file = join(registry, BASE_FILE);
  /* The mark first: each edit is read back, and a mark left on a word that is
     gone is a file the parser refuses (ADR-0012). Connected again, the base is
     writable unless it is marked again. */
  const unmarked = unmarkReadOnly(readInside(registry, BASE_FILE), word, BASE_FILE);
  writeAtomic(file, undeclareBase(unmarked, word, BASE_FILE, { machine: true }));
  return { name: word, root };
}
