/* The map's projection, and the graph a map draws.
 *
 * Pure on purpose: the graph, the force layout and the layout file are derived
 * here rather than in the page, so node checks them and no browser is needed. */
import type { AtlasNote, AtlasPayload, Edge, Note, Payload, Position } from "../payload.ts";
import { indexOf, isCollapsed, matches } from "../plane.ts";
import type { Filter } from "../plane.ts";

export type MapNote = Note | AtlasNote;
export interface MapNode { id: string; note: MapNote; deg: number; x: number; y: number }
export interface MapEdge { s: string; t: string; sem: boolean }
export interface Graph { nodes: MapNode[]; edges: MapEdge[]; by: Map<string, MapNode> }

/* A node keeps where it was. This runs whenever the notes change — saving one
   note included — and handing every node x:0, y:0 would collapse the entire
   map into a single point in the centre each time a person saves. The
   callers that want a fresh arrangement run layout() straight afterwards.

   A link resolves the way the page's host finds a note: by id, then by path,
   the later note winning a clash — `indexOf`, so the same edges. */
export function graphOf(notes: readonly MapNote[], semantic: readonly Edge[],
                        before: ReadonlyMap<string, MapNode> = new Map()): Graph {
  const index = indexOf(notes);
  const nodes = notes.map((n): MapNode => {
    const was = before.get(n.id);
    return { id: n.id, note: n, deg: 0, x: was ? was.x : 0, y: was ? was.y : 0 };
  });
  const by = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const edges: MapEdge[] = [];
  const add = (s: string, t: string, sem: boolean) => {
    const a = by.get(s), b = by.get(t);
    if (s === t || !a || !b) return;
    const key = [s, t].sort().join("\u0000") + (sem ? "!" : "");
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ s, t, sem });
    a.deg++; b.deg++;
  };
  for (const e of semantic) add(e.s, e.t, true);
  for (const n of notes) for (const l of n.links){ const tgt = index.get(l); if (tgt) add(n.id, tgt.id, false); }
  return { nodes, edges, by };
}

/* ---- deterministic Fruchterman-Reingold ----
   The golden in tests/map.test.ts holds this to every bit. The layout is
   chaotic: one floating-point operation changed or reordered moves nodes by
   hundreds of units, on every base with no saved arrangement. So a change here
   is a decision, and the golden is made again with the reason in the commit.

   Written for speed in the one place that pays: the pair loop is O(n²) and
   runs 500 times, on every projection and every «Layout», on the main
   thread. `Math.hypot` there costs five times the rest; the repulsion needs only
   the squared distance, the attraction a plain square root. The positions sit
   in typed arrays while the loop runs and the edges are resolved to indices
   once. A base of 300 notes takes about 60 ms, one of 800 about 300 ms. */
export function layout({ nodes, edges }: Pick<Graph, "nodes" | "edges">, iterations: number): void {
  const n = nodes.length; if (!n) return;
  const W = 1400, H = 900, k = Math.sqrt((W * H) / n);
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++){
    const a = (i / n) * Math.PI * 2;
    x[i] = Math.cos(a) * W * 0.32; y[i] = Math.sin(a) * H * 0.32;
  }
  const idx = new Map(nodes.map((node, i) => [node.id, i]));
  const ends = edges.map((e) => [idx.get(e.s)!, idx.get(e.t)!] as const);
  const dx = new Float64Array(n), dy = new Float64Array(n);
  const kk = k * k;
  let temp = W * 0.1;
  for (let it = 0; it < iterations; it++){
    dx.fill(0); dy.fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++){
      const ex = x[i] - x[j], ey = y[i] - y[j];
      const f = kk / (ex * ex + ey * ey || 0.0001);
      dx[i] += ex * f; dy[i] += ey * f; dx[j] -= ex * f; dy[j] -= ey * f;
    }
    for (const [a, b] of ends){
      const ex = x[a] - x[b], ey = y[a] - y[b];
      const d = Math.sqrt(ex * ex + ey * ey) || 0.01;
      const f = d / k;
      dx[a] -= ex * f; dy[a] -= ey * f; dx[b] += ex * f; dy[b] += ey * f;
    }
    for (let i = 0; i < n; i++){
      const d = Math.hypot(dx[i], dy[i]) || 0.01;
      const step = Math.min(d, temp);
      x[i] += (dx[i] / d) * step;
      y[i] += (dy[i] / d) * step;
      x[i] *= 0.999; y[i] *= 0.999;
    }
    temp *= 0.975;
  }
  nodes.forEach((node, i) => { node.x = x[i]; node.y = y[i]; });
}

