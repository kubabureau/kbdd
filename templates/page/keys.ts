/* The page's keys. One handler, because Esc walks a chain — the menu, then the
   plane's own state, then the reader — and the order is the rule; split across
   two handlers it would hold only by the order they were registered in. The
   plane answers the page's questions rather than listening itself, and the
   page asks the plane that stands now — not the one mounted at boot. */
import type { Mounted } from "./plane.ts";
import type { Reader } from "./reader.ts";
import { isField } from "./guards.ts";
import { hideMenu, menu } from "./menu.ts";

/* Either modifier, on every platform. Asking which one the platform means would
 * take `navigator.platform`, which is deprecated, or `userAgentData`, which only
 * Chromium has — and a test on any one machine would walk only its own branch.
 * What the extra key costs is small: Ctrl+A on a Mac means «start of the line»
 * inside a field, and in a field this does not answer at all; Win+A is taken by
 * the system on Windows and mostly never reaches the page elsewhere either.
 *
 * The letter decides where the layout has one; the key under it only where it
 * has none. A Russian layout can report «ф» for that key, and asking for the
 * letter alone would hand Cmd+A back to the browser there. AZERTY has its A
 * where QWERTY has Q, so asking for the key alone would take Ctrl+Q for it. */
const isSelectAll = (ev: KeyboardEvent) => (ev.metaKey || ev.ctrlKey)
  && (/^[a-z]$/i.test(ev.key) ? ev.key.toLowerCase() === "a" : ev.code === "KeyA");

export function wireKeys(plane: () => Mounted, reader: Reader){
  const $ = (id: string) => document.getElementById(id);
  window.addEventListener("keydown", (ev) => {
    if (isSelectAll(ev)){
      if (isField(document.activeElement)) return;   // the field's own, left to it
      ev.preventDefault();
      if (reader.state().open){
        /* The note, not the page. The browser's own select-all is about the whole
           document: Chromium asks the guard on `selectstart` and ends up selecting
           nothing, and where it is not refused it takes the bar and the map's
           labels along with the note. So the range is set by hand over what the
           reader is showing. Editing, that is the source: a range over the hidden
           note would select what nobody can see.
           The plane is left as it was either way: the keys were aimed at the text
           in front of the person, not at the map behind it. */
        const edit = $("edit") as HTMLTextAreaElement | null;
        if (reader.state().editing){ edit?.focus(); edit?.select(); }
        else { const body = $("body"); if (body) getSelection()?.selectAllChildren(body); }
        return;
      }
      plane().selectAll?.();
      return;
    }
    if (ev.key === "Escape"){
      /* An open menu takes the first Esc. Asked of the menu's store: a page
         whose #menu is missing or hidden still has an answer. */
      if (menu.state()){ hideMenu(); return; }
      if (plane().escape?.()) return;
      /* Asked of the store, not of #reader's class: what the page knows about
         the reader is the reader's. */
      reader.hide();
    }
    if (ev.key === "/" && !isField(document.activeElement)){
      ev.preventDefault(); ($("q") as HTMLInputElement | null)?.focus();
    }
  });
}
