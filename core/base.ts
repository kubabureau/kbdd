/* What a project says about itself: its name, the paths it keeps knowledge in,
 * the types a note may be, and the other bases it may point at.
 *
 * All of it is fact about one project rather than about the tool that opened it,
 * and the tool has to open more than one — including projects arranged by people
 * who never heard of it. That is why knowledge is declared and not excluded, and
 * why the vocabulary is optional (ADR-0001): a list of exclusions is complete
 * until the next folder somebody makes, and a project that kept notes before the
 * tool arrived kept them with types of its own.
 *
 * Strict where the project asked for strictness. A base that declared a
 * vocabulary gets a build that fails on a type outside it: a type replaced in
 * silence is lost, and nothing on the page shows that it was.
 */
import { parse as parseYaml } from "yaml";

import { sortingIn, type Sorting } from "./categories.ts";
import { checkColor } from "./graph.ts";
import { canonicalLanguage } from "./language.ts";
import type { BaseLanguage } from "./language.ts";
import { SCHEMES } from "./links.ts";
import { Refused } from "./refusal.ts";

/* A type a base declares, and the colour its notes are drawn in: a preset '1'-'6'
   of the palette or a hex, as a graph's layer takes; null for the page's own grey.
   The base's to say, not the tool's. */
export interface NoteType { id: string; label: string; color: string | null }
/* Which notes a demand speaks of; null in either half is «any». */
export interface When { type: string | null; status: string[] | null }
/* One thing a note has to carry: exactly one of a section or a label, and the
   type says so — the parser refuses both and neither.

   `id` is the section's machine name, as a type's `id` stands beside its
   `label`: a client finds the section by role whatever language the base
   writes its headings in (ADR-0010). Only a section has one, so a label's
   is null by type, as its `backlink` is false. One id names one heading, and
   one heading has at most one id, so a client that maps one to the other
   gets one answer. Links and anchors still go by the heading. */
export type Demand =
  | { when: When; section: string; label: null; backlink: boolean; id: string | null }
  | { when: When; section: null; label: string; backlink: false; id: null };
/* What a project says about itself in `.kbdd/data/base.yaml` — or, read with
   `machine`, what the registry says about this machine. */
export interface Base {
  name: string | null;
  knowledge: string[];
  types: NoteType[];
  default: string;
  strict: boolean;
  required: Demand[] | null;
  bases: Record<string, string>;
  /* The words of `bases:` this machine connected read-only: every tool reads
     them, and no tool writes into them (ADR-0012). Only the registry says it;
     a project's list is always empty. */
  readOnly: string[];
  /* How this machine sorts its bases for a person to look at (ADR-0027). Only
     the registry says it; a project's holds nothing. */
  sorting: Sorting;
  /* The language the base is written in, and the one its text is written into:
     its page opens in the words for it, and what the tool writes into its files
     follows it. Any language, not only one the tool has words for (ADR-0019). */
  language: BaseLanguage;
}
export interface ReadOptions { machine?: boolean }

function fail(message: string): never { throw new Error(message); }

/* Why a path a note is read or written at leaves its base, or null when it
   stays in it. One rule for every way in — the local server, `save_note`,
   `note` and `links` — because a rule kept by one shell and not another is a
   door left open in the other (ADR-0015). A backslash is refused
   with the absolute paths: it is no separator here, and on another system it
   would be one. */
export function outsideBase(path: string): Refused | null {
  if (path.startsWith("/") || path.includes("\\"))
    return new Refused("path-absolute", { path }, `path is not base-relative: ${path}`);
  if (path.split("/").includes(".."))
    return new Refused("path-climbs", { path }, `path climbs out of the base: ${path}`);
  return null;
}

/* Whose hand asks for a change: a person's, from the command line or a page,
   or an agent's, through the MCP tools. Most rules do not ask; the few that
   do keep what an agent could plant for every later session out of its reach
   and leave it to the person (ADR-0012). */
export type Hand = "person" | "agent";

