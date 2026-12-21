/* Where each label of the map goes: beside its node, in the place that
   overlaps the fewest other labels and nodes. */
import { radius } from "./render.ts";
import type { MapState } from "./state.ts";

/* Label placement. Truncation removes most of the overlaps, but not all: in
   the dense middle of the graph a label under a node still lands on the
   neighbouring one. So every label has eight possible places, and the one with
   the fewest intersections with those already placed is taken.

   The sides come first — a label directly under its node reads as belonging to
   it — and the corners after. Four sides alone are not enough: at 46 notes,
   labels land on other nodes six times over. The corners cost nothing to
   offer, because the search stops at the first free place and only a crowded
   label ever reaches them.

   The order is by descending degree: central nodes have the wider choice and
   need it more. Computed once per change of geometry, not once per frame:
   panning and zooming move the whole scene and leave the relative positions
   alone. */
const SLOTS = [
  { dx: 0,  dy: 1,  anchor: "middle" },   // below the node, the default
  { dx: 0,  dy: -1, anchor: "middle" },   // above
  { dx: 1,  dy: 0,  anchor: "start"  },   // to the right
  { dx: -1, dy: 0,  anchor: "end"    },   // to the left
  { dx: 1,  dy: 1,  anchor: "start"  },   // and the four corners, tried last
  { dx: -1, dy: 1,  anchor: "end"    },
  { dx: 1,  dy: -1, anchor: "start"  },
  { dx: -1, dy: -1, anchor: "end"    },
];

interface Box { x0: number; x1: number; y0: number; y1: number; cost: number }

export function placeLabels(s: Pick<MapState, "dom" | "graph">): void {
  const boxes: Box[] = [];
  const overlaps = (a: Omit<Box, "cost">, b: Box) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  /* Nodes are always occupied, but they cost less than a label: the text has a
     halo stroked in the background colour, so it reads over a circle but not
     over other text. An overlap with a label therefore weighs three times as
     much. */
  const NODE_COST = 1, LABEL_COST = 3;
  for (const node of s.graph.nodes){
    const r = radius(node) + 2;
    boxes.push({ x0: node.x - r, x1: node.x + r, y0: node.y - r, y1: node.y + r, cost: NODE_COST });
  }

  const { by } = s.graph;
  const items = [...s.dom.nodes.children as HTMLCollectionOf<SVGGElement>]
    .map((g) => ({ g, node: by.get(g.dataset.id!)! }))
    .sort((a, b) => b.node.deg - a.node.deg);

  for (const { g, node } of items){
    const text = g.querySelector("text")!;
    let width: number;
    try { width = text.getComputedTextLength(); } catch { width = (text.textContent ?? "").length * 5.6; }
    const r = radius(node), h = 13;

    let best: { slot: typeof SLOTS[number]; box: Omit<Box, "cost">; hits: number; ox: number; oy: number } | null = null;
    for (const slot of SLOTS){
      const ox = slot.dx * (r + 5);
      const oy = slot.dy > 0 ? r + 13 : slot.dy < 0 ? -(r + 7) : 3;
      const cx = node.x + ox + (slot.anchor === "start" ? width / 2
                : slot.anchor === "end" ? -width / 2 : 0);
      const cy = node.y + oy;
      const box = { x0: cx - width / 2 - 2, x1: cx + width / 2 + 2, y0: cy - h + 2, y1: cy + 3 };
      const hits = boxes.reduce((n, b) => n + (overlaps(box, b) ? b.cost : 0), 0);
      if (!best || hits < best.hits){ best = { slot, box, hits, ox, oy }; }
      if (hits === 0) break;
    }

    text.setAttribute("x", String(best!.ox));
    text.setAttribute("dy", String(best!.oy));
    text.setAttribute("text-anchor", best!.slot.anchor);
    boxes.push(Object.assign(best!.box, { cost: LABEL_COST }));
  }
}
