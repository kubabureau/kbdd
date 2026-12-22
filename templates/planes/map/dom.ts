/* The map's markup, made by the map. Not in the page's template:
   there the island would have to find it when the bundle loads, and a second
   plane would find the map's buttons in its toolbar. The ids are
   the ones the stylesheet and the browser tests read: global, and honest while
   there is one map on a page. */
import type { Say } from "../../../core/words/index.ts";
import type { MapDom } from "./state.ts";

/* The SVG namespace. Here, because the map is its only user. */
export const NS = "http://www.w3.org/2000/svg";

const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, id?: string): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(NS, tag) as SVGElementTagNameMap[K];
  if (id) el.id = id;
  return el;
};

/* A rectangle that starts as nothing: the band and the corner's frame are
   sized as they are used. */
const emptyRect = (id: string): SVGRectElement => {
  const r = svgEl("rect", id);
  for (const k of ["x", "y", "width", "height"]) r.setAttribute(k, "0");
  return r;
};

const button = (id: string): HTMLButtonElement => {
  const b = document.createElement("button");
  b.className = "tbtn"; b.id = id;
  return b;
};

/* The words on the toolbar's buttons. Said again on a change of language; the
   selection button's text holds a count and is painted by selection.ts. */
export function speak(dom: Pick<MapDom, "exportBtn" | "fit" | "reset" | "nodes">, t: Say): void {
  dom.nodes.setAttribute("aria-label", t("map.nodes"));
  if (dom.exportBtn){ dom.exportBtn.textContent = t("map.export"); dom.exportBtn.title = t("map.export_title"); }
  dom.fit.textContent = t("map.fit"); dom.fit.title = t("map.fit_title");
  dom.reset.textContent = t("map.layout"); dom.reset.title = t("map.layout_title");
}

/* `exportable`: the export is a page of one base, taken from the server
   (ADR-0018). A page opened from a file has no server to ask, and the atlas
   holds several bases — it names its own base out loud, a base's own map does not.
   Not made at all rather than made and removed: a button that can never work
   is a question with no answer. */
export function makeDom(el: HTMLElement, toolbar: HTMLElement, corner: HTMLElement,
                        t: Say, { exportable }: { exportable: boolean }): MapDom {
  const stage = document.createElement("div"); stage.id = "stage";
  const svg = svgEl("svg", "svg");
  const glows = svgEl("defs", "glows");
  const scene = svgEl("g", "scene");
  const hulls = svgEl("g", "hulls"), edges = svgEl("g", "edges"), nodes = svgEl("g", "nodes");
  const band = emptyRect("band");
  /* The nodes are a list the keys walk and select in (keyboard.ts). */
  nodes.setAttribute("role", "listbox");
  nodes.setAttribute("aria-multiselectable", "true");
  scene.append(hulls, edges, nodes);
  svg.append(glows, scene, band);
  /* Nothing to see: the stylesheet makes it as wide as the page's
     `--plane-free-right`, the room the reader takes at the edge, and the fit
     reads that width. A custom property is a formula until something is laid
     out by it, so the map lays out this. */
  const taken = document.createElement("div"); taken.id = "stage-free";
  stage.append(svg, taken);
  el.appendChild(stage);

  const mini = svgEl("svg", "mini");
  mini.setAttribute("aria-hidden", "true");
  const minidots = svgEl("g", "minidots");
  const miniframe = emptyRect("miniframe");
  mini.append(minidots, miniframe);
  corner.appendChild(mini);

  const count = document.createElement("span"); count.id = "count";
  const sel = button("btn-sel"); sel.hidden = true;
  const exportBtn = exportable ? button("btn-export") : null;
  if (exportBtn) exportBtn.hidden = true;
  const fit = button("btn-fit");
  const reset = button("btn-reset");
  speak({ exportBtn, fit, reset, nodes }, t);
  const tools: HTMLElement[] = [count, sel, ...(exportBtn ? [exportBtn] : []), fit, reset];
  toolbar.append(...tools);

  return { stage, svg, taken, scene, glows, hulls, edges, nodes, band, mini, minidots, miniframe,
           count, sel, exportBtn, fit, reset, tools };
}
