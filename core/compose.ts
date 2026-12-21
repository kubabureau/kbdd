/* Several bases on one map.
 *
 * An atlas is the page of one base standing beside the bases it declares. The
 * base you are standing in is all there — every note of it, none folded away,
 * because that is the base whose notes get edited here. Each neighbour is
 * collapsed by one rule: a note is shown if it reaches across a boundary, and
 * everything else of that base becomes a single node carrying the count.
 *
 * That rule is the whole design, and the pictures one might choose between are
 * its edges. With no cross-base links at all it leaves one node per base —
 * bases as nodes. With the threshold moved to "show everything" it leaves one
 * canvas holding every note. Neither is built: the rule is, and a threshold
 * arrives when the rule stops reading (ADR-0006).
 *
 * The composed page therefore embeds its own base whole and only the boundary of
 * each neighbour. That is a consequence of the rule rather than a precaution.
 *
 * Positions belong to the atlas. They are inherited from each base's own
 * arrangement the first time, and after that the atlas keeps its own file: on an
 * atlas it is the atlas's arrangement that moves, not the note (ADR-0005). A separate file
 * rather than the base's own, because the build drops positions of nodes the
 * base does not have — and this page has nodes no single base has, so one write
 * from the base's own map would silently erase every neighbour.
 */
import { BASE_RADIUS, BASE_TYPE } from "./atlas.ts";
import { noteTargets } from "./links.ts";
import type { Bases, LinkTarget } from "./links.ts";
import { PAYLOAD_VERSION } from "./payload.ts";
import type { Address, AtlasNote, AtlasPayload, Group, Note, Payload, Position } from "./payload.ts";
import { readLayout } from "./spa.ts";

/* One base as the atlas is handed it: its payload, the neighbours it declared,
   and — for a neighbour — the page that opens it whole. */
export interface AtlasBase { name: string; payload: Payload; declared: Bases }
export interface AtlasInput {
  id: string;
  title: string;
  own: AtlasBase & { address: string };
  bases: (AtlasBase & { page: string })[];
  layout: { path: string; text: string | null };
  addresses?: Record<string, Address>;
}

interface Boundary { note: Note; across: LinkTarget[] }
interface Cluster extends AtlasBase {
  page?: string;
  edge: Boundary[];
  shown: string[];
  saved: Record<string, Position>;
  collapsed: boolean;
  index: Map<string, Note>;
}

/* Where the boundary notes sit around it. Wider than the circle, or the circle
   covers them — and two nodes on one spot are one node as far as the eye is
   concerned. */
const ORBIT = BASE_RADIUS + 70;
const GAP = 520;

const qualify = (base: string, rest: string) => `${base}:${rest}`;

/* Notes that reach across a boundary, with what they reach. `bases` is the
   base's own declaration, so "across" is the base's answer and not a guess. */
function boundary(payload: Payload, bases: Bases): Boundary[] {
  const out: Boundary[] = [];
  for (const note of payload.notes){
    const across = noteTargets(note.path, note.body, bases).filter((t) => t.base !== null);
    if (across.length) out.push({ note, across });
  }
  return out;
}

/* Where each shown note sits on the shared canvas, before the atlas has said
   otherwise.
 *
 * A base that curated its own map keeps it: the offset moves the whole cluster
 * and changes nothing inside it, so the atlas starts from the arrangement each
 * base already has. A base that never arranged one gets a ring — derived,
 * deterministic, and no more a stored fact than the ring is.
 *
 * Every shown note is placed either way. Leaving some to the page's own force
 * layout would scatter exactly the base that had no arrangement into the middle
 * of the one that did, and the boundary between them is the thing this page
 * exists to show.
 */
