/* The pointer gestures on the map: press, drag, pan, band, two fingers, one
   finger after a tap, a held press, and the corner towed. All of it is wired
   per instance, and the state of a gesture lives in this function's closure:
   not in module variables, which a second map would share.
 *
 * Pointers, not mice. A finger produces no `mousemove` while it drags and no
 * `movementX` at all, so a map wired to the mouse alone does not move on a
 * phone. One set of listeners serves mouse, finger and
 * pen; a separate touch branch would be a second copy of every gesture below,
 * and the two would diverge.
 *
 * One gesture at a time, and `gesture` says which. Every way a gesture ends
 * goes through `finish` or `abandon`, so no field of a gesture outlives it
 * under the next one.
 */
import { dive } from "../../js/dive.ts";
import { hideMenu } from "../../page/menu.ts";
import { baseMenu } from "./basemenu.ts";
import { toWorld, zoomAt } from "./camera.ts";
import { saveLayout } from "./files.ts";
import { placeLabels } from "./labels.ts";
import { miniToWorld } from "./minimap.ts";
import { isBase, position } from "./render.ts";
import { paintSelection } from "./selection.ts";
import type { AtlasNote } from "../../../core/payload.ts";
import type { MapNode } from "../../../core/planes/map.ts";
import type { MapState } from "./state.ts";

/* Where a press started, in screen pixels, and whether the hand has since gone
   past the nudge. */
interface Press { sx: number; sy: number; moved: boolean }
interface Span { gap: number; x: number; y: number }

type Gesture =
  | { kind: "none" }
  /* Shift and a press on a node: the node joins or leaves the selection, and
     the press is neither a drag nor an open. */
  | { kind: "toggle" }
  /* Nodes moved by the hand. `opened` is the node pressed, opened if the hand
     never moves; `px`, `py` are the last point the nodes were moved to. */
  | ({ kind: "drag"; ids: string[]; opened: string; px: number; py: number } & Press)
  /* Shift and a press on empty space: a rectangle that selects, in world units. */
  | ({ kind: "band"; x0: number; y0: number; x1: number; y1: number } & Press)
  /* A press on empty space: the map follows the hand. `x`, `y` hold the press
     less the camera, so the camera is the hand less them. */
  | ({ kind: "pan"; x: number; y: number } & Press)
  /* One finger after a tap: the map scales about the press as the finger
     slides; `py` is the last height it scaled from. */
  | { kind: "stretch"; x: number; y: number; py: number }
  /* Two fingers: the span between them at the last move. */
  | { kind: "pinch"; span: Span }
  /* A press in the corner, held: the camera follows the hand over the minimap. */
  | { kind: "tow" };

type Of<K extends Gesture["kind"]> = Extract<Gesture, { kind: K }>;

const NONE: Gesture = { kind: "none" };

/* The base a node belongs to: an atlas's notes say it, one base's map has none. */
const baseOf = (node: MapNode): string | undefined => (node.note as Partial<AtlasNote>).base;

/* What choosing a node means, by a press or by Enter (keyboard.ts). A collapsed
   base is not a note: it goes into the base, and the cursor said so on hover.
   True when the page leaves for that base. */
export function openNode(s: Pick<MapState, "graph" | "host" | "seen">, id: string): boolean {
  const node = s.graph.by.get(id)!;
  if (isBase(node) && dive(node.note, s.host.note)) return true;
  /* Already in view: the map shows what it was chosen on. */
  s.seen = id;
  s.host.openNote(id);
  return false;
}

/* How far the hand goes before a press becomes a drag. A finger never presses
   without a tremor: without this every tap is a one-pixel drag, so the note
   never opens and the layout is saved for nothing. Measured in screen pixels,
   as the band is, for one reason — on a map fitted at k=0.28 a one-pixel
   tremor measures three world units. */
const NUDGE = 3;
const pastNudge = (press: Press, ev: PointerEvent) =>
  Math.abs(ev.clientX - press.sx) > NUDGE || Math.abs(ev.clientY - press.sy) > NUDGE;