/* The files an agent reads as its own instructions when it opens a project.
 *
 * Kept here, in one list, because two tools ask it — `declare` and
 * `save_note` — and a second list would fall behind the first. Written into,
 * such a file outlives the session that wrote it: a prompt injected once
 * becomes an instruction every later session obeys (ADR-0012). A name that
 * starts with a dot is refused as a hidden path anyway; it is listed so the
 * list says what it is about. Compared without case, because macOS opens
 * `claude.md` when an agent asks for `CLAUDE.md`. */
export const AGENT_INSTRUCTIONS = [
  "CLAUDE.md", "CLAUDE.local.md",          // Claude Code
  "AGENTS.md", "AGENTS.override.md",       // Codex and the agents that share its file
  "AGENT.md",                              // Amp
  "GEMINI.md",                             // Gemini CLI
  "copilot-instructions.md",               // GitHub Copilot, under .github/
  ".cursorrules", ".windsurfrules", ".clinerules",
];
const INSTRUCTION_NAMES = new Set(AGENT_INSTRUCTIONS.map((name) => name.toLowerCase()));

/* Why an agent may not declare or write a path, or null when it may: a hidden
   path — a part that starts with a dot, where a project keeps its tools'
   settings and an agent its commands — or an agent's instruction file. A
   person still declares either in the config by hand; the rule is about who
   asks, not about the file (ADR-0012). */
export function steersAnAgent(path: string): Refused | null {
  const parts = path.split(/[/\\]/).filter((part) => part && part !== "." && part !== "..");
  const hidden = parts.find((part) => part.startsWith("."));
  if (hidden)
    return new Refused("path-hidden", { path },
                       `${path} is a hidden path ('${hidden}'): an agent does not declare or write one. `
                       + "A person declares it in the base's config and writes it by hand");
  const named = parts.find((part) => INSTRUCTION_NAMES.has(part.toLowerCase()));
  if (named)
    return new Refused("agent-instructions", { path },
                       `${path} is an instruction file of an agent ('${named}'): an agent does not declare `
                       + "or write one, because every later session would obey it. "
                       + "A person declares it in the base's config and writes it by hand");
  return null;
}

/* Why a path is not one of the base's notes, or null when it is: a path under
   nothing the base declared as knowledge is a file of the project, not a note.
   One rule for reading and for writing, because an agent that can read what it
   cannot write reads `.env` and the tool's own config by the same tool it
   reads notes with (ADR-0001). Asked after `outsideBase`: a `..` climbs
   past a declared prefix. */
export function outsideKnowledge(base: Pick<Base, "knowledge">, path: string): Refused | null {
  if (base.knowledge.some((at) => path === at || path.startsWith(`${at}/`))) return null;
  const knowledge = base.knowledge.join(", ");
  return new Refused("outside-knowledge", { path, knowledge },
                     `${path} is not under anything this base declared as knowledge `
                     + `(${knowledge || "nothing is declared"})`);
}

/* Paths a project points the tool at, from the project's own root.
 *
 * An allowlist: knowledge is declared, not excluded (ADR-0001). A denylist in
 * somebody else's project does not work by construction: the list of exclusions
 * is complete right up to the next folder they create, and every new folder
 * becomes knowledge on its own. Declared, an empty list is an empty base — which
 * is exactly what a project the tool has just been shown should be.
 */
export function paths(raw: unknown, key: string, where: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || !raw.every((x) => typeof x === "string" && x.trim()))
    fail(`${where}: '${key}' has to be a list of paths from the project's root`);
  const out: string[] = [];
  for (const item of raw as string[]){
    if (item.trim().startsWith("/"))
      throw new Refused("path-absolute", { path: item }, `${where}: '${key}' names '${item}'; a path from the project's root is what `
           + "another checkout can also follow");
    /* A '.' segment names the folder it stands in, so it is dropped; what is
       left of './' or '.' is nothing, the project's root. */
    const path = item.trim().split("/").filter((seg) => seg && seg !== ".").join("/");
    if (!path)
      throw new Refused("path-is-root", { path: item }, `${where}: '${key}' names '${item}', which is the whole project; `
           + "name the folders and files that hold knowledge");
    if (path.split("/").includes(".."))
      throw new Refused("path-climbs", { path: item }, `${where}: '${key}' names '${item}', which climbs out of the project`);
    if (out.includes(path)) throw new Refused("path-twice", { path }, `${where}: '${key}' names '${path}' twice`);
    out.push(path);
  }
  return out;
}