function arrange(clusters: Cluster[]): Record<string, Position> {
  const spots: Record<string, Position> = {};
  let cursor = 0;
  for (const cluster of clusters){
    const kept = cluster.shown.filter((s) => cluster.saved[s]);
    const local: Record<string, Position> = {};
    if (kept.length === cluster.shown.length && kept.length){
      for (const id of cluster.shown){
        const [x, y] = cluster.saved[id];
        local[id] = [x, y];
      }
    } else {
      const radius = Math.max(180, cluster.shown.length * 34);
      cluster.shown.forEach((id, i) => {
        const a = (i / cluster.shown.length) * Math.PI * 2;
        local[id] = [Math.cos(a) * radius, Math.sin(a) * radius];
      });
    }
    /* The collapsed base is a circle in the middle of its own area, with the
       boundary notes in orbit around it. Anything that would land under it is
       pushed straight out along its own direction, so a curated arrangement
       keeps its shape and only stops overlapping the circle (ADR-0006).

       The middle is taken before the pushing and kept, not read off the box
       afterwards. A base with one boundary note has a box of one point, and
       reading the middle off it afterwards puts the circle back on top of the
       very note that was just moved out from under it. */
    const middle = cluster.collapsed ? clear(local, cluster.shown) : null;

    const xs = cluster.shown.map((s) => local[s][0]);
    const ys = cluster.shown.map((s) => local[s][1]);
    const minX = xs.length ? Math.min(...xs) : 0;
    const width = xs.length ? Math.max(...xs) - minX : 0;
    const midY = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0;
    for (const id of cluster.shown)
      spots[qualify(cluster.name, id)] =
        [Math.round(local[id][0] - minX + cursor), Math.round(local[id][1] - midY)];
    if (middle)
      spots[cluster.name] =
        [Math.round(middle[0] - minX + cursor), Math.round(middle[1] - midY)];
    cursor += Math.max(width, ORBIT * 2) + GAP;
  }
  return spots;
}

/* The middle of a cluster, and every note pushed off it.
 *
 * The middle is where the collapsed base is drawn, and a note left sitting there
 * disappears under it. Pushing outward along the note's own direction rather
 * than rearranging: a base that curated its map keeps the shape it curated, and
 * only what actually collided moves. A note exactly in the middle has no
 * direction of its own, so it is given one — anywhere on the orbit beats
 * staying under the circle.
 *
 * A base none of whose notes reach across shows nothing but the circle, and a
 * box of no points has no middle: the bounds of nothing are infinite, and their
 * half-sum would go out as `[null,null]`. Such a base sits at the origin of its
 * own area, which is where `arrange` reads an empty box too.
 */