/* One layer of positions over the nodes: each moves only the nodes it knows
   about, so a note added since the last arrangement keeps the place the
   algorithm gave it. The repository's layout and the browser's draft are two
   such layers, laid in that order. */
export function place(nodes: readonly MapNode[], saved: Readonly<Record<string, Position>>): void {
  for (const node of nodes){
    const at = saved[node.id];
    if (at){ node.x = at[0]; node.y = at[1]; }
  }
}

/* The areas of an atlas: the nodes of each base, a collapsed base with its own
   name. Settled when the map is drawn, not on every frame of a drag; a
   map of one base has none. */
export function areasOf(nodes: readonly MapNode[]): Map<string, MapNode[]> {
  const byBase = new Map<string, MapNode[]>();
  for (const node of nodes){
    const name = ("base" in node.note ? node.note.base : null) ?? (isCollapsed(node.note) ? node.note.id : null);
    if (!name) continue;
    if (!byBase.has(name)) byBase.set(name, []);
    byBase.get(name)!.push(node);
  }
  return byBase.size < 2 ? new Map() : byBase;
}

/* Where an area stands: its nodes' box as they are now, `pad` around it. */
export function boundsOf(nodes: readonly MapNode[], pad: number): { x: number; y: number; width: number; height: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes){
    if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
  }
  return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
}

/* The nodes that pass the page's filter: the rule of core/plane.ts, over nodes. */
export function visible(nodes: readonly MapNode[], filter: Filter): Set<string> {
  const hit = new Set<string>();
  for (const node of nodes) if (matches(node.note, filter)) hit.add(node.id);
  return hit;
}

/* The map's layout, in the shape the repository stores it.

   Here, in the domain, because the page writes this file and the build reads
   it: payload.test.ts hands what the page would write to the build's parser,
   which has to read it back. Two ends far enough apart that a format diverges between them
   unless something checks the round trip. The words a person reads in it are
   the page's and come in as `comment`: they name the file, and where the
   tool's files live is said by shell/paths.ts alone (paths.test.ts). */

type Placed = Pick<MapNode, "id" | "x" | "y">;

/* Sorted, and rounded to whole pixels. This goes into a file the repository
   keeps, so a nudged node should produce a one-line diff, not a reshuffle.

   Plain `<` rather than localeCompare: codepoint order is the same on every
   machine and locale, so the file does not change with who saved it. */
export function positions(nodes: readonly Placed[]): Record<string, Position> {
  const at = new Map(nodes.map((node): [string, Position] => [node.id, [Math.round(node.x), Math.round(node.y)]]));
  const out: Record<string, Position> = {};
  for (const id of nodes.map((node) => node.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
    out[id] = at.get(id)!;
  return out;
}

export function layoutText(nodes: readonly Placed[], comment: string): string {
  return JSON.stringify({ _comment: comment, nodes: positions(nodes) }, null, 2) + "\n";
}

/* What the map is handed: the graph, already laid out — the algorithm, then the
   repository's arrangement over it — and what the map reads of the payload,
   so it never reaches for the payload itself. The browser's draft is the third
   layer and is laid by the plane: it is storage, not a rule. */
export interface MapModel {
  id: string;
  graph: Graph;
  semantic: Edge[];
  layout: { path: string; nodes: Record<string, Position> };
  snapshot: boolean;
  defaultType: string | null;
  /* An atlas says where its writes go (`ownAddress`); a base's own map does not. */
  atlas: boolean;
  /* A base this machine connected read-only: its arranged map is kept in the
     browser, as a page opened from a file keeps it (ADR-0012). */
  readOnly: boolean;
}

export function projectMap(payload: Payload | AtlasPayload): MapModel {
  const graph = graphOf(payload.notes, payload.semantic);
  layout(graph, 500);
  place(graph.nodes, payload.layout.nodes);
  return { id: payload.id, graph, semantic: payload.semantic, layout: payload.layout,
           snapshot: payload.snapshot === true, defaultType: payload.types.default,
           atlas: "ownAddress" in payload, readOnly: payload.readOnly === true };
}
