/* The surroundings of a note: who links to it, and where it links.
 *
 * Pure, as the map's projection is: the page draws it, node checks it. Links
 * resolve by the index the map uses (core/plane.ts), or the two planes would
 * disagree about who is joined to whom. One step out and no further: two steps
 * is a graph, and the graph is the map's. */
import type { AtlasNote, AtlasPayload, Edge, Group as PayloadGroup, Note, Payload } from "../payload.ts";
import { indexOf, isCollapsed, matches } from "../plane.ts";
import type { Filter } from "../plane.ts";
import type { BaseLanguage } from "../language.ts";

export type SurroundingsNote = Note | AtlasNote;

/* One neighbour. `semantic`: an edge of the models joins them, alone or beside
   a link in the prose, and the card says so. */
export interface Card { note: SurroundingsNote; semantic: boolean }
/* `color` is what the base declared for the type (a preset or a hex), null for none.
   `type` null is the collapsed bases of an atlas, which are no type: the page
   words their label. */
export interface Group { type: string | null; label: string; color: string | null; cards: Card[] }

export interface Surroundings {
  centre: SurroundingsNote | null;
  incoming: Group[];
  outgoing: Group[];
  /* Neighbours the filter keeps out: counted rather than lost without a word. */
  hidden: { incoming: number; outgoing: number };
}

/* What the plane is handed. The notes are not in it: they change on every save
   and the page's host has them; the edges of the models are the payload's.
   `baseLanguage` is what the base declares: the titles are written in it, so
   they sort by its rules, whatever interface language the person chose. */
export interface SurroundingsModel { semantic: Edge[]; baseLanguage: BaseLanguage }

type Groups = Readonly<Record<string, PayloadGroup>>;

export const projectSurroundings = (payload: Pick<Payload | AtlasPayload, "semantic" | "language">): SurroundingsModel =>
  ({ semantic: payload.semantic, baseLanguage: payload.language });

/* Each side holds a neighbour once: a note linked in the prose and joined by the
   models both is one card that says so. A semantic edge names notes by id, as
   the map's graph reads it. */
function sides(notes: readonly SurroundingsNote[], semantic: readonly Edge[], centre: SurroundingsNote){
  const index = indexOf(notes);
  const byId = new Map(notes.map((n) => [n.id, n]));
  const incoming = new Map<string, Card>(), outgoing = new Map<string, Card>();
  const add = (side: Map<string, Card>, note: SurroundingsNote | undefined, edge: boolean) => {
    if (!note || note.id === centre.id) return;
    const had = side.get(note.id);
    if (had) had.semantic ||= edge;
    else side.set(note.id, { note, semantic: edge });
  };
  for (const l of centre.links) add(outgoing, index.get(l), false);
  for (const n of notes) if (n.links.some((l) => index.get(l)?.id === centre.id)) add(incoming, n, false);
  for (const e of semantic){
    if (e.s === centre.id) add(outgoing, byId.get(e.t), true);
    if (e.t === centre.id) add(incoming, byId.get(e.s), true);
  }
  return { incoming, outgoing };
}

/* The collapsed bases first, then by type, in the order the base declared its
   types — the chips' order — and a type it did not declare after them; by
   title within. */
function grouped(cards: readonly Card[], groups: Groups, lang: BaseLanguage): Group[] {
  const order = Object.keys(groups);
  const rank = (t: string | null) => { if (t === null) return -1; const i = order.indexOf(t); return i < 0 ? order.length : i; };
  const at = new Map<string | null, Card[]>();
  for (const c of cards){
    const key = isCollapsed(c.note) ? null : c.note.type;
    at.set(key, [...(at.get(key) ?? []), c]);
  }
  return [...at.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || (a ?? "").localeCompare(b ?? "", lang))
    .map(([type, cs]) => ({
      type,
      label: type === null ? "" : groups[type]?.label ?? type,
      color: type === null ? null : groups[type]?.color ?? null,
      cards: cs.sort((x, y) => x.note.title.localeCompare(y.note.title, lang)),
    }));
}

/* The centre is shown whatever the filter says: it is its surroundings that are
   asked for. Its neighbours pass the filter as every plane's notes do. */
export function surroundings(notes: readonly SurroundingsNote[], semantic: readonly Edge[], centre: string | null,
                       filter: Filter, groups: Groups, lang: BaseLanguage): Surroundings {
  const at = centre === null ? undefined : indexOf(notes).get(centre);
  if (!at) return { centre: null, incoming: [], outgoing: [], hidden: { incoming: 0, outgoing: 0 } };
  const { incoming, outgoing } = sides(notes, semantic, at);
  const kept = (side: Map<string, Card>) => [...side.values()].filter((c) => matches(c.note, filter));
  const inc = kept(incoming), out = kept(outgoing);
  return { centre: at, incoming: grouped(inc, groups, lang), outgoing: grouped(out, groups, lang),
           hidden: { incoming: incoming.size - inc.length, outgoing: outgoing.size - out.length } };
}

/* Where to begin when nothing is read: the notes the filter keeps, the most
   joined first, each pair of notes counted once whatever joins them. Without
   it a closed reader leaves an empty screen. */
export function startHere(notes: readonly SurroundingsNote[], semantic: readonly Edge[], filter: Filter,
                          lang: BaseLanguage, limit = 20): SurroundingsNote[] {
  const index = indexOf(notes);
  const ids = new Set(notes.map((n) => n.id));
  const degree = new Map<string, number>();
  const seen = new Set<string>();
  const join = (s: string, t: string) => {
    if (s === t || !ids.has(s) || !ids.has(t)) return;
    const key = s < t ? `${s}\u0000${t}` : `${t}\u0000${s}`;
    if (seen.has(key)) return;
    seen.add(key);
    degree.set(s, (degree.get(s) ?? 0) + 1);
    degree.set(t, (degree.get(t) ?? 0) + 1);
  };
  for (const e of semantic) join(e.s, e.t);
  for (const n of notes) for (const l of n.links){ const t = index.get(l); if (t) join(n.id, t.id); }
  return notes.filter((n) => matches(n, filter))
    .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.title.localeCompare(b.title, lang))
    .slice(0, limit);
}