function clear(local: Record<string, Position>, shown: string[]): Position {
  if (!shown.length) return [0, 0];
  const xs = shown.map((s) => local[s][0]);
  const ys = shown.map((s) => local[s][1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  shown.forEach((id, i) => {
    const dx = local[id][0] - cx;
    const dy = local[id][1] - cy;
    const d = Math.hypot(dx, dy);
    if (d >= ORBIT) return;
    const a = d < 0.5 ? (i / shown.length) * Math.PI * 2 : Math.atan2(dy, dx);
    local[id] = [cx + Math.cos(a) * ORBIT, cy + Math.sin(a) * ORBIT];
  });
  return [cx, cy];
}

/* Where a link across a boundary lands on this map: the note itself when it is
   drawn, and otherwise the node its base collapsed into — the connection is real
   and its far end is not on this map, so pointing at nothing would lose it. */
function landing(link: LinkTarget, clusters: Cluster[], present: Set<string>): string | null {
  if (link.resolved === null) return null;
  const target = clusters.find((c) => c.name === link.base);
  if (!target) return null;
  const far = target.index.get(link.resolved);
  if (far && (!target.collapsed || present.has(qualify(target.name, far.id))))
    return qualify(target.name, far.id);
  return target.collapsed ? target.name : null;
}

/* The bases of the atlas as clusters: the own base whole, each neighbour
   collapsed to its boundary notes. The collapse rule is about neighbours.
   Nothing of the base you are standing in is folded away: this is the base
   whose notes are edited here, and hiding the ones that keep to themselves
   would hide most of it. The own base goes in the middle, with the neighbours
   around it. */
function clustersOf(own: AtlasInput["own"], bases: AtlasInput["bases"]){
  const neighbours: Cluster[] = bases.map(({ name, payload, declared, page }) => {
    const edge = boundary(payload, declared);
    return { name, payload, declared, page, edge,
             shown: edge.map((e) => e.note.id),
             saved: payload.layout.nodes,
             collapsed: true,
             index: new Map(payload.notes.map((n) => [n.path, n])) };
  });
  const ownCluster: Cluster = { name: own.name, payload: own.payload, declared: own.declared,
                                edge: boundary(own.payload, own.declared),
                                shown: own.payload.notes.map((n) => n.id),
                                saved: own.payload.layout.nodes, collapsed: false,
                                index: new Map(own.payload.notes.map((n) => [n.path, n])) };
  const half = Math.ceil(neighbours.length / 2);
  const all = [...neighbours.slice(0, half), ownCluster, ...neighbours.slice(half)];
  return { ownCluster, neighbours, all };
}

/* The notes of the own base. They keep their paths unqualified, because those
   paths are what their prose writes to each other: a link between two notes of
   this base resolves and opens, the same as it does on the base's own map. Only
   the id is qualified, so two bases with a README are two nodes. */
function ownNotes(own: Cluster, across: (edge: LinkTarget[]) => string[]): AtlasNote[] {
  const reaching = new Map(own.edge.map((e) => [e.note.path, across(e.across)]));
  return own.payload.notes.map((note) => {
    const far = reaching.get(note.path) ?? [];
    return { ...note, id: qualify(own.name, note.id), base: own.name,
             file: note.path, reaching: far, links: [...note.links, ...far] };
  });
}

/* A neighbour on the atlas: one node for the collapsed base, and its boundary
   notes around it. */
function neighbourNotes(base: Cluster, across: (edge: LinkTarget[]) => string[]): AtlasNote[] {
  const hidden = base.payload.notes.length - base.shown.length;
  const collapsedBase: AtlasNote = {
    path: base.name,
    id: base.name,
    title: base.payload.title,
    type: BASE_TYPE,
    status: null,
    updated: null,
    /* Empty: what a collapsed base says — its counts and the way in — is
       `collapsed` and `page` below, and the page words them (`baseBody`, in `atlas.ts`).
       Words written here would stay in the base language when the person
       switches the interface language. */
    body: "",
    links: base.shown.map((s) => qualify(base.name, s)),
    files: [],
    base: base.name,
    foreign: true,
    /* Where going into this base leads: its screen on the server. The atlas
       is a screen of the server and no file (ADR-0006), so there is no file
       address to lead to. */
    page: base.page,
    collapsed: { notes: base.payload.notes.length, shown: base.shown.length, hidden },
  };
  /* A boundary note is joined to its own base's node, so the cluster holds
     together, and to whatever it reaches on the far side. Reaching a note that
     collapsed lands on that base's node instead: the connection is real and
     its far end is not on this map. */
  const boundaryNotes = base.edge.map((edge): AtlasNote => {
    const links = [base.name, ...across(edge.across)].filter((l, i, all) => all.indexOf(l) === i);
    /* A note of another base is qualified whole — path included. It is not
       edited here, so its path is a label rather than a way back to a file;
       `file` is the way back, and it names the base's own root. */
    return { ...edge.note, path: qualify(base.name, edge.note.path),
             id: qualify(base.name, edge.note.id),
             base: base.name, file: edge.note.path, foreign: true, links };
  });
  return [collapsedBase, ...boundaryNotes];
}

/* The chips of the atlas. They keep meaning types, the way they do on a single
   base: a note is the same kind of thing whichever base it came from, and which
   base it came from is said by where it sits, not by its colour. A collapsed
   base is no type a chip names: the page draws the bases' chip itself from
   `collapsed` (templates/page/bar.tsx), so a base's own type `base` keeps a
   chip of its own. */
function atlasChips(clusters: Cluster[], notes: AtlasNote[]){
  const labels: Record<string, Group> = {};
  for (const base of clusters)
    for (const [type, group] of Object.entries(base.payload.groups))
      labels[type] = group;
  const types = [BASE_TYPE, ...new Set(notes.flatMap((n) => (n.type !== BASE_TYPE ? [n.type] : [])))];
  const groups = Object.fromEntries([...new Set(notes.filter((n) => !n.collapsed).map((n) => n.type))]
    .sort((a, b) => types.indexOf(a) - types.indexOf(b))
    .map((t) => [t, labels[t] ?? { label: t, color: null }]));
  return { types, groups };
}

/* Every name a link on this page may write. Without them a note reaching into
   a neighbour reads as a dead link rather than as what it is. Neighbours' names
   are here too, because their boundary notes are drawn here and write names of
   their own — and those names are theirs, not the own base's. */
function linkNames(clusters: Cluster[]): Set<string> {
  const named = new Set(clusters.map((b) => b.name));
  for (const base of clusters)
    for (const name of Object.keys(base.declared ?? {})) named.add(name);
  return named;
}

export function composePayload({ id, title, own, bases, layout, addresses = {} }: AtlasInput): AtlasPayload {
  const { ownCluster, neighbours, all } = clustersOf(own, bases);
  const inherited = arrange(all);

  const present = new Set<string>();
  for (const base of neighbours)
    for (const shown of base.shown) present.add(qualify(base.name, shown));
  /* Where the links of one note across a boundary land on this map, each once. */
  const across = (edge: LinkTarget[]) => {
    const out: string[] = [];
    for (const link of edge){
      const to = landing(link, all, present);
      if (to && !out.includes(to)) out.push(to);
    }
    return out;
  };

  const notes = [...ownNotes(ownCluster, across), ...neighbours.flatMap((base) => neighbourNotes(base, across))];
  const nodes = { ...inherited, ...readLayout(layout.text, layout.path, notes.map((n) => n.id)) };
  const { types, groups } = atlasChips([ownCluster, ...neighbours], notes);

  return {
    version: PAYLOAD_VERSION,
    id,
    /* The own base's word: the atlas is that base seen with its neighbours. */
    language: own.payload.language,
    title,
    /* Where this page's writes go, said out loud because the address of the page
       does not say it: the atlas is one screen at `/atlas` and is named after
       nothing (ADR-0006). Everywhere else a page is served at `/<base>` and the
       path is the answer; here a write would otherwise go looking for a base
       called `atlas`. The address and not the name: the server holds a base
       under its registry's word, and the name is what the base calls itself
       (ADR-0018). The atlas is served only, so it always has one. */
    ownAddress: own.address,
    /* Seeded empty, not with the dash. The dash is U+2014 and sorts above every
       date: as the seed it would beat the newest note, and every atlas would
       say it was as of nothing. */
    generated: notes.map((n) => n.updated).filter((u): u is string => Boolean(u))
      .reduce((a, b) => (a > b ? a : b), "") || "\u2014",
    groups,
    types: { known: types, default: BASE_TYPE },
    ownTypes: own.payload.types,
    bases: Object.fromEntries([...linkNames([ownCluster, ...neighbours])].sort()
      .map((name) => [name, addresses[name] ?? null])),
    /* The edges the own base draws from its own models, qualified the way its
       notes are. A neighbour's are not here: only its boundary is. */
    semantic: (own.payload.semantic ?? []).map((e) =>
      ({ s: qualify(ownCluster.name, e.s), t: qualify(ownCluster.name, e.t) })),
    /* And its drawings, which its notes carry blocks of. They point at notes by
       path, and its paths are unqualified here, so they land. */
    graphs: own.payload.graphs ?? {},
    layout: { path: layout.path, nodes },
    notes,
  };
}
