/* The whole base as one payload: what the base page is handed when it opens.
 *
 * The page may be opened from a file, with no network behind it, so everything it will ever
 * need has to be here - every note's prose included. What is *not* here is
 * anything derived: the graph is rebuilt in the browser from the notes and the
 * semantic edges, because a derived thing shipped twice is a thing that can
 * disagree with itself.
 */

import type { Base } from "./base.ts";
import { blockIds } from "./block.ts";
import type { Graph } from "./graph.ts";
import { PAYLOAD_VERSION } from "./payload.ts";
import type { Address, AtlasNote, Edge, Group, Note, NoteTypes, Payload, PayloadGraph, Position } from "./payload.ts";
import { frontMatter, title } from "./text.ts";
import type { BaseLanguage } from "./language.ts";

/* A subtitle after a dash is not part of the name. */
const SUBTITLE = /\s+[\u2014\u2013-]\s+/;

function fail(message: string): never { throw new Error(message); }

/* What a note's front matter says, and its first heading in prose: a `# `
   line in the front matter or in a fence is not the note's title. */
const head = (text: string) => {
  const front = frontMatter(text);
  return { field: (key: string) => front.fields.get(key) ?? "", heading: title(text) };
};

const stemOf = (path: string) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.endsWith(".md") ? name.slice(0, -3) : name;
};

/* The name each note answers to: on the map, in the layout file, in every index
 * the page builds from the payload.
 *
 * The file's stem, because that is what a person calls the note and what every
 * layout ever written is keyed by. Until two notes in different folders share
 * one: `CLAUDE.md` beside `kb/CLAUDE.md`, `README.md` beside `kb/README.md`.
 * Neither pair is a mistake waiting to be renamed away — both names are
 * conventions, and the folders did not pick them.
 *
 * Keyed by the stem alone, a clash is silent. The page indexes notes by this
 * name, so the second of a pair takes the first's place: the map draws fewer
 * notes than the base holds, and `kbdd check` stays green because nothing is
 * out of step with anything (ADR-0007).
 *
 * Only the ambiguous pay. «Every note answers to its path» is the tidier rule
 * and would throw away every hand-placed position in every layout file to
 * settle a collision most bases do not have.
 */
function namesFor(paths: string[]){
  const count = new Map<string, number>();
  for (const path of paths){
    const stem = stemOf(path);
    count.set(stem, (count.get(stem) ?? 0) + 1);
  }
  return paths.map((path) => (count.get(stemOf(path)) === 1 ? stemOf(path) : path));
}

/* The type a note claims, or the default it gets for claiming none.
 *
 * `known: null` is a project that declared no vocabulary: the note's type is
 * whatever it wrote, because the tool brings the project no rules of its own
 * (ADR-0001). A project that did declare one keeps the full
 * strictness — folding an undeclared type into the default silently would drop
 * the fields that only the declared type requires. */
function typeOf(declared: string, types: NoteTypes, where: string): string {
  if (!declared) return types.default;
  if (types.known && !types.known.includes(declared))
    fail(`${where}: type '${declared}' is not declared by this base. `
         + `Declared: ${types.known.join(", ")}`);
  return declared;
}

/* The type a note writes about itself, or null when it writes none — before any
   vocabulary or default is asked. The agent's shell says so when a note it
   writes took the base's default without naming it. */
export function writtenType(text: string): string | null {
  return head(text).field("type") || null;
}

export function readNotes(files: { path: string; text: string }[], types: NoteTypes,
                          linksOf: (path: string, text: string) => string[],
                          filesOf: (path: string, text: string) => string[] = () => []): Note[] {
  const names = namesFor(files.map((f) => f.path));
  return files.map(({ path, text }, i) => {
    const { field, heading } = head(text);
    return {
      path,
      id: names[i],
      /* The heading, or the file's own stem — never the disambiguated name. What
         a note is called does not change because a namesake turned up. */
      title: (heading ?? stemOf(path)).trim(),
      type: typeOf(field("type"), types, path),
      status: field("status"),
      updated: field("updated"),
      body: text,
      /* Resolved once, here, so the page never has to guess what a relative
         path meant from the note it was written in. */
      links: linksOf(path, text),
      files: filesOf(path, text),
    };
  });
}

/* A note read again after the page saved it.
 *
 * Not `readNotes`: that one refuses a type outside the vocabulary, and a note
 * being edited should not drop off the map between two keystrokes — so here an
 * unknown type falls back to the default. The id and the path are kept: they
 * follow from where the file is and who its namesakes are (ADR-0007), and saving
 * changes neither. A page that re-derives both from the text with its own copy
 * of these rules diverges from them: it would rename `kb/README.md` to `README`,
 * and fail on a base with no vocabulary.
 *
 * `file` is where the text lives inside its base: an atlas note's path is a
 * label qualified with the base's name, and links resolve from the file. Its
 * links into the neighbours are kept as the build landed them: the text names
 * them, but landing them takes the neighbours, which the page does not hold —
 * an edit that adds one shows it after a reload. */