/* The vocabulary, when the project has one.
 *
 * Optional: a project that kept notes before the tool arrived kept them with
 * types of its own, and demanding a declaration would be the tool asking the
 * project to be rewritten for it. Declared, it is strict.
 */
function vocabulary(raw: unknown, where: string): NoteType[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || !raw.length)
    fail(`${where}: 'types' has to be a non-empty list`);
  const types: NoteType[] = [];
  const seen = new Set<string>();
  for (const item of raw){
    if (!item || typeof item !== "object" || typeof item.id !== "string"
        || typeof item.label !== "string" || !item.label.trim())
      fail(`${where}: every type is a mapping with an 'id' and a non-empty 'label'`);
    if (seen.has(item.id)) fail(`${where}: type '${item.id}' is declared twice`);
    seen.add(item.id);
    types.push({ id: item.id, label: item.label.trim(),
                 color: checkColor(item.color, `${where}: type ${item.id}`) });
  }
  return types;
}

/* What a note is when it says nothing and the project declared no vocabulary.
   Plain on purpose: three guessed types leave two dead chips on the map. */
const PLAIN = "note";

/* Which notes a demand speaks about. Both keys are «and», a missing key is
   «any». `type` is checked against the vocabulary only where there is one —
   exactly as `default` is, and for the same reason: a base that declared no
   types has free words for them and there is nothing to check against. */
function when(raw: any, at: string, types: NoteType[], strict: boolean): When {
  if (raw === undefined || raw === null) return { type: null, status: null };
  if (typeof raw !== "object" || Array.isArray(raw))
    fail(`${at}: 'when' is a mapping with 'type' and/or 'status'`);
  const type = raw.type === undefined ? null : String(raw.type);
  if (type !== null && strict && !types.some((t) => t.id === type))
    fail(`${at}: 'when.type' is ${JSON.stringify(type)}, `
         + "which is not one of the declared types");
  let status: string[] | null = null;
  if (raw.status !== undefined){
    if (!Array.isArray(raw.status) || !raw.status.length
        || !raw.status.every((x: unknown) => typeof x === "string" && x.trim()))
      fail(`${at}: 'when.status' has to be a non-empty list of statuses`);
    status = raw.status.map((x: string) => x.trim());
  }
  return { type, status };
}

/* What a note is obliged to carry: one demand per entry.
 *
 * Optional, like the vocabulary and for the same reason: a base that declares it
 * gets the strictness, a base that says nothing keeps every rule in its own
 * prose (ADR-0010). An empty list is not silence — it is «considered, nothing
 * is required», the same distinction `knowledge: []` already draws.
 *
 * The heading and the label are declared rather than written into the code: a
 * rule that compares a string to a heading needs the heading to be data, or
 * every base has to be written in the tool's language to satisfy it. */
function required(raw: unknown, where: string, types: NoteType[], strict: boolean): Demand[] | null {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw))
    fail(`${where}: 'required' is a list of demands, one per entry`);
  const demands = raw.map((item: any, i: number): Demand => {
    const at = `${where}: required[${i}]`;
    if (!item || typeof item !== "object" || Array.isArray(item))
      fail(`${at} is a mapping with 'when' and one of 'section' or 'label'`);
    const asked = ["section", "label"].filter((k) => item[k] !== undefined);
    if (asked.length !== 1)
      fail(`${at} asks for ${asked.length ? asked.join(" and ") : "neither"}: `
           + "a demand is exactly one of 'section' or 'label'");
    const what = item[asked[0]];
    if (typeof what !== "string" || !what.trim())
      fail(`${at}: '${asked[0]}' is the `
           + `${asked[0] === "section" ? "heading" : "label"} a note has to carry`);
    if (item.backlink !== undefined && typeof item.backlink !== "boolean")
      fail(`${at}: 'backlink' is true or false`);
    if (item.backlink && asked[0] === "label")
      fail(`${at}: 'backlink' asks the notes named there to point back, which only `
           + "a section can do; on a label it means nothing");
    if (item.id !== undefined && (typeof item.id !== "string" || !NAME.test(item.id)))
      fail(`${at}: 'id' is ${JSON.stringify(item.id)}; an id is lowercase letters, `
           + "digits and dashes, such as 'closed-by'");
    if (item.id !== undefined && asked[0] === "label")
      fail(`${at}: 'id' names a section for a client to find; a label is a line, `
           + "not a section, and an id on it means nothing");
    const said = when(item.when, at, types, strict);
    return asked[0] === "section"
      ? { when: said, section: what.trim(), label: null, backlink: item.backlink === true,
          id: item.id ?? null }
      : { when: said, section: null, label: what.trim(), backlink: false, id: null };
  });
  oneNameEach(demands, where);
  return demands;
}

