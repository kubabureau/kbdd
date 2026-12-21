/* The wheel and Safari's own pinch over the map. */
import { zoomAt } from "./camera.ts";
import { position } from "./render.ts";
import type { MapState } from "./state.ts";

/* Safari's own pinch: not in the DOM's types, because no other engine has it. */
interface SafariGesture extends UIEvent { scale: number; clientX: number; clientY: number }

export function wireWheel(s: MapState): void {
  const { signal } = s;
  /* On the window, not on the canvas. The map is under everything else here: the
     bar is translucent and the map shows through it, and the corner is a picture
     of the map. Over either, a person is looking at the map — and listening on the
     canvas alone, the wheel would die on a strip across the whole top of the
     screen with the map visible behind it.

     The reader is the one exception: there the wheel scrolls the note, which is
     the note's own business. */
  /* A trackpad pinch arrives as a wheel with `ctrlKey` — the browser's way of
     saying «this was two fingers, not a scroll» — and its deltas are a tenth the
     size of a wheel notch. Zoomed at the wheel's rate it moves by a percent and
     reads as broken. Told apart, it gets a rate of its own. */
  const WHEEL = { scroll: 0.0015, pinch: 0.01 };

  window.addEventListener("wheel", (ev) => {
    if (s.host.inPanel(ev.target)) return;
    ev.preventDefault();
    zoomAt(s, ev.clientX, ev.clientY,
           Math.exp(-ev.deltaY * (ev.ctrlKey ? WHEEL.pinch : WHEEL.scroll)));
    position(s);
  }, { passive: false, signal });

  /* Safari's own pinch, which is not a touch sequence, is not stopped by
     `touch-action`, and is not the ctrl-wheel above: on that browser two fingers
     spreading produce `gesture*` and nothing else. Unrefused it scales the whole
     application — bar, reader and map together — which is the browser answering,
     with the page, a question that was asked of the map.
   *
   * Refusing is not enough, and refusing alone is worse than doing nothing: the
   * browser's own zoom is taken away and none is put back, so the pinch has no
   * effect at all. Fires nowhere else, so elsewhere this costs nothing.
   *
   * `scale` is measured from the start of the gesture, not from the last event —
   * so the step is the ratio between them, and the anchor is where the fingers
   * landed, held for the whole gesture the way the one-finger stretch holds its
   * press. Following the fingers would carry the map out from under a hand that
   * asked only for scale. */
  let gesture: { scale: number; x: number; y: number } | null = null;

  window.addEventListener("gesturestart", (event) => {
    const ev = event as SafariGesture;
    if (s.host.inPanel(ev.target)) return;
    ev.preventDefault();
    gesture = { scale: ev.scale || 1, x: ev.clientX, y: ev.clientY };
  }, { passive: false, signal });

  window.addEventListener("gesturechange", (event) => {
    const ev = event as SafariGesture;
    if (s.host.inPanel(ev.target)) return;
    ev.preventDefault();
    if (!gesture) return;
    const step = (ev.scale || 1) / gesture.scale;
    gesture.scale = ev.scale || 1;
    if (!Number.isFinite(step) || step <= 0) return;
    zoomAt(s, gesture.x, gesture.y, step);
    position(s);
  }, { passive: false, signal });

  window.addEventListener("gestureend", (ev) => {
    if (!s.host.inPanel(ev.target)) ev.preventDefault();
    gesture = null;
  }, { passive: false, signal });
}
