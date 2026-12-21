/* The page's filter applied to the map: which nodes are dimmed, and which one
   holds the map's stop in the Tab order. */
import { query } from "../../../core/plane.ts";
import { visible } from "../../../core/planes/map.ts";
import { paintSelection } from "./selection.ts";
import type { MapState } from "./state.ts";

/* The nodes that passed the search and the type filter. The rubber band takes
   only those: dragging a band across dimmed nodes means selecting what the
   person has just put out of sight, and then wondering where the extra nodes in
   the selection came from. Deliberate actions — a click and Shift+click — are
   not limited this way: if a finger landed on a node, that node is the one
   that was wanted. */
export function applyFilter(s: Pick<MapState, "dom" | "graph" | "host" | "lines" | "sel" | "shown" | "stop">): void {
  paintSelection(s);
  /* The page's filter: the bar changes it, and the map only applies it. */
  const filter = s.host.filter();
  const q = query(filter);
  const hit = visible(s.graph.nodes, filter);
  s.shown = hit;
  for (const g of s.dom.nodes.children as HTMLCollectionOf<SVGGElement>){
    const on = hit.has(g.dataset.id!);
    g.classList.toggle("dim", !on);
    g.classList.toggle("hit", !!q && on);
  }
  for (const ln of s.dom.edges.children as HTMLCollectionOf<SVGLineElement>)
    ln.classList.toggle("dim", !(hit.has(ln.dataset.s!) && hit.has(ln.dataset.t!)));
  s.dom.count.textContent = `${hit.size} / ${s.graph.nodes.length}`;
  rove(s);
}

/* Which node holds the map's one stop in the Tab order (keyboard.ts): the one
   the keys last stood on while the filter shows it, else the first shown. Here
   because what is shown decides it, and every drawing is followed by a
   filtering: both rebuild or hide the node the stop may have stood on. */
export function rove(s: Pick<MapState, "dom" | "shown" | "stop">): void {
  const all = [...s.dom.nodes.children] as SVGGElement[];
  const shown = (g: SVGGElement) => s.shown.has(g.dataset.id!);
  const at = all.find((g) => g.dataset.id === s.stop && shown(g)) ?? all.find(shown);
  for (const g of all) g.setAttribute("tabindex", g === at ? "0" : "-1");
}