export function rereadNote<N extends Note | AtlasNote>(
  note: N, text: string, types: NoteTypes,
  linksOf: (path: string, text: string) => string[], file: string = note.path,
): N {
  const { field, heading } = head(text);
  const declared = field("type");
  const type = !declared ? types.default
    : types.known === null || types.known.includes(declared) ? declared : types.default;
  return { ...note, title: (heading ?? stemOf(file)).trim(), type,
           status: field("status"), updated: field("updated"), body: text,
           links: [...linksOf(file, text), ...("reaching" in note ? note.reaching ?? [] : [])] };
}

/* Positions of the notes that still exist, in a stable order.
 *
 * Strict on purpose. This file is written by code, so a malformed one means a
 * bug or a hand-edit, and both are worth stopping the build for. An absent file
 * is not an error: it only means the map has never been arranged.
 *
 * Positions of notes that no longer exist are dropped here rather than in the
 * file. The page rewrites the file from what it currently shows, so a rename
 * clears itself out on the next drag; until then the entry is kept, in case the
 * note comes back under its old name.
 */
export function readLayout(text: string | null | undefined, where: string,
                           ids: Iterable<string>): Record<string, Position> {
  if (text === null || text === undefined) return {};
  let raw;
  try { raw = JSON.parse(text); }
  catch (err){ fail(`${where}: not valid JSON (${(err as Error).message})`); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)
      || !raw.nodes || typeof raw.nodes !== "object" || Array.isArray(raw.nodes))
    fail(`${where}: expected a mapping holding a 'nodes' mapping`);
  for (const [id, pair] of Object.entries(raw.nodes))
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isInteger))
      fail(`${where}: position of '${id}' is not a pair of whole numbers`);
  const known = new Set(ids);
  const out: Record<string, Position> = {};
  for (const id of Object.keys(raw.nodes).sort())
    if (known.has(id)) out[id] = raw.nodes[id];
  return out;
}

/* Human title for the page: a README's heading, not the folder name. The folder
   can be renamed or moved; the title should not follow it.
 *
 * Looked for at the root of the project and then at the root of each declared
 * path, in the order they were declared. A project that keeps its notes in `kb/`
 * has its README there, and falling back to the folder is wrong without
 * looking wrong: a corpus can sit in a folder called the same thing its README
 * says, right up until one of the two is renamed. */
export function displayTitle(notes: Pick<Note, "path" | "title">[], fallback: string,
                             knowledge: string[] = []): string {
  for (const path of ["README.md", ...knowledge.map((at) => `${at}/README.md`)]){
    const readme = notes.find((n) => n.path === path);
    if (readme) return readme.title.split(SUBTITLE)[0].trim();
  }
  return fallback;
}

/* Full structure of every generated diagram, keyed by its block id. The page
   draws these itself with the same renderer it uses for the map, so no Mermaid
   library is needed and an inline diagram looks like the rest of the application
   instead of like a pasted picture. */
function graphPayload(graphs: Graph[]): Record<string, PayloadGraph> {
  return Object.fromEntries(graphs.map((graph) => [graph.id, {
    title: graph.title,
    layers: graph.layers.map((l) => ({ id: l.id, label: l.label, color: l.color })),
    nodes: graph.nodes.map((n) => ({ id: n.id, label: n.label, summary: n.summary,
                                     layer: n.layer, color: n.color, note: n.note })),
    edges: graph.edges.map((e) => ({ s: e.source, t: e.target, label: e.label })),
  }]));
}

/* Edges from the YAML models, mapped onto the notes they point at. */
function semanticEdges(graphs: Graph[], notes: Note[]): Edge[] {
  const byPath = Object.fromEntries(notes.map((n) => [n.path, n.id]));
  const edges: Edge[] = [];
  const seen = new Set<string>();
  for (const graph of graphs){
    const noteOf = Object.fromEntries(graph.nodes
      .flatMap((n) => (n.note ? [[n.id, byPath[n.note]] as const] : [])));
    for (const edge of graph.edges){
      const source = noteOf[edge.source];
      const target = noteOf[edge.target];
      if (!source || !target || source === target) continue;
      const key = [source, target].sort().join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ s: source, t: target });
    }
  }
  return edges;
}

