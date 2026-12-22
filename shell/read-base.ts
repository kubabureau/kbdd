/* The base as it sits on disk, read into what the core wants, and its links
 * asked of the disk.
 *
 * This is the shell, not the core: everything here touches the filesystem. The
 * walk reads exactly what the base declares as its knowledge (ADR-0001), the
 * same list the build reads. One rule lives here because it needs the disk:
 * whether a link that leads nowhere is broken or unchecked (`dangling`,
 * ADR-0008, ADR-0007), and where a link's target is looked for (`linkLookup`),
 * which `kbdd check` and the agent's `links` share.
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { type Base, parseBase } from "../core/base.ts";
import { composePayload } from "../core/compose.ts";
import { parseDomain, project } from "../core/entities.ts";
import { type Graph, parseGraph } from "../core/graph.ts";
import { type Measure, parseMeasure } from "../core/measures.ts";
import { type LinkTarget, noteLinks, noteTargets, placeTargets, undeclaredTargets } from "../core/links.ts";
import { places, sectionOf } from "../core/markdown.ts";
import { Refused } from "../core/refusal.ts";
import { type Unmet, unmet } from "../core/required.ts";
import type { Address, AtlasPayload, Note, Payload } from "../core/payload.ts";
import { buildPayload, readNotes, snapshotOf, writtenType } from "../core/spa.ts";
import { type Lang, sayer, wordsFor } from "../core/words/index.ts";
import { ATLAS_MAP_LAYOUT, BASE_FILE, DATA, MAP_LAYOUT, MAP_LAYOUT_FILES, onMachine } from "./paths.ts";
import { type Unreadable, byMachineRule, declared, declaring, isRegistry } from "./registry.ts";
import { leadsOutside, readInside, readText, spelled } from "./walk.ts";

/* Re-exported so a caller asking «what may a page write» asks the module it
   already talks to, rather than learning a second name for the same list. */
export { MAP_LAYOUT_FILES };
/* Re-exported so `kbdd check` asks one module about a base rather than two:
   the unmet required parts and the dangling links are read together and
   reported together. The rule itself is `core/required.ts`'s. */
export { unmet };


const read = (root: string, rel: string) => readFileSync(join(root, rel), "utf8");

/* Every note of a project: the declared paths, walked.
 *
 * A path is a folder, walked whole, or a single file. Nothing outside the list is
 * looked at — that is the difference between an allowlist and a denylist,
 * and the whole of why the tool can be pointed at somebody else's
 * project (ADR-0001).
 *
 * A declared path that is not there is an error rather than an empty result. The
 * list is written by hand, and a typo in it would otherwise read as «this project
 * has no knowledge in it», which is a sentence the tool can say
 * truthfully and must not say by accident. A declared single file that is not a
 * note is the same error for the same reason: the list said «read this», and
 * nothing would be read. Both are refused as the paths the core refuses are.
 *
 * A symbolic link that leads out of the base is not followed, whether it is the
 * declared path itself, lies above it, or is met inside a declared folder. What
 * lies behind it is somebody else's, and a note read from there would reach the
 * page, the snapshot and an agent. It is not an error either: the base declared
 * nothing wrong, and turning it red would make a person remove a link the tool
 * can simply leave alone. So it is skipped and named in `outside`, for `kbdd check`
 * to say. A link to a note that stays inside the base is read as any note is; a
 * link to a folder inside the base is not walked, because a walk through links
 * would have to guard against cycles, and the notes behind it are read where
 * the folder itself lies, when that is declared.
 */
export interface Knowledge { files: string[]; outside: string[] }

export function knowledgeFiles(root: string, knowledge: string[]): Knowledge {
  const out: string[] = [];
  const outside: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })){
      if (entry.name.startsWith(".")) continue;
      const path = `${rel}/${entry.name}`;
      if (entry.isSymbolicLink() && leadsOutside(root, path)){ outside.push(path); continue; }
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".md")) out.push(path);
    }
  };
  for (const path of knowledge){
    if (leadsOutside(root, path)){ outside.push(path); continue; }
    const full = join(root, path);
    if (!existsSync(full))
      throw new Refused("no-such-path", { path }, `declared knowledge '${path}' is not in ${root}`);
    if (statSync(full).isDirectory()) walk(path);
    else if (path.endsWith(".md")) out.push(path);
    else throw new Refused("knowledge-not-a-note", { path },
                           `declared knowledge '${path}' is not a note: a single file is declared only if it ends in .md`);
  }
  return { files: [...new Set(out)].sort(), outside: [...new Set(outside)].sort() };
}

