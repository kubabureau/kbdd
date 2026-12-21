/* The map's drawing: nodes, edges, the areas of bases and the light on the
   edges of the selection. Every function takes the slice of the map's
   state it draws from; nothing here is held between calls but in that state. */
import { BASE_RADIUS } from "../../../core/atlas.ts";
import { paint } from "../../../core/palette.ts";
import type { AtlasNote } from "../../../core/payload.ts";
import { areasOf, boundsOf } from "../../../core/planes/map.ts";
import type { MapNode } from "../../../core/planes/map.ts";
import { NS } from "./dom.ts";
import { drawMini, placeMini } from "./minimap.ts";
import type { MapState } from "./state.ts";

/* A collapsed base is not a note and is not drawn as one. It is the way into
   that base, and a big circle in the middle of the area says so before anything
   is read — the boundary notes are in orbit around it, at a radius the layout
   keeps clear (ADR-0006). */
/* By what it carries, not by its type's word: a base may declare a type called
   `base` of its own, and its notes are notes. */
export const isBase = (node: MapNode): boolean => "collapsed" in node.note && !!node.note.collapsed;
export const radius = (node: MapNode): number => (isBase(node) ? BASE_RADIUS : 6 + Math.min(9, node.deg * 1.4));
/* What an atlas note carries beyond a note: its base, and a collapsed base's
   counts. On one base's map neither is there, and both read as absent. */
const atlas = (node: MapNode): Partial<AtlasNote> => node.note as Partial<AtlasNote>;

/* The label is truncated because the layout knows nothing of its width: a node
   is 6–15px, and a title of 65 characters is nearly 400px, so it lands on the
   neighbours. The full title stays in the tooltip, in the tab and in the reader,
   so only the length is lost, not the meaning. */
const LABEL_MAX = 30;
const label = (s: string): string => (s.length > LABEL_MAX ? s.slice(0, LABEL_MAX - 1).trimEnd() + "…" : s);
/* The colour the base declared for the note's type, else for its default type,
   else the muted ink: a node with no fill at all would simply disappear. A
   collapsed base on the atlas is the tool's own colour. */
const color = (s: Pick<MapState, "model" | "host">, node: MapNode): string => {
  if (isBase(node)) return "var(--c-base)";
  const groups = s.host.groups();
  const fallback = s.model.defaultType === null ? undefined : groups[s.model.defaultType]?.color;
  return paint(groups[node.note.type]?.color, paint(fallback));
};

const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] =>
  document.createElementNS(NS, tag) as SVGElementTagNameMap[K];

/* The boundary between bases, drawn rather than remembered.
 *
 * On an atlas the eye has to answer "where does one base end" before anything
 * else on the map means anything: a map that blends two bases is worse than
 * two separate maps. Arithmetic separation is not enough — two clusters set
 * apart still read as one cloud when one of them is sparse.
 *
 * Nothing is drawn for a base whose notes carry none, so a single base's map is
 * untouched.
 */
const PAD = 90;

/* The areas made, once per draw: which node is in which area does not change
   while a node is dragged, only where the area stands. */
function hulls(s: Pick<MapState, "dom" | "graph" | "areas">): void {
  const { hulls: box } = s.dom;
  box.textContent = "";
  s.areas = [...areasOf(s.graph.nodes)].map(([name, nodes]) => {
    const rect = svgEl("rect");
    rect.setAttribute("class", "hull");
    rect.setAttribute("rx", "28");
    const tag = svgEl("text");
    tag.setAttribute("class", "hull-name");
    tag.textContent = name;
    box.append(rect, tag);
    return { rect, tag, nodes };
  });
}

/* And moved on every frame: attributes set, nothing made. */
function stand(s: Pick<MapState, "areas">): void {
  for (const { rect, tag, nodes } of s.areas){
    const at = boundsOf(nodes, PAD);
    rect.setAttribute("x", String(at.x)); rect.setAttribute("y", String(at.y));
    rect.setAttribute("width", String(at.width)); rect.setAttribute("height", String(at.height));
    tag.setAttribute("x", String(at.x + 22)); tag.setAttribute("y", String(at.y + 34));
  }
}

/* The edges of the selection, lit from the selected end.
 *
 * A ring says which notes are selected and nothing about what they are
 * connected to, which on a dense map is the next thing asked. So each edge of a
 * selected note fades from the ring's colour at that note into the plain line
 * at the neighbour, and the eye follows it outward. The direction of the link
 * is not shown: the light means «connected to what you selected», and a link
 * written towards the note is as much a connection as one written away from it.
 *
 * An SVG line is one width along its whole length, so the fade is carried by
 * colour alone. A line that narrows towards the neighbour is a polygon — another
 * drawing, not a style of this one.
 *
 * One gradient per lit edge and none for the rest: a base of 1251 notes has
 * thousands of edges, and a gradient on each would be paid for on every frame of
 * every drag. Its ends are the line's ends in the scene's own units
 * (`userSpaceOnUse`), so position() moves them with the line, and the camera
 * moves both at once for nothing. The colours are the stylesheet's, so a change
 * of theme reaches the gradient the way it reaches everything else.
 *
 * An edge between two selected notes has no near end: it is lit whole, and
 * reads as «these two are connected».
 */
