/* Where you are on the map, and where to jump.
 *
 * Zoomed in on one note, the map stops answering «where am I» — the only way to
 * ask is to zoom out and back in again. This answers it without moving
 * anything: every node at once, at a fixed scale, with a frame around what is on
 * screen.
 *
 * Navigation only. Selecting, opening and dragging stay on the map: a second map
 * with behaviour of its own is a second map to keep in step, and it diverges.
 *
 * It holds no camera. The frame is computed from the one the map uses, because
 * two answers to «where is the view» disagree at the first zoom. Nothing here
 * imports the renderer either — it is handed what it draws, so the arrow between
 * them goes one way.
 *
 * Split the way the renderer is split, and for the same reason: `drawMini` makes
 * the dots when the graph changes, `placeMini` says where everything is now and
 * runs on every move. Rebuilding thirty circles per frame of a drag is work
 * nobody asked for; not placing them at all is a picture of an arrangement that
 * no longer exists.
 */
import type { MapNode } from "../../../core/planes/map.ts";
import { NS } from "./dom.ts";
import type { MapState, View } from "./state.ts";

const PAD = 40;

type Corner = Pick<MapState, "dom" | "mini">;

export function drawMini(s: Corner, nodes: readonly MapNode[],
                         look: (node: MapNode) => { fill: string; big: boolean }): void {
  const { mini, minidots: dots } = s.dom;
  dots.textContent = "";
  /* An empty map has no picture of itself. Said as the attribute, with a rule in
     `frame.css` behind it, not as the `hidden` property: an SVG element has
     none, so setting it makes an expando and hides nothing, and an empty map
     would show an empty frame. */
  mini.toggleAttribute("hidden", !nodes.length);
  if (!nodes.length){ s.mini.at = null; return; }

  /* The corner's size, measured when the dots are made. The corner is a fixed
     size in CSS, so this cannot go stale, and reading it per frame would be a
     layout read per frame. */
  const r = mini.getBoundingClientRect();
  s.mini.size = { w: r.width || 190, h: r.height || 130 };
  for (const node of nodes){
    const { fill, big } = look(node);
    const c = document.createElementNS(NS, "circle") as SVGCircleElement;
    c.setAttribute("r", big ? "4" : "1.7");
    c.setAttribute("fill", fill);
    dots.appendChild(c);
  }
}

/* Everything, where it is now: the dots, and the frame around what is on screen.
   The dots stand in the order the nodes were given, which is the correspondence
   the whole thing rests on — a dot is a node. */
export function placeMini(s: Corner, nodes: readonly MapNode[], view: View,
                          screen: { width: number; height: number }): void {
  const { size } = s.mini;
  if (!size || !nodes.length){ s.mini.at = null; return; }
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs) - PAD, maxX = Math.max(...xs) + PAD;
  const minY = Math.min(...ys) - PAD, maxY = Math.max(...ys) + PAD;
  /* The transform from the map's own coordinates to this corner, kept because
     the press has to run it backwards. Recomputed on every placement: a node
     dragged past the old edge has to come back inside the picture, or the map
     has somewhere the corner says does not exist. */
  const at = { k: Math.min(size.w / (maxX - minX), size.h / (maxY - minY)),
               cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, ...size };
  s.mini.at = at;

  const dots = s.dom.minidots.children;
  nodes.forEach((node, i) => {
    const c = dots[i];
    if (!c) return;
    const [x, y] = toMini(at, node.x, node.y);
    c.setAttribute("cx", String(x));
    c.setAttribute("cy", String(y));
  });
  drawFrame(s, at, view, screen);
}

const toMini = (at: { k: number; cx: number; cy: number; w: number; h: number }, x: number, y: number): [number, number] =>
  [(x - at.cx) * at.k + at.w / 2, (y - at.cy) * at.k + at.h / 2];

/* What is on screen, drawn as a rectangle. Derived from the map's camera on
   every move rather than stored, which is why it cannot fall out of step. */
function drawFrame(s: Corner, at: NonNullable<MapState["mini"]["at"]>, view: View,
                   screen: { width: number; height: number }): void {
  const frame = s.dom.miniframe;
  const [x, y] = toMini(at, -view.x / view.k, -view.y / view.k);
  frame.setAttribute("x", String(x));
  frame.setAttribute("y", String(y));
  frame.setAttribute("width", String(Math.max(2, (screen.width / view.k) * at.k)));
  frame.setAttribute("height", String(Math.max(2, (screen.height / view.k) * at.k)));
}

/* A point in this corner, said in the map's own coordinates.
 *
 * Clamped to the corner's own box, because the press may be held and dragged
 * past the edge. Unclamped, letting go outside would leave the camera somewhere
 * off the map with nothing to say how it got there. */
export function miniToWorld(s: Corner, px: number, py: number): { x: number; y: number } | null {
  const { at } = s.mini;
  if (!at) return null;
  const r = s.dom.mini.getBoundingClientRect();
  const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  return { x: (clamp(px - r.left, at.w) - at.w / 2) / at.k + at.cx,
           y: (clamp(py - r.top, at.h) - at.h / 2) / at.k + at.cy };
}