/* One id names one heading, and one heading has one id, so the ids are a map
   both ways and a client asking either way gets one answer. The same id on
   two demands for one heading is how a section is asked under two `when`s;
   the same id on two headings would make the id say «either», and two ids on
   one heading are aliases, which nothing has needed (ADR-0010). A heading
   asked once with an id and once without keeps its id: the id names the
   section, not the demand. */
function oneNameEach(demands: Demand[], where: string){
  const headingOf = new Map<string, string>();
  const idOf = new Map<string, string>();
  for (const { section, id } of demands){
    if (section === null || id === null) continue;
    const heading = headingOf.get(id);
    if (heading !== undefined && heading !== section)
      fail(`${where}: 'required' gives the id '${id}' to two sections, `
           + `'${heading}' and '${section}'; an id names one section`);
    const named = idOf.get(section);
    if (named !== undefined && named !== id)
      fail(`${where}: 'required' gives the section '${section}' two ids, `
           + `'${named}' and '${id}'; a section has one id`);
    headingOf.set(id, section);
    idOf.set(section, id);
  }
}

/* `machine` is the registry reading itself.
 *
 * A project's `bases:` names its neighbours and holds no path at all — «what the
 * prose calls it» on the left, «what the neighbour calls itself» on the right
 * (ADR-0007). The registry is the opposite kind of file: a list of what is
 * connected on this machine, which never leaves it, and the projects it points
 * at are wherever the person keeps them, absolute paths and all.
 * Two files, two rules, and the caller says which it is holding. */
