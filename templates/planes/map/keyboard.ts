/* The keyboard's way over the map: the least that makes it usable
   without a pointer. The nodes are one stop in the Tab order, the arrows walk
   the nodes the filter shows in the map's own order, Enter opens the note as a
   press does, and Space selects it as Shift+press does. Moving a node stays a
   gesture of the hand.

   One stop for all the nodes, not one per node: the roving tabindex of
   WAI-ARIA, where the stop moves to the node the arrows reach (`rove`). A stop
   per node would make a base of hundreds of notes hundreds of presses to get
   past. The order is the graph's, not the picture's: a walk by direction on
   a force layout has no answer a person could predict. */
import { focusOn } from "./camera.ts";
import { openNode } from "./pointers.ts";
import { rove } from "./filter.ts";
import { paintSelection } from "./selection.ts";
import type { MapState } from "./state.ts";

const nodesOf = (s: Pick<MapState, "dom">) => [...s.dom.nodes.children] as SVGGElement[];

/* The focus moved the picture's way: a node reached off the screen is looked
   at, one on it is left where it stands, so a walk does not jolt the map. */
function reach(s: MapState, g: SVGGElement): void {
  s.stop = g.dataset.id!;
  rove(s);
  const box = s.dom.svg.getBoundingClientRect(), c = g.getBoundingClientRect();
  if (c.left < box.left || c.right > box.right || c.top < box.top || c.bottom > box.bottom) focusOn(s, s.stop);
}

export function wireKeyboard(s: MapState): void {
  s.dom.nodes.addEventListener("focusin", (ev) => {
    const g = (ev.target as Element).closest<SVGGElement>(".node");
    if (g) reach(s, g);
  }, { signal: s.signal });

  s.dom.nodes.addEventListener("keydown", (ev) => {
    const g = (ev.target as Element).closest<SVGGElement>(".node");
    if (!g) return;
    const id = g.dataset.id!;
    if (ev.key === "Enter"){ ev.preventDefault(); openNode(s, id); return; }
    if (ev.key === " "){
      ev.preventDefault();
      s.sel.has(id) ? s.sel.delete(id) : s.sel.add(id);
      paintSelection(s);
      return;
    }
    const shown = nodesOf(s).filter((n) => s.shown.has(n.dataset.id!));
    const at = shown.indexOf(g);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1,
                 Home: 0, End: shown.length - 1 }[ev.key];
    if (to === undefined || !shown.length) return;
    ev.preventDefault();
    shown[(to + shown.length) % shown.length].focus({ preventScroll: true });
  }, { signal: s.signal });
}
