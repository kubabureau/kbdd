/* The page's own rules over presses and selection. They are about the
   page — its menu, its fields, its reader — and not about the map: in the map's
   event wiring they would go away with the map when another plane stands. */
import { hideMenu } from "./menu.ts";
import type { Host } from "./host.ts";
import type { Mounted } from "./plane.ts";

/* Where typed keys go. A key pressed in a field is the field's — its own
   select-all, its own slash — and the page's shortcuts stand aside. Two sides
   ask it, these guards and the page's keys, and it lives with the guards. */
export const isField = (el: EventTarget | null): boolean =>
  el instanceof Element && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");

export function wireGuards(host: Host, plane: () => Mounted, slot: HTMLElement){
  window.addEventListener("pointerdown", (ev) => {
    if (!(ev.target as Element | null)?.closest?.("#menu")) hideMenu();
  }, true);

  /* A press outside the field leaves the field. The browser does that itself, as
     part of the press's default — and the map and the corner refuse their presses
     that default (Shift+drag would select text). Refused, the focus would stay in
     the search: the query typed, the map clicked, and the next Cmd+A would select
     the query rather than the nodes it found.
   *
   * Outside it only. A press inside the field is the field's; blurred and focused
   * again by the browser a moment later, a phone's keyboard would drop and come
   * back under the finger that was only moving the caret. */
  window.addEventListener("pointerdown", (ev) => {
    const el = document.activeElement as HTMLElement | null;
    if (isField(el) && !el!.contains(ev.target as Node)) el!.blur();
  }, true);

  /* Selection belongs to the reader, and the browser is told so before it starts
     one rather than left to be undone after. CSS refuses the words; this refuses
     the act, which is what iOS asks about when a press stays put.
   *
   * And to a field, which is not in the reader but has text of its own. The
   * search field's select-all starts its selection on the field; refused here
   * along with the map's, Cmd+A in the search would select nothing.
   *
   * And to the plane that stands, when it says its words may be selected: the
   * rule is there for the map's gestures, and the surroundings have none. Asked
   * of the plane standing now, as the keys ask it. */
  window.addEventListener("selectstart", (ev) => {
    if (host.inPanel(ev.target) || isField(ev.target)) return;
    if (plane().selectable && slot.contains(ev.target as Node)) return;
    ev.preventDefault();
  }, { passive: false });
}