/* The base's own data files — graphs, entities, schema, measures, the layout —
 * read by the rule its notes are read by.
 *
 * They reach the page and the snapshot as the notes do, so a data folder or a
 * data file that is a symbolic link out of the base would bring somebody else's
 * YAML along. It is skipped and named in `outside`, as a note behind such a link
 * is: one rule, one report. A link that stays inside the base is read as any
 * file is. The declaration is not read here: without it there is no base to
 * skip it from (`readInside`).
 */
function dataOf(root: string){
  const outside: string[] = [];
  const kept = (rel: string) => {
    if (!leadsOutside(root, rel)) return true;
    outside.push(rel);
    return false;
  };
  /* Asked before whether it exists: a link to nothing leads out, and is named. */
  const yamlIn = (rel: string): string[] => {
    if (!kept(rel) || !existsSync(join(root, rel))) return [];
    const names: string[] = [];
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })){
      if (!entry.name.endsWith(".yaml")) continue;
      if (entry.isSymbolicLink() && !kept(`${rel}/${entry.name}`)) continue;
      names.push(entry.name);
    }
    return names.sort();
  };
  const maybe = (rel: string) => (kept(rel) && existsSync(join(root, rel)) ? read(root, rel) : null);
  return { kept, yamlIn, maybe, outside };
}
type Data = ReturnType<typeof dataOf>;

/* What was read, with the file it was read from: a build error names the file. */
export type Sourced<T> = T & { source: string };

/* Every drawable graph: the hand-written ones, plus one per view over each
   entity domain. Views are projected down to the same shape, which is why typed
   entities are one module and no renderer knows of them. */
function graphsOf(root: string, data: Data, notes: ReadonlySet<string>): Sourced<Graph>[] {
  const graphs: Sourced<Graph>[] = [];
  for (const name of data.yamlIn(`${DATA}/graphs`))
    graphs.push({ ...parseGraph(read(root, `${DATA}/graphs/${name}`), name),
                  source: `${DATA}/graphs/${name}` });

  const schemas = Object.fromEntries(data.yamlIn(`${DATA}/schema`).map((name) =>
    [name.replace(/\.yaml$/, ""), { text: read(root, `${DATA}/schema/${name}`), where: name }]));
  for (const name of data.yamlIn(`${DATA}/entities`)){
    const domain = parseDomain({ text: read(root, `${DATA}/entities/${name}`), where: name }, schemas, notes);
    for (const view of domain.views)
      graphs.push({ ...project(domain, view), source: `${DATA}/entities/${name}` });
  }
  return graphs;
}

/* Where a note's links lead, sorted for the page: `links` to notes, `files`
   to files of the project on disk that are not notes; a target that is
   neither goes in neither. One rule for the build and for a note
   admitted to be written, so a saved note tells the page what the next build
   would. */
export function linksSorted(root: string, bases: Base["bases"], isNote: ReadonlySet<string>){
  /* A note's links are parsed once and sorted twice: the parse is the cost.
     Kept by path, with the text it was parsed from. */
  const parsed = new Map<string, { text: string; links: string[] }>();
  const linksIn = (path: string, text: string) => {
    const kept = parsed.get(path);
    if (kept && kept.text === text) return kept.links;
    const links = noteLinks(path, text, bases);
    parsed.set(path, { text, links });
    return links;
  };
  const there = spelled();
  return {
    linksOf: (path: string, text: string) => linksIn(path, text).filter((l) => isNote.has(l)),
    filesOf: (path: string, text: string) => linksIn(path, text)
      .filter((l) => !isNote.has(l) && there(root, l)),
  };
}

