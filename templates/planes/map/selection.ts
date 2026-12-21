/* The map's selection painted: the chosen nodes and their lit edges, and
   clearing them. Its own module, not a part of the event wiring.

   The filter needs `paintSelection`, and the wiring needs `applyFilter` from
   the filter. With the selection inside the wiring, the two would refer to
   each other; here the dependency goes one way. */

import { glow } from "./render.ts";
import type { MapState } from "./state.ts";

type Selecting = Pick<MapState, "dom" | "graph" | "host" | "lines" | "sel">;

export function paintSelection(s: Selecting): void {
  for (const g of s.dom.nodes.children as HTMLCollectionOf<SVGGElement>){
    const on = s.sel.has(g.dataset.id!);
    g.classList.toggle("sel", on);
    g.setAttribute("aria-selected", String(on));
  }
  glow(s, s.sel);
  const btn = s.dom.sel;
  btn.hidden = s.sel.size === 0;
  btn.textContent = s.host.t("map.selected", { n: s.sel.size });
  /* Offered beside the count because it acts on what is counted. Absent where
     nothing can be exported — the map does not make it — and hidden with nothing
     selected, because an export of nothing is a file of nothing. */
  if (s.dom.exportBtn) s.dom.exportBtn.hidden = s.sel.size === 0;
}

export function clearSel(s: Selecting): void { s.sel.clear(); paintSelection(s); }
