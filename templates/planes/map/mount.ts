/* The map as a plane: the only file through which the page reaches it, and
   where an instance is made and taken down. Everything
   an instance holds is its MapState; mounting makes one, and taking it down
   aborts every listener it hung and empties every place it drew in. */
import { graphOf, projectMap } from "../../../core/planes/map.ts";
import type { MapEdge, MapModel, MapNode } from "../../../core/planes/map.ts";
import type { PlaneEvents, PlaneHost as Host, Plane } from "../../page/plane.ts";
import { isLive } from "../../js/server.ts";
import { wireBaseMenu } from "./basemenu.ts";
import { fit, focusOn } from "./camera.ts";
import { makeDom, speak } from "./dom.ts";
import { applyDraft } from "./drafts.ts";
import { exportSelection, resetLayout } from "./files.ts";
import { applyFilter } from "./filter.ts";
import { placeLabels } from "./labels.ts";
import { wireKeyboard } from "./keyboard.ts";
import { wirePointers } from "./pointers.ts";
import { draw, position, titleBases } from "./render.ts";
import { clearSel, paintSelection } from "./selection.ts";
import { createState } from "./state.ts";
import type { MapState, View } from "./state.ts";
import { wireWheel } from "./wheel.ts";

interface Running { s: MapState; stop(): void }

/* A subscription to the page that ends with the instance. */
function listen<K extends keyof PlaneEvents>(s: MapState, event: K, run: (value: PlaneEvents[K]) => void): void {
  const off = s.host.on(event, run);
  s.signal.addEventListener("abort", off, { once: true });
}

/* The map's buttons in the page's toolbar. */
function wireTools(s: MapState): void {
  s.dom.fit.onclick = () => fit(s);
  if (s.dom.exportBtn) s.dom.exportBtn.onclick = () => { void exportSelection(s); };
  s.dom.sel.onclick = () => clearSel(s);
  s.dom.reset.onclick = () => { void resetLayout(s); };
}

/* What a map carries from one mount to the next on the same model: the view of
   it, which the domain's model has no business holding. The positions
   need no entry — they are the model's graph. `seen` is the note the map last
   looked at (state.ts), to tell on return whether the reader moved on.

   Looked at, not read when the map went down. A walk of several entries off
   the map moves the reader first, while the map still stands and does not
   follow — and a map that kept what was read then would take the new note for
   one it had seen, and come back looking at the old. */
interface Kept { view: View; sel: Set<string>; seen: string | null }

function start(el: HTMLElement, model: MapModel, host: Host, kept: WeakMap<MapModel, Kept>): Running {
  const life = new AbortController();
  const dom = makeDom(el, host.toolbar, host.corner, host.t, { exportable: isLive() && !model.atlas });
  const s = createState(host, model, life.signal, dom);
  const was = kept.get(model);
  const takeDown = () => {
    life.abort();
    el.replaceChildren();
    for (const t of dom.tools) t.remove();
    dom.mini.remove();
  };
  /* Taken down before the error goes on. The buttons are in the toolbar and the
     picture in the corner from the first line above, and the root's refusal
     empties only the slot: a map that failed halfway would leave its share of
     the page behind, listening, and the next map to stand would add its own
     beside it. */
  try {
    /* The browser's draft is laid once, over the projection. Laid again on a
       return, it would put back what a served page dragged and wrote to the file
       since: there the draft is not rewritten. */
    if (!was) applyDraft(s);
    /* Notes saved while another plane stood here — or before the map was first
       shown: the projection read the payload, which is what was shipped. */
    s.graph = graphOf(host.notes(), model.semantic, model.graph.by);
    if (was){
      Object.assign(s.view, was.view);
      for (const id of was.sel) s.sel.add(id);
    }

    /* What the map does when the page speaks. Redrawing after a save and moving
       the camera to an opened note are the map's answer, not the reader's. */
    listen(s, "notes", () => {
      s.graph = graphOf(s.host.notes(), s.model.semantic, s.graph.by);
      draw(s); applyFilter(s); placeLabels(s);
    });
    listen(s, "filter", () => applyFilter(s));
    listen(s, "focus", (id) => { focusOn(s, id); s.seen = id; });
    /* The buttons' words, the selection's count that is made of one, and the
       collapsed bases' tooltips. */
    listen(s, "lang", () => { speak(s.dom, s.host.t); paintSelection(s); titleBases(s); });

    wirePointers(s); wireKeyboard(s); wireWheel(s); wireBaseMenu(s); wireTools(s);
    window.addEventListener("resize", () => position(s), { signal: s.signal });

    draw(s); applyFilter(s);
    /* What is read now, asked of the host rather than waited for: a plane taken
       down hears nothing, and a map shown for the first time after another
       plane would miss the `focus` of a note read all along. */
    const now = host.reading();
    if (!was){
      fit(s);
      if (now !== null){ focusOn(s, now); s.seen = now; }
    } else {
      /* Back where it stood — unless the reader moved on while the map was away:
         then the map looks at what is read now, as if it had heard the `focus`
         it missed. */
      if (now !== null && now !== was.seen){ focusOn(s, now); s.seen = now; }
      else { position(s); s.seen = was.seen; }
    }
    placeLabels(s);
  } catch (err){ takeDown(); throw err; }
  return {
    s,
    stop(){
      kept.set(model, { view: { ...s.view }, sel: new Set(s.sel), seen: s.seen });
      takeDown();
    },
  };
}

/* What the map lends `window.__kbdd` while it stands: the browser tests' view of
   the running state, by getter, and two levers. Named so the tests are checked
   against what is lent rather than against what they remember of it. */
export interface MapDebug {
  readonly NODES: MapNode[];
  readonly EDGES: MapEdge[];
  readonly SHOWN: Set<string>;
  readonly SEL: Set<string>;
  readonly view: View;
  applyFilter(): void;
  remount(): void;
}

/* A function rather than a constant: the plane remembers sessions by model, and
   a plane's module holds nothing at load (purity.test). `planes.ts` makes it
   once for the page. */
export function mapPlane(): Plane<MapModel> {
  const kept = new WeakMap<MapModel, Kept>();
  return {
    id: "map",
    label: (t) => t("plane.map"),
    hint: (t) => t("plane.map_hint"),
    project: projectMap,
    mount(el, model, host){
      let run = start(el, model, host, kept);
      return {
        unmount(){ run.stop(); },
        escape(){ if (!run.s.sel.size) return false; clearSel(run.s); return true; },
        /* What is shown, and only that — the rule the band keeps, for the same
           reason and a heavier one: the selection is what a snapshot carries off the
           machine (ADR-0018), and a node the filter hid would carry a note nobody
           saw go. Replaced rather than added to, so «all» means the nodes on the
           screen and the counter reads the number the filter reads. */
        selectAll(){
          run.s.sel.clear();
          for (const id of run.s.shown) run.s.sel.add(id);
          paintSelection(run.s);
        },
        /* Getters, not values: the graph is replaced on every save and the whole
           state on a remount, and by value they would stay here as taken. */
        debug: {
          get NODES(){ return run.s.graph.nodes; },
          get EDGES(){ return run.s.graph.edges; },
          get SHOWN(){ return run.s.shown; },
          get SEL(){ return run.s.sel; },
          get view(){ return run.s.view; },
          applyFilter: () => applyFilter(run.s),
          /* Down and up again on the same model, as a switch of planes does. */
          remount(){ run.stop(); run = start(el, model, host, kept); },
        } satisfies MapDebug,
      };
    },
  };
}