export function glow(s: Pick<MapState, "dom" | "graph" | "lines">, ids: ReadonlySet<string>): void {
  for (const { ln, grad } of s.lines.lit){
    ln.classList.remove("lit", "both");
    ln.style.removeProperty("stroke");
    if (grad) grad.remove();
  }
  s.lines.lit = [];
  const { lit } = s.lines;
  for (const id of ids) for (const ln of s.lines.at.get(id) ?? []){
    const { s: from, t } = ln.dataset as { s: string; t: string };
    const other = id === from ? t : from;
    if (ids.has(other)){
      // Reached from both of its ends, and lit once.
      if (id === from){ ln.classList.add("both"); lit.push({ ln }); }
      continue;
    }
    const grad = svgEl("linearGradient");
    grad.id = "glow-" + lit.length;
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    for (const [offset, end] of [[0, "near"], [1, "far"]] as const){
      const stop = svgEl("stop");
      stop.setAttribute("offset", String(offset));
      stop.setAttribute("class", end);
      grad.appendChild(stop);
    }
    s.dom.glows.appendChild(grad);
    ln.classList.add("lit");
    ln.style.stroke = `url(#${grad.id})`;
    lit.push({ ln, grad, from: id, to: other });
  }
  aim(s);
}

function aim(s: Pick<MapState, "graph" | "lines">): void {
  const { by } = s.graph;
  for (const { grad, from, to } of s.lines.lit){
    if (!grad) continue;
    const a = by.get(from!)!, b = by.get(to!)!;
    grad.setAttribute("x1", String(a.x)); grad.setAttribute("y1", String(a.y));
    grad.setAttribute("x2", String(b.x)); grad.setAttribute("y2", String(b.y));
  }
}

/* A collapsed base's tooltip counts its notes in the page's words, so a switch
   writes it again in place rather than drawing the map anew. */
export function titleBases(s: Pick<MapState, "dom" | "graph" | "host">): void {
  for (const node of s.graph.nodes){
    if (!isBase(node)) continue;
    const full = s.dom.nodes.querySelector(`.node[data-id="${CSS.escape(node.id)}"] > title`);
    if (full) full.textContent = s.host.t("map.base_title", { title: node.note.title, n: atlas(node).collapsed!.notes });
  }
}

export function draw(s: Pick<MapState, "dom" | "graph" | "host" | "lines" | "mini" | "model" | "view" | "areas">): void {
  const { edges, nodes } = s.dom;
  edges.textContent = ""; nodes.textContent = "";
  /* The glow of the lines thrown away here is left for the next paint of the
     selection to undo. Every draw is followed by one — the nodes drawn below
     have lost their rings as well — and glow() undoes what it lit last before
     lighting anything new. */
  const { at } = s.lines;
  at.clear();
  hulls(s);
  for (const e of s.graph.edges){
    const ln = svgEl("line");
    ln.setAttribute("class", "edge" + (e.sem ? " sem" : ""));
    ln.setAttribute("stroke-width", e.sem ? "1.6" : "1");
    ln.dataset.s = e.s; ln.dataset.t = e.t;
    edges.appendChild(ln);
    for (const id of [e.s, e.t]){
      if (!at.has(id)) at.set(id, []);
      at.get(id)!.push(ln);
    }
  }
  for (const node of s.graph.nodes){
    const g = svgEl("g");
    g.setAttribute("class", "node" + (isBase(node) ? " hole" : "")); g.dataset.id = node.id;
    g.setAttribute("role", "option");
    const c = svgEl("circle");
    c.setAttribute("r", String(radius(node))); c.setAttribute("fill", color(s, node));
    const t = svgEl("text");
    t.setAttribute("dy", String(radius(node) + 13));
    t.textContent = label(node.note.title);
    /* The tooltip sits on the group, not the text: the text has pointer-events:none. */
    const full = svgEl("title");
    full.textContent = node.note.title;
    g.append(full, c, t);
    /* How much base there is behind the circle. Beside it rather than inside:
       inside it is a label on a button, and this is a count of what is not
       shown. */
    if (isBase(node)){
      const n = svgEl("text");
      n.setAttribute("class", "count");
      n.setAttribute("x", String(BASE_RADIUS + 9));
      n.setAttribute("dy", "5");
      n.textContent = String(atlas(node).collapsed!.notes);
      g.appendChild(n);
    }
    nodes.appendChild(g);
  }
  /* The corner is handed what it draws rather than reaching for it. That is what
     keeps the arrow one way: it knows nothing about this renderer, and this
     renderer does not have to know how it draws. The nodes go over as they are,
     so that placing them again later reads the positions they have by then. */
  titleBases(s);
  drawMini(s, s.graph.nodes, (node) => ({ fill: color(s, node), big: isBase(node) }));
  position(s);
}

/* Every frame of a drag runs this, so the fields it reads are taken once. */
export function position(s: Pick<MapState, "dom" | "graph" | "lines" | "mini" | "view" | "areas">): void {
  stand(s);
  const { by } = s.graph;
  for (const ln of s.dom.edges.children as HTMLCollectionOf<SVGLineElement>){
    const a = by.get(ln.dataset.s!)!, b = by.get(ln.dataset.t!)!;
    ln.setAttribute("x1", String(a.x)); ln.setAttribute("y1", String(a.y));
    ln.setAttribute("x2", String(b.x)); ln.setAttribute("y2", String(b.y));
  }
  aim(s);
  for (const g of s.dom.nodes.children as HTMLCollectionOf<SVGGElement>){
    const node = by.get(g.dataset.id!)!;
    g.setAttribute("transform", `translate(${node.x},${node.y})`);
  }
  const { view } = s;
  s.dom.scene.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
  placeMini(s, s.graph.nodes, view, s.dom.svg.getBoundingClientRect());
}
