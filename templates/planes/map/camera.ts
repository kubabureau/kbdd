/* The map's camera: what part of the world is on screen and how big.
   The camera itself is `view` in the map's state; these move it, and the
   caller — or the function, where it says so — redraws. */
import type { MapState } from "./state.ts";
import { position } from "./render.ts";

/* Zoom about a point on the screen: whatever world the point covers stays under
   it. The clamp lives here rather than in the callers — the wheel and two
   fingers are two ways of asking for the same thing, and two copies of
   `0.15…4` diverge. Moves the camera; the caller redraws. */
export function zoomAt(s: Pick<MapState, "dom" | "view">, cx: number, cy: number, factor: number): void {
  const r = s.dom.svg.getBoundingClientRect();
  const { view } = s;
  const mx = cx - r.left, my = cy - r.top;
  const k = Math.min(4, Math.max(0.15, view.k * factor));
  view.x = mx - (mx - view.x) * (k / view.k);
  view.y = my - (my - view.y) * (k / view.k);
  view.k = k;
}

/* What the fit keeps clear of the screen on every side. A base's area on an
   atlas is drawn to the very padding the fit takes around the nodes (`PAD`,
   render.ts), so fitted to that box alone its border lies on the edge of the
   window and is cut. One margin for every map, not one for an atlas: a rule
   with a condition is two fits to keep in step. */
const MARGIN = 20;

/* All of the map, in the part of the stage a person can see and reach: below
   the bar, and beside the reader when it stands at the edge. */
export function fit(s: Pick<MapState, "dom" | "graph" | "host" | "lines" | "mini" | "view" | "areas">): void {
  const { nodes } = s.graph;
  if (!nodes.length) return;
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  const pad = 90;
  const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
  const r = s.dom.svg.getBoundingClientRect();
  /* The stage runs edge to edge under the toolbar, and the toolbar takes clicks.
     A node fitted into that strip cannot be opened, cannot be dragged out and
     cannot be caught by the band — and an arranged layout puts nodes there.
     Fitting into the strip that is actually reachable costs a little zoom and
     no node. */
  const top = Math.max(0, s.host.inset() - r.top) + 8 + MARGIN;
  /* The stage runs under the reader as it runs under the bar, and what is
     fitted there is not seen. The reader's share is the page's to say, and the
     page says it in CSS, where it also sees that the share leaves room: at the
     edge the reader takes at most about half, and on a narrow screen none. */
  const taken = s.dom.taken.getBoundingClientRect().width;
  const w = (r.width || 1200) - taken - MARGIN * 2, h = (r.height || 800) - top - MARGIN;
  const { view } = s;
  view.k = Math.min(w / (maxX - minX), h / (maxY - minY), 2.2);
  view.x = MARGIN + w / 2 - ((minX + maxX) / 2) * view.k;
  view.y = top + h / 2 - ((minY + maxY) / 2) * view.k;
  position(s);
}

/* A point on the screen, said in the map's own coordinates. */
export function toWorld(s: Pick<MapState, "dom" | "view">, cx: number, cy: number): { x: number; y: number } {
  const r = s.dom.svg.getBoundingClientRect();
  const { view } = s;
  return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
}

/* A quarter in from the left, where the reader open at the edge does not
   cover it. */
export function focusOn(s: Pick<MapState, "dom" | "graph" | "lines" | "mini" | "view" | "areas">, id: string): void {
  const node = s.graph.by.get(id);
  if (!node) return;
  const r = s.dom.svg.getBoundingClientRect();
  const { view } = s;
  view.x = r.width * 0.24 - node.x * view.k;
  view.y = r.height / 2 - node.y * view.k;
  position(s);
}