export interface BaseRead {
  base: Base;
  notes: Note[];
  graphs: Sourced<Graph>[];
  measures: Sourced<Measure>[];
  payload: Payload;
  /* The links out of the base the walk met and did not follow, notes and data
     files alike. */
  outside: string[];
  /* What is wrong with a note before any demand is asked of it, each as a
     demand it does not meet: a type outside the declared vocabulary, a file
     that is not UTF-8. `kbdd check` reports them; `apply` refuses a baseRead
     that has any. */
  faults: Unmet[];
}

/* `strays`: a type outside a declared vocabulary is carried as a fault rather
   than thrown. `kbdd check` asks so: such a type is a defect of the base, what
   1 means, and thrown it would be 2, "could not read", name only the first note
   and hide every other fault. Everything else that reads the notes is refused,
   with every such note named. A note that is not UTF-8 is carried
   either way: it is read lossy, and only a write is refused over it. */
export interface ReadBaseOptions { strays?: boolean }

/* The base as it is on disk: what the reader opens with, and the graphs the
   notes carry blocks of. Read together because they are read from the same
   files, and separately from what anyone does with them. */
export function readBase(registry: string, root: string, addresses: Record<string, Address> = {},
                          { strays: keep = false }: ReadBaseOptions = {}): BaseRead {
  /* A base in the machine's own place reads its neighbours by the machine's rule:
     absolute paths, because that is what a list of what is connected here looks
     like (ADR-0006). Everywhere else they are refused. */
  const base = parseBase(readInside(root, BASE_FILE), BASE_FILE, { machine: byMachineRule(registry, root) });
  const knowledge = knowledgeFiles(root, base.knowledge);
  const faults: Unmet[] = [];
  const files = knowledge.files.map((path) => {
    const { text, utf8 } = readText(join(root, path));
    if (!utf8) faults.push({ note: path, hand: path,
                             why: "is not UTF-8: it is read with replacement characters, and nothing writes over it" });
    return { path, text };
  });
  /* A link resolves to a note, to a file of the project outside the knowledge,
     or to nothing. Only this side sees the disk, so it sorts them for the page. */
  const isNote = new Set(files.map((f) => f.path));
  const sorted = linksSorted(root, base.bases, isNote);
  /* `known: null` is a project that declared no vocabulary: its notes keep the
     types they wrote, because the tool brings no rules of its own (ADR-0001). */
  const known = base.strict ? base.types.map((t) => t.id) : null;
  const strays: Unmet[] = [];
  for (const { path, text } of files){
    const type = writtenType(text);
    if (known && type !== null && !known.includes(type))
      strays.push({ note: path, hand: path,
                    why: `type '${type}' is not declared by this base. Declared: ${known.join(", ")}` });
  }
  if (strays.length && !keep) throw new Error(strays.map((u) => `${u.note}: ${u.why}`).join("\n"));
  faults.push(...strays);
  /* Kept, the notes are read with the types they wrote; nothing built from them
     is written, because `apply` refuses a baseRead with faults. */
  const notes = readNotes(files, { known: strays.length ? null : known, default: base.default },
                          sorted.linksOf, sorted.filesOf);
  const data = dataOf(root);
  const graphs = graphsOf(root, data, isNote);
  const measures = data.yamlIn(`${DATA}/measures`).map((name) =>
    ({ ...parseMeasure(read(root, `${DATA}/measures/${name}`), name),
       source: `${DATA}/measures/${name}` }));
  /* Read before `outside` is taken below, so that it names the layout too. */
  const layout = data.maybe(MAP_LAYOUT);
  /* Only the atlas reads its own layout, and `kbdd check` does not draw an atlas;
     asked here so that a link out in its place is named all the same. */
  data.kept(ATLAS_MAP_LAYOUT);
  return {
    base,
    notes,
    graphs,
    measures,
    outside: [...knowledge.outside, ...data.outside].sort(),
    faults: faults.sort((a, b) => (a.note < b.note ? -1 : 1)),
    payload: buildPayload({
      /* What the base calls itself, and the folder only when it calls itself
         nothing. The page keeps a person's choices and its unsaved arrangement
         under this, and titles a base without a README by it; the folder is
         where a base happens to sit, a third word that is neither its identity
         nor this machine's word for it (ADR-0007). */
      id: base.name ?? basename(root),
      notes,
      graphs,
      base,
      layout: { path: MAP_LAYOUT, text: layout },
      /* Three states, not two. A name with an address answers somewhere; `null`
         is a neighbour that is here and not raised, which is the ordinary state
         of a built file; `false` is a neighbour this machine does not have at
         all (ADR-0008). Told apart here because this is where the root and the
         declaration meet — the server resolves addresses and never asks the
         disk whether there is anything to address. */
      addresses: reachable(registry, root, base.bases, addresses),
    }),
  };
}

