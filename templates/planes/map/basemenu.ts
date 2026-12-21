/* What is done to a base, on the right button or a held finger. */
import { act, isLive, reveal } from "../../js/server.ts";
import { dive } from "../../js/dive.ts";
import { showMenu } from "../../page/menu.ts";
import type { AtlasNote } from "../../../core/payload.ts";
import type { MapState } from "./state.ts";

/* Offered on any node that belongs to one, because on an atlas that is the base
   the node is part of; on one base's map no node names a base and the browser's
   own menu is left alone. */
export function baseMenu(s: Pick<MapState, "host">, x: number, y: number, name: string): void {
  const t = s.host.t;
  const items: [string, () => void, string?][] = [[t("menu.open_base", { base: name }), () => { dive({ base: name }, s.host.note); }]];
  if (isLive()){
    items.push([t("menu.open_folder"), () => { void reveal(name, t); }]);
    /* Two different things, and the menu has to say which is which. Closing
       takes the base off this machine until the server is restarted; the
       registry, and the files, are untouched either way (ADR-0006). */
    items.push([t("menu.close"), () => { void act({ do: "close", name }, t); }, t("menu.close_title")]);
    items.push([t("menu.disconnect"), () => { void act({ do: "disconnect", name }, t); }, t("menu.disconnect_title")]);
  }
  showMenu(x, y, items);
}

export function wireBaseMenu(s: Pick<MapState, "dom" | "graph" | "host" | "signal">): void {
  s.dom.svg.addEventListener("contextmenu", (ev) => {
    const nodeEl = (ev.target as Element).closest<SVGGElement>(".node");
    const node = nodeEl && s.graph.by.get(nodeEl.dataset.id!);
    const name = node && (node.note as Partial<AtlasNote>).base;
    if (!name) return;
    ev.preventDefault();
    baseMenu(s, ev.clientX, ev.clientY, name);
  }, { signal: s.signal });
}