export function parseBase(text: string, where: string, { machine = false }: ReadOptions = {}): Base {
  const raw = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: the top level has to be a mapping`);
  /* Checked in one fixed order, so a base with two faults is always told the
     same one first. */
  const { types, strict, fallback } = typesOf(raw, where);
  const name = nameOf(raw.name, where);
  /* Refused rather than ignored, as a path in `bases:` is. A base that says it
     is read-only says it of every checkout, its author's included; whether this
     machine writes into a base is this machine's to say, in the connections
     base (ADR-0012). */
  if (raw["read-only"] !== undefined && !machine)
    fail(`${where}: 'read-only' is said by the connections base, not by a base about `
         + "itself: connect the base with `kbdd connect <folder> --read-only` instead (kbdd ADR-0012)");
  /* Refused for the same reason: whose a base is, is a fact of the machine it
     is on, and in a published base it would tell a stranger (ADR-0027). */
  if (raw.categories !== undefined && !machine)
    fail(`${where}: 'categories' is said by the connections base, not by a base about itself (kbdd ADR-0027)`);
  const language = languageOf(raw.language, where);

  const neighbours = bases(raw.bases, where, machine);
  return {
    name,
    knowledge: paths(raw.knowledge, "knowledge", where),
    types,
    default: fallback,
    strict,
    required: required(raw.required, where, types, strict),
    bases: neighbours,
    readOnly: machine ? readOnly(raw["read-only"], where, neighbours) : [],
    sorting: machine ? sortingIn(text) : { filed: [], fault: null },
    language,
  };
}

/* The vocabulary, whether it is strict, and the type a note without one takes. */
function typesOf(raw: Record<string, unknown>, where: string){
  const types = vocabulary(raw.types, where);
  const strict = types.length > 0;
  if (strict && !types.some((t) => t.id === raw.default))
    fail(`${where}: 'default' is ${JSON.stringify(raw.default ?? null)}, `
         + "which is not one of the declared types");
  if (!strict && raw.default !== undefined && typeof raw.default !== "string")
    fail(`${where}: 'default' has to be a type id`);
  return { types, strict, fallback: strict ? raw.default as string : ((raw.default as string | undefined) ?? PLAIN) };
}

/* The word offered when this project is connected, not its address: how it
   is addressed on a machine is the registry's answer (ADR-0001). */
function nameOf(raw: unknown, where: string): string | null {
  if (raw === undefined) return null;
  if (!NAME.test(String(raw)))
    fail(`${where}: 'name' is ${JSON.stringify(raw)}; a name is lowercase `
         + "letters, digits and dashes");
  /* A neighbour writes this name in front of a path, as `name:path.md`, so a
     scheme here would make every such link a URL: one list with `bases:`. */
  if (SCHEMES.has(String(raw)))
    fail(`${where}: 'name' is '${raw}', a URL scheme: a link written with it `
         + "would be an address, not a link into this base");
  return String(raw);
}

/* Refused rather than guessed: `EN` or `english` taken as English by
   guessing would leave a base that thinks it declared something else. Any
   language tag is a base language (ADR-0019), so the refusal names the form
   to write rather than a list of languages; a tag not in its canonical form
   is refused with that form named, so the file says what the tool uses. */
function languageOf(raw: unknown, where: string): BaseLanguage {
  if (raw === undefined) return "en";
  const canonical = canonicalLanguage(raw);
  if (canonical === null)
    fail(`${where}: 'language' is ${JSON.stringify(raw)}, which is not a language tag; `
         + "write a BCP 47 tag such as en, ru, de or pt-BR");
  if (canonical !== raw)
    fail(`${where}: 'language' is ${JSON.stringify(raw)}; write it as '${canonical}'`);
  return canonical;
}

export const NAME = /^[a-z][a-z0-9-]*$/;

/* The registry's read-only connections, by the word each is connected under.

   A word that is not connected is refused: it would leave the base it was meant
   for writable, and nothing would say so. A typo is the commonest way to get
   one. */
function readOnly(raw: unknown, where: string, connected: Record<string, string>): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || !raw.every((x) => typeof x === "string" && x.trim()))
    fail(`${where}: 'read-only' has to be a list of the words in 'bases'`);
  const out: string[] = [];
  for (const item of raw as string[]){
    const word = item.trim();
    if (!Object.hasOwn(connected, word))
      fail(`${where}: 'read-only' names '${word}', which is not connected in 'bases'`);
    if (out.includes(word)) fail(`${where}: 'read-only' names '${word}' twice`);
    out.push(word);
  }
  return out;
}

/* Other bases this one may link into.

   For a project: local name -> connection name. Both halves are names, and that
   is the whole of it — the prose writes the left one, the machine answers for
   the right one, and neither is a place on a disk.

   For the registry: name -> absolute path, because that file is about this
   machine and is the only one allowed to be (ADR-0006). */
function bases(raw: unknown, where: string, machine = false): Record<string, string> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: 'bases' has to be a mapping`);
  const out: Record<string, string> = {};
  for (const [name, path] of Object.entries(raw as Record<string, unknown>)){
    if (!NAME.test(name))
      fail(`${where}: base name '${name}' is not a name (lowercase, digits, dashes)`);
    if (SCHEMES.has(name))
      fail(`${where}: base name '${name}' is a URL scheme and would shadow every `
           + "link written with it");
    if (typeof path !== "string" || !path.trim())
      fail(`${where}: base '${name}' says nothing`);
    const said = path.trim().replace(/\/+$/, "");
    if (machine){ out[name] = said; continue; }
    /* Refused rather than tolerated. A path holds only while
       a neighbour sits in the same checkout, and a neighbour can be its own
       repository: `../kbdd` is true on one machine and false on the next. A
       base carrying one would resolve to something quietly wrong rather than to
       nothing. */
    if (said.includes("/") || said.startsWith("."))
      fail(`${where}: base '${name}' is '${said}', which is a path. Name the `
           + "neighbour by the name it declares for itself — where it lies on this "
           + "machine is the registry's answer, and the registry is the only file that may hold a path "
           + "(kbdd ADR-0006)");
    if (!NAME.test(said))
      fail(`${where}: base '${name}' points at '${said}', which is not a base name`);
    out[name] = said;
  }
  return out;
}