/* A selection of the base as a snapshot for somebody without the tool. What
   goes into it is the core's rule (`snapshotOf`); here is only the reading.
   Read with no addresses: a snapshot is a built file and answers nowhere.
   With no language asked, it speaks the one the base declares. */
export function readSnapshot(registry: string, root: string, ids: Iterable<string>, positions: Record<string, unknown> = {},
                             language?: Lang){
  const { payload } = readBase(registry, root);
  return snapshotOf(payload, ids, positions, language ?? payload.language);
}

/* Where a declared neighbour is, and the two kinds of file answer differently.
 *
 * A project says the neighbour's own name — what that base calls itself — and
 * the registry answers by reading what the connected bases declare. Not the word
 * it is plugged in under here: a project is versioned and must assert nothing
 * about a machine, and a connection name is such an assertion (ADR-0007). Named
 * by the connection word, every link through a connection would go unchecked
 * when it is renamed, without a line saying so.
 *
 * The registry itself says an absolute path, because it is the one file about
 * this machine (ADR-0006) — and it is also the only base that reads its
 * neighbours for a measurement, so this is not a hypothetical branch.
 *
 * `null` when nothing answers, and equally when two bases claim one name. Which
 * of the two it was is `declaring`'s to say, and `kbdd check`'s to print. */
export const neighbourAt = (registry: string, root: string, said: string): string | null =>
  onMachine(root) || isRegistry(registry, root) ? resolve(root, said) : declared(registry, said);

function reachable(registry: string, root: string, declared: Record<string, string> = {},
                   addresses: Record<string, Address> = {}): Record<string, Address> {
  return Object.fromEntries(Object.keys(declared).map((name) =>
    [name, neighbourAt(registry, root, declared[name]) ? (addresses[name] ?? null) : false]));
}

/* The atlas of a base: the base itself, whole, beside the bases it declares.
 *
 * The base is named by what it calls itself — the name its neighbours write in a
 * link, which is not the folder it sits in. The name qualifies every node id of
 * this base, and a versioned `atlas.json` keys positions by those ids.
 *
 * `address` is where the page sends a write of this base's notes: the word the
 * server holds the base under. A field apart from the name: the base's own name
 * would send its writes to an address the server does not have, and the
 * server's word would be wrong as the name. Two fields, and each is right for
 * its one job (ADR-0018). Never `null`: the atlas is served only, so there is
 * always an address.
 *
 * `pageOf` says where a collapsed neighbour's own map is: a path on the
 * server.
 *
 * `only` narrows the neighbours to those a caller can actually reach. The server
 * passes the bases that are up, because closing one has to be visible: an atlas
 * that went on drawing a closed base would make closing mean nothing. Left out,
 * every declared base is drawn.
 *
 * `addresses` says where each name written in a link answers, for every base
 * drawn here — the own base and its neighbours both, because a neighbour's
 * boundary note is shown here and writes names of its own (ADR-0007). Resolving
 * a name is a question about the disk and about what is up, so the answer is
 * handed in rather than worked out here.
 */