/* Tap, then press and slide: the map scales without the second hand, which on a
 * phone is holding the phone. Nothing about the second press differs from a pan
 * except that it follows a tap, so that is what tells them apart — when it lands
 * and how near.
 *
 * Empty space only. On a node the first tap has already opened the note, and
 * scaling the map behind an opening reader is one press answering two questions.
 */
const AGAIN = 300;   // ms: longer, and the two presses are two gestures
const REACH = 30;    // px: how far a thumb misses its own tap and still means it
/* 100 px of finger for 2.2 times the map: the whole of 0.15…4 is a third of a
   screen, so the gesture reaches both ends without lifting.

   Down brings the map closer — the finger pulls it towards itself. The wheel
   goes the other way on purpose: it has no hand on the glass to pull with, and
   its direction is the one every other application already gave it. */
const RATE = 0.008;

/* A finger has no right button. The same menu comes from holding still: half a
   second without moving past the nudge, and the press stops being a drag. It is
   armed only for what is not a mouse — a mouse already has the button, and a
   held mouse is how a slow hand starts a drag. */
const HOLD = 500;

export function wirePointers(s: MapState): void {
  const { signal } = s;
  const svg = s.dom.svg, bandEl = s.dom.band;
  let gesture: Gesture = NONE;
  let lead: number | null = null;                                   // the pointer that started the gesture
  let tap: { x: number; y: number; t: number } | null = null;       // the tap just released, and where it landed
  let held: ReturnType<typeof setTimeout> | null = null;            // the held press, armed
  const POINTERS = new Map<number, { x: number; y: number }>();     // what is on the glass, by pointerId

  svg.addEventListener("pointerdown", (ev) => {
    /* The left button only. Without this the right button opens a note as well
       as its own menu — every gesture below is written for one button, and
       pointerdown fires for all of them. A finger reports button 0. */
    if (ev.button !== 0){ hideMenu(); return; }
    ev.preventDefault();          // otherwise Shift+drag selects text
    POINTERS.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    /* A second finger converts whatever was going on into a zoom. Keeping the
       first gesture alive underneath means the map is dragged and scaled at once
       by hands that meant one thing. */
    if (POINTERS.size === 2){ abandon(); gesture = { kind: "pinch", span: span() }; return; }
    if (POINTERS.size > 2) return;

    lead = ev.pointerId;
    gesture = pressed(ev);
    if (gesture.kind === "pan") svg.classList.add("panning");
  }, { signal });

  /* The gesture a first press starts, by what it lands on and what came before. */
  function pressed(ev: PointerEvent): Gesture {
    const nodeEl = (ev.target as Element).closest<SVGGElement>(".node");
    const press: Press = { sx: ev.clientX, sy: ev.clientY, moved: false };
    if (nodeEl){
      const id = nodeEl.dataset.id!;
      if (ev.shiftKey){
        s.sel.has(id) ? s.sel.delete(id) : s.sel.add(id);
        paintSelection(s);
        return { kind: "toggle" };
      }
      /* The collapsed base is the handle of its own cluster: dragging it moves
         the base whole. One press therefore carries both meanings — not moved,
         you went in; moved, you moved the base. */
      const node = s.graph.by.get(id)!;
      const ids = isBase(node)
        ? s.graph.nodes.filter((n) => baseOf(n) === baseOf(node)).map((n) => n.id)
        : (s.sel.has(id) ? [...s.sel] : [id]);
      arm(ev, baseOf(node));
      return { kind: "drag", ids, opened: id, px: ev.clientX, py: ev.clientY, ...press };
    }
    if (ev.shiftKey){
      const p = toWorld(s, ev.clientX, ev.clientY);
      return { kind: "band", x0: p.x, y0: p.y, x1: p.x, y1: p.y, ...press };
    }
    if (isAgain(ev)){
      tap = null;
      /* The anchor is the press and stays there for the whole gesture. Following
         the finger would carry the map out from under a hand that asked only for
         scale. */
      return { kind: "stretch", x: ev.clientX, y: ev.clientY, py: ev.clientY };
    }
    return { kind: "pan", x: ev.clientX - s.view.x, y: ev.clientY - s.view.y, ...press };
  }

  window.addEventListener("pointermove", (ev) => {
    if (gesture.kind === "tow"){ steer(ev); return; }
    const p = POINTERS.get(ev.pointerId);
    if (!p) return;
    p.x = ev.clientX; p.y = ev.clientY;
    if (gesture.kind === "pinch"){ squeeze(gesture); return; }
    if (ev.pointerId !== lead) return;
    switch (gesture.kind){
      case "stretch": pull(gesture, ev); return;
      case "drag": moveNodes(gesture, ev); return;
      case "band": stretchBand(gesture, ev); return;
      case "pan": movePan(gesture, ev); return;
    }
  }, { signal });

  /* Cancel counts as up: a call arrives, the system takes the gesture, the finger
     leaves the glass sideways. Left in the state it was in, the map would go on
     being dragged by a hand that is no longer there. */
  for (const kind of ["pointerup", "pointercancel"] as const)
    window.addEventListener(kind, (ev) => {
      POINTERS.delete(ev.pointerId);
      unarm();
      if (gesture.kind === "pinch" && POINTERS.size < 2) gesture = NONE;
      if (POINTERS.size) return;   // a hand still on the glass: nothing has ended
      finish();
    }, { signal });

  /* ---------- the gestures of one hand ---------- */

  function moveNodes(drag: Of<"drag">, ev: PointerEvent){
    if (!drag.moved && !pastNudge(drag, ev)) return;
    drag.moved = true;
    unarm();
    /* The delta runs from the last point, and the last point starts at the
       press: crossing the threshold moves the node by the whole distance the
       hand covered, so it does not trail three pixels behind the finger. */
    const dx = (ev.clientX - drag.px) / s.view.k, dy = (ev.clientY - drag.py) / s.view.k;
    drag.px = ev.clientX; drag.py = ev.clientY;
    for (const id of drag.ids){
      const node = s.graph.by.get(id)!;
      node.x += dx; node.y += dy;
    }
    position(s);
  }

  function stretchBand(band: Of<"band">, ev: PointerEvent){
    const to = toWorld(s, ev.clientX, ev.clientY);
    band.x1 = to.x; band.y1 = to.y;
    if (pastNudge(band, ev)) band.moved = true;
    const x = Math.min(band.x0, band.x1), y = Math.min(band.y0, band.y1);
    const w = Math.abs(band.x1 - band.x0), h = Math.abs(band.y1 - band.y0);
    bandEl.setAttribute("x", String(x * s.view.k + s.view.x));
    bandEl.setAttribute("y", String(y * s.view.k + s.view.y));
    bandEl.setAttribute("width", String(w * s.view.k));
    bandEl.setAttribute("height", String(h * s.view.k));
    bandEl.classList.add("on");
  }

  function movePan(pan: Of<"pan">, ev: PointerEvent){
    if (!pan.moved && !pastNudge(pan, ev)) return;
    pan.moved = true;
    s.view.x = ev.clientX - pan.x; s.view.y = ev.clientY - pan.y; position(s);
  }

  /* The last hand left the glass: the gesture does what it was for. */
  function finish(){
    const ended = gesture;
    gesture = NONE;
    /* The tap a following press may turn into a zoom. Written on every finish, so
       any gesture that is not a bare tap on empty space forgets it. */
    tap = ended.kind === "pan" && !ended.moved ? { x: ended.sx, y: ended.sy, t: performance.now() } : null;
    svg.classList.remove("panning");
    switch (ended.kind){
      case "band":
        /* A band of zero size is a click on empty space, not a selection of a
           group, and clears the selection the way #btn-sel does. */
        if (!ended.moved) s.sel.clear();
        else {
          const x0 = Math.min(ended.x0, ended.x1), x1 = Math.max(ended.x0, ended.x1);
          const y0 = Math.min(ended.y0, ended.y1), y1 = Math.max(ended.y0, ended.y1);
          for (const node of s.graph.nodes)
            if (s.shown.has(node.id) && node.x >= x0 && node.x <= x1 && node.y >= y0 && node.y <= y1)
              s.sel.add(node.id);
        }
        hideBand();
        paintSelection(s);
        return;
      case "pan":
        /* The same without Shift: a press on the background with no drag clears it. */
        if (!ended.moved && s.sel.size){ s.sel.clear(); paintSelection(s); }
        return;
      case "drag":
        if (!ended.moved) openNode(s, ended.opened);
        else { saveLayout(s); placeLabels(s); }
        return;
    }
  }

  /* A gesture cut short by another hand: what it already moved is kept, and
     nothing it would have done on release is done. */
  function abandon(){
    unarm();
    if (gesture.kind === "drag" && gesture.moved){ saveLayout(s); placeLabels(s); }
    gesture = NONE;
    hideBand();
    svg.classList.remove("panning");
  }

  function hideBand(){
    bandEl.classList.remove("on");
    bandEl.setAttribute("width", "0"); bandEl.setAttribute("height", "0");
  }

  /* ---------- zoom by two fingers ---------- */
  /* The span between the two pointers: how far apart they are and where their
     middle is. Both matter — spreading them scales the map, sliding them together
     moves it, and a hand doing one always does a little of the other. */
  function span(): Span {
    const [a, b] = [...POINTERS.values()];
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function squeeze(pinch: Of<"pinch">){
    const now = span();
    if (!pinch.span.gap || !now.gap) return;
    zoomAt(s, pinch.span.x, pinch.span.y, now.gap / pinch.span.gap);
    s.view.x += now.x - pinch.span.x; s.view.y += now.y - pinch.span.y;
    pinch.span = now;
    position(s);
  }

  /* ---------- zoom by one finger ---------- */
  const isAgain = (ev: PointerEvent) =>
    !!tap && performance.now() - tap.t < AGAIN
          && Math.abs(ev.clientX - tap.x) < REACH
          && Math.abs(ev.clientY - tap.y) < REACH;

  function pull(stretch: Of<"stretch">, ev: PointerEvent){
    zoomAt(s, stretch.x, stretch.y, Math.exp((ev.clientY - stretch.py) * RATE));
    stretch.py = ev.clientY;
    position(s);
  }

  /* ---------- the held press ---------- */
  function unarm(){ if (held) clearTimeout(held); held = null; }
  /* Taken down mid-press, the timer would open the menu over whatever stands in
     the slot next. */
  signal.addEventListener("abort", unarm, { once: true });

  function arm(ev: PointerEvent, name: string | undefined){
    if (ev.pointerType === "mouse" || !name) return;
    held = setTimeout(() => {
      held = null;
      gesture = NONE;            // the press is spent on the menu, not on the note
      baseMenu(s, ev.clientX, ev.clientY, name);
    }, HOLD);
  }

  /* And the touch itself, over the map alone. Three separate decisions iOS makes
     from one finger: `touch-action` gives the gesture to the page, `user-select`
     refuses the words, and the callout is the third — reachable only by refusing
     the touch's own default. Everything the map does is wired to pointers, which
     this leaves alone; the reader is not inside the stage, so a note still
     scrolls and is still read. */
  s.dom.stage.addEventListener("touchstart", (ev) => ev.preventDefault(), { passive: false, signal });

  /* ---------- the corner ---------- */
  /* Navigation and nothing else. A press in the corner moves the camera there;
     it does not select, open or drag, because a second map with behaviour of its
     own diverges from the first one.

     Held, it tows: the same press carries a jump and a drag, the way the minimap
     of a strategy game does. */
  function steer(ev: PointerEvent){
    const to = miniToWorld(s, ev.clientX, ev.clientY);
    if (!to) return;
    const r = svg.getBoundingClientRect();
    s.view.x = r.width / 2 - to.x * s.view.k;
    s.view.y = r.height / 2 - to.y * s.view.k;
    position(s);
  }

  s.dom.mini.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();          // as on the map: otherwise a drag selects text
    /* A hand already at work on the map is cut short, as a second finger cuts
       it: one gesture at a time. */
    abandon();
    gesture = { kind: "tow" };
    steer(ev);
  }, { signal });
}