/* A snapshot of a selection: the page a person sends to somebody without the
 * tool (ADR-0018).
 *
 * What leaves the machine is what was selected, and nothing the links drag
 * along: a note the selection points at and the person did not select stays
 * behind, and so does every trace of it — its links, its semantic edges, the
 * drawing it carries. One link to an internal estimate must not carry the
 * estimate out.
 *
 * The positions are the ones the sender had on screen, sent with the selection,
 * rather than the committed layout: the algorithm placed half of them and would
 * place them differently among fewer nodes. A pair that is not two numbers is
 * dropped and the node is placed by the page.
 *
 * Neighbours answer nowhere, as in any built file, and the page is told it is a
 * snapshot, which is how it knows a dead link means «not exported». It gets no
 * list of what stayed behind — that list is what the person chose not to send.
 * A path a selected note writes in its own text goes with that text: it is part
 * of what was selected, not a list of the rest.
 *
 * It speaks the language the sender was reading in, not the base's: the
 * recipient keeps no choice for it, so the snapshot opens in what it carries,
 * and that is what the sender saw. */

export function snapshotOf(payload: Payload, ids: Iterable<string>,
                           positions: Record<string, unknown>, language: BaseLanguage): Payload {
  const wanted = new Set(ids);
  const notes = payload.notes.filter((n) => wanted.has(n.id));
  const kept = new Set(notes.map((n) => n.id));
  const reachable = new Set(notes.flatMap((n) => [n.id, n.path]));
  const drawn = new Set(notes.flatMap((n) => blockIds(n.body)));
  const present = new Set(notes.map((n) => n.type));
  const updated = notes.map((n) => n.updated).filter(Boolean);
  const placed: Record<string, Position> = {};
  for (const id of [...kept].sort()){
    const at = positions[id];
    if (Array.isArray(at) && at.length === 2 && at.every(Number.isFinite))
      placed[id] = [Math.round(at[0]), Math.round(at[1])];
  }
  /* Sent alone: the files of the project stay behind, so the snapshot is told
     no place they answer at, whatever the page it is cut from was told. */
  const sent = { ...payload };
  delete sent.filesAt;
  return {
    ...sent,
    language,
    generated: updated.length ? updated.reduce((a, b) => (a > b ? a : b)) : "—",
    groups: Object.fromEntries(Object.entries(payload.groups).filter(([type]) => present.has(type))),
    bases: Object.fromEntries(Object.keys(payload.bases).map((name) => [name, null])),
    semantic: payload.semantic.filter((e) => kept.has(e.s) && kept.has(e.t)),
    graphs: Object.fromEntries(Object.entries(payload.graphs).filter(([id]) => drawn.has(id))),
    layout: { path: payload.layout.path, nodes: placed },
    notes: notes.map((n) => ({ ...n, links: n.links.filter((l) => reachable.has(l)) })),
    snapshot: true,
  };
}

export interface PayloadInput {
  id: string;
  notes: Note[];
  graphs: Graph[];
  base: Pick<Base, "knowledge" | "strict" | "types" | "default" | "bases" | "language">;
  layout: { path: string; text: string | null };
  addresses?: Record<string, Address>;
}

export function buildPayload({ id, notes, graphs, base, layout, addresses = {} }: PayloadInput): Payload {
  const updated = notes.map((n) => n.updated).filter(Boolean);
  const present = new Set(notes.map((n) => n.type));
  return {
    version: PAYLOAD_VERSION,
    id,
    language: base.language,
    title: displayTitle(notes, id, base.knowledge),
    generated: updated.length ? updated.reduce((a, b) => (a > b ? a : b)) : "\u2014",
    /* Only the types that occur, in the order the base declares them: each one
       draws a chip, and a chip for nothing is a dead control. A project that
       declared no vocabulary gets a chip per type its notes wrote, labelled with
       the type itself — the tool has no better word for it and will not invent
       one (ADR-0001). */
    groups: base.strict
      ? Object.fromEntries(base.types.filter((t) => present.has(t.id))
          .map((t): [string, Group] => [t.id, { label: t.label, color: t.color }]))
      : Object.fromEntries([...present].sort()
          .map((id): [string, Group] => [id, { label: id, color: null }])),
    /* And the whole vocabulary, which is a different question: `groups` says
       what to draw, this says what is legal — and `null` says anything is. */
    types: { known: base.strict ? base.types.map((t) => t.id) : null,
             default: base.default },
    /* Every name this base may write in a link, and where that name answers —
       an address for a neighbour that is up, `null` for one that is not
       (ADR-0007), `false` for one this machine does not have (ADR-0008). The
       names alone are what tells `neighbour:` from a URL scheme, so a name
       without an address still belongs here; `null` is the ordinary state and
       not a fault, and a built file, which has no server behind it to go to,
       knows no address at all — only `null` and `false`. Where a base sits on disk stays the
       shell's business: it hands in the addresses, having resolved them by
       root. */
    bases: Object.fromEntries(Object.keys(base.bases ?? {}).sort()
      .map((name) => [name, addresses[name] ?? null])),
    semantic: semanticEdges(graphs, notes),
    graphs: graphPayload(graphs),
    /* Both halves of the layout, so the page never has to hold a copy of the
       path: one literal for one concept, on the side that owns it. */
    layout: { path: layout.path,
              nodes: readLayout(layout.text, layout.path, notes.map((n) => n.id)) },
    notes,
  };
}