export function readAtlas(registry: string, root: string, address: string,
                          pageOf: (name: string) => string,
                          only: ReadonlySet<string> | null = null,
                          addresses: Record<string, Address> = {}): AtlasPayload {
  const baseRead = readBase(registry, root);
  const declared = Object.entries(baseRead.base.bases);
  if (!declared.length)
    throw new Refused("no-neighbours", { root }, `${root} declares no bases in ${BASE_FILE}; `
                      + "an atlas is a base beside its neighbours.");
  /* A neighbour that is not connected here is left out rather than thrown over:
     an atlas on a machine that has half the projects is a smaller atlas, not an
     error (ADR-0008). */
  const bases = declared.filter(([near]) => !only || only.has(near))
    .map(([near, said]) => [near, neighbourAt(registry, root, said)] as const)
    .filter((pair): pair is readonly [string, string] => pair[1] !== null)
    .map(([near, at]) => {
      const beside = readBase(registry, at);
      return { name: near, payload: beside.payload, declared: beside.base.bases,
               page: pageOf(near) };
    });
  return composePayload({
    /* A page of its own, so an id of its own. The served atlas and the served
       map of its base share one origin, and a person's kept choices and the
       unsaved arrangement are keyed by the id: with the base's id, dragging a
       node on one would write over the other's arrangement. `:`
       cannot occur in a declared name, so no named base's page is called
       this. */
    id: `atlas:${baseRead.payload.id}`,
    /* Titled as the screen it is, in the language its base declares: titled
       after the base it is drawn around, the atlas would read «connections»,
       the registry's own name, to a person who asked for the atlas. */
    title: sayer(wordsFor(baseRead.base.language))("bar.atlas"),
    own: { name: baseRead.payload.id, address, payload: baseRead.payload, declared: baseRead.base.bases },
    bases,
    layout: { path: ATLAS_MAP_LAYOUT, text: dataOf(root).maybe(ATLAS_MAP_LAYOUT) },
    addresses,
  });
}


/* Links are relative, so moving a note breaks everything that pointed at it.
   Existence on disk is the test, not membership in the note set: a link into
   tools/ is a legitimate reference to a file the base page never shows.

   A link into another base is checked the same way and against the same disk,
   and that is the whole value of naming the base rather than writing prose:
   renaming a note in one corpus still fails the build of the other.

   But only while the neighbour is here to be asked. Two answers are one only
   while every base a note can reach is cloned along with it; once a
   neighbour is its own repository, the same red means «you wrote a bad link» to
   one person and «you do not have that project» to the next. So there are two
   lists: `broken` is what was looked for and not found, `unchecked` is what
   nothing here could look for (ADR-0008). Only the first is a defect. */
export type Why = { kind: "many" } | { kind: "unreadable"; unreadable: Unreadable[] } | { kind: "none" };
export interface Unchecked { note: string; target: string; base: string; wanted: string; why: Why }

/* Where a link's target is looked for — this base, or the neighbour it names,
   or null when that neighbour is not on this machine — and whether the target
   is there, spelled as the disk spells it. One answer for `kbdd check` and the
   agent's `links`: with two, a link in the wrong case is broken to one and
   there to the other. */
export function linkLookup(registry: string, root: string, bases: Record<string, string> = {}){
  /* Asked once per neighbour rather than once per link. Sixty links into one
     base would otherwise stat the same folder sixty times, and the answer
     cannot change inside a single run. */
  const neighbours = new Map<string, string | null>();
  const neighbourRoot = (name: string) => {
    if (!neighbours.has(name)) neighbours.set(name, neighbourAt(registry, root, bases[name]));
    return neighbours.get(name) ?? null;
  };
  const there = spelled();
  return (link: LinkTarget) => {
    const lookupRoot = link.base === null ? root : neighbourRoot(link.base);
    return { lookupRoot, exists: lookupRoot !== null && link.resolved !== null && there(lookupRoot, link.resolved) };
  };
}

/* The text of a note of this base by its path from the root, and null for a
   path that is no note of it: a section is looked for only in what the base
   declares as knowledge, because nothing else is read (ADR-0001). */
export type NoteText = (path: string) => string | null;

/* The notes at hand, by path. Under the NFC form of the path, as the disk's
   names are compared (`spelled`): a name typed on one system and saved on
   another is the same name. */
const among = (notes: Pick<Note, "path" | "body">[]): NoteText => {
  const by = new Map(notes.map((n) => [n.path.normalize("NFC"), n.body]));
  return (path) => by.get(path.normalize("NFC")) ?? null;
};

/* A link that names a section is asked one thing more: whether the note it
   leads to has a heading the reader finds by that name (`places`,
   core/markdown.ts). A heading renamed is a note moved in small: every link to
   it still opens the note and lands at its top, and nothing says so. Such a
   link is in `broken`, so every shell counts it red without knowing the kind,
   and in `noSection` too, for a shell to say that the note is there and the
   heading is not. Headings are the only names a section has: a required
   section's `id` is no anchor (ADR-0010).

   `textOf` gives the text of the note a section is looked for in. The whole
   base at a check; at a save, where `notes` is the one note being written,
   the caller reads the others from disk. */
export function dangling(registry: string, root: string, notes: Pick<Note, "path" | "body">[],
                         bases: Record<string, string> = {}, textOf: NoteText = among(notes)){
  const broken: [string, string][] = [];
  const noSection: [string, string][] = [];
  const unchecked: Unchecked[] = [];
  const lookup = linkLookup(registry, root, bases);
  /* Walked once per note that a link names a section of, not once per link. */
  const placesSeen = new Map<string, Set<string> | null>();
  const placesOf = (path: string) => {
    if (!placesSeen.has(path)){
      const text = textOf(path);
      placesSeen.set(path, text === null ? null : places(text));
    }
    return placesSeen.get(path) ?? null;
  };
  /* Why it did not resolve, asked in the same place and cached the same way.
     Three sentences, not two. «Nobody answers to that name» and «two bases do»
     are the pair ADR-0008 names; the third is «I could not ask everybody»
     (ADR-0009), which reads as the first only if every base answered. A
     machine holding one unreadable base cannot say the neighbour is absent —
     the base that would have declared it is exactly the one that did not
     answer — and answering «absent» there would hide a broken base behind a
     green exit code. */
  const whySeen = new Map<string, Why>();
  const why = (name: string): Why => {
    if (!whySeen.has(name)){
      const { found, unreadable } = declaring(registry, bases[name]);
      whySeen.set(name, found.length > 1 ? { kind: "many" }
                        : unreadable.length ? { kind: "unreadable", unreadable }
                        : { kind: "none" });
    }
    return whySeen.get(name)!;
  };

  for (const note of notes){
    /* Caught here rather than in the parser, because the parser answers what a
       link is and this answers whether the base agrees. A note in the tool's
       corpus writing `tool:` names a base that corpus never declared, and the
       result reads as an external link nobody can follow. */
    for (const target of undeclaredTargets(note.body, bases)) broken.push([note.path, target]);
    for (const link of noteTargets(note.path, note.body, bases)){
      /* Declared and not on this machine. Not the same as a declared path that
         has gone from inside the repository — that one is still somebody's
         mistake, and `knowledge` says so in its own words. */
      const { lookupRoot, exists } = lookup(link);
      if (link.base !== null && !lookupRoot){
        unchecked.push({ note: note.path, target: link.target, base: link.base,
                         wanted: bases[link.base], why: why(link.base) });
        continue;
      }
      /* Only a neighbour can be missing, and that is the branch above. */
      if (!exists) broken.push([note.path, link.target]);
    }
    for (const link of placeTargets(note.path, note.body)){
      /* A fragment that names nothing by the heading rule (`#`, or marks
         alone) opens the note, as the reader takes it. A path that is no note
         here is the existence test's to report, above, or a file that is not
         read. */
      const section = sectionOf(link.fragment);
      const there = section && link.resolved !== null ? placesOf(link.resolved) : null;
      if (there && !there.has(section)){
        broken.push([note.path, link.target]);
        noSection.push([note.path, link.target]);
      }
    }
  }
  const by = <T>(k: (x: T) => string) => (a: T, b: T) => (k(a) < k(b) ? -1 : 1);
  return { broken: broken.sort(by(String)), noSection: noSection.sort(by(String)),
           unchecked: unchecked.sort(by((u) => `${u.note}\n${u.target}`)) };
}

