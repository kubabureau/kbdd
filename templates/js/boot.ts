/* The page's entry: it reads the payload, sets the language, tells the markdown
   parser about the base, mounts the root with the planes and the chrome, and
   wires the keys, the guards and the browser's history. */
/* Set by the bundler (assemble.ts): true only in a build for the browser tests. */
declare const __KBDD_TEST_HOOKS__: boolean;
import { payload } from "./payload.ts";
import { chrome } from "../page/chrome.tsx";
import { configureMarkdown, md, sectionAsked } from "./markdown.ts";
import { drawDiagram, layoutGraph } from "../page/diagram.tsx";
import { statusLine } from "./server.ts";
import { LANG_KEY, host, reader, status } from "../page/page.ts";
import { PLANES } from "../page/planes.ts";
import { mountRoot, rendered } from "../page/root.tsx";
import { wireKeys } from "../page/keys.ts";
import { wireGuards } from "../page/guards.ts";
import { arrived, settle, walked } from "../page/address.ts";
import { frame } from "../page/frame.ts";
import { lend } from "../page/lend.ts";
import { keep } from "./prefs.ts";

/* The payload, read once here: boot is the entry, and reads the page on load by
   right. */
const DATA = payload();

/* The language the page opens in is the host's from the start: the
   person's kept choice or the base's declaration (host.ts, `startingLang`). Said
   in `<html lang>` before the root mounts, and kept on every switch. */
document.documentElement.lang = host.lang();
host.on("lang", (lang) => {
  document.documentElement.lang = lang;
  keep(LANG_KEY, lang);
  /* The line that says which mode the page is in is said once, as a plane
     stands; if it is still what the status shows, say it again in the new
     language. Any other status is a message of its moment and stays. */
  if (status.textContent === idleLine) status.textContent = idleLine = statusLine(host.t);
});
/* The idle line as the root last said it (see `idle` below). */
let idleLine = "";

/* ============================ boot ============================ */
/* The markdown parser knows nothing about the base on its own — here it is told
   where to look for a note and for a diagram. */
/* The files of the project the notes link to, outside the knowledge: asked of
   the host, which a save keeps current. */
configureMarkdown({ hasNote: (path: string) => !!host.note(path), hasFile: (path: string) => host.hasFile(path),
                    graph: (id: string) => DATA.graphs[id],
                    bases: DATA.bases ?? {}, snapshot: !!DATA.snapshot, filesAt: DATA.filesAt ?? null });

/* The plane the address asks for, if the page has it. */
const asked = arrived();
const known = (id: string) => PLANES.some((p) => p.id === id);
const first = asked.plane && known(asked.plane) ? asked.plane : PLANES[0].id;

/* The only thing the application publishes outward. Everything else stays
   inside the modules, so no top-level function becomes a property of window.

   TABS and ACTIVE are handed over by getters, not by value: they are the
   reader's store's, whose state is replaced on every change, and by
   value they would stay here as taken at load time. The plane's share —
   the map's nodes, edges, selection and camera — is lent by the plane that
   stands, with its getters intact, and taken back when it goes. Made before the
   plane mounts, so there is somewhere to lend it. */
const exposed = {
  DATA, layoutGraph,
  md: (src: string, base: string) => md(src, base, host.t),
  open: (id: string, focus?: boolean, section?: string) => reader.open(id, focus, section),
  close: (i: number) => reader.closeTab(i),
  drawDiagram: (el: HTMLElement, id: string) => drawDiagram(el, DATA.graphs[id], (to) => reader.open(to)),
  get TABS(){ return reader.state().tabs; },
  get ACTIVE(){ return reader.state().active; },
  get READING(){ return host.reading(); },
  get renders(){ return rendered(); },
  get plane(){ return planes.plane(); },
};
/* The page's half of what the browser tests read, named for them; a plane's
   half is the plane's to name. */
export type Exposed = typeof exposed;
/* Published only in a build for the browser tests (assemble.ts); in any
   other build the constant is false and esbuild drops this and what only it
   uses. */
if (__KBDD_TEST_HOOKS__) (window as unknown as { __kbdd: Exposed }).__kbdd = exposed;
let lent: string[] = [];

/* Standing before the address is read below, so the line about a plane the page
   has not is said after the root's own (root.tsx). `?note=` does not focus the
   map here: the map asks what is read. */
const planes = mountRoot(frame("root"), { planes: PLANES, host, slot: frame("plane"),
                                          switcher: frame("planes"), hint: frame("hint"),
                                          first, stood: (_id, mounted) => { if (__KBDD_TEST_HOOKS__) lent = lend(exposed, lent, mounted.debug); },
                                          /* Which mode the page is in. Not written
                                             on every note opened: on the map it
                                             would sit there describing a panel
                                             that may be closed. Said by the root
                                             as each plane stands,
                                             before it mounts: a plane that fails to
                                             stand says so in the same line. */
                                          idle: () => (idleLine = statusLine(host.t)),
                                          /* Everything around the plane — the bar,
                                             the foot, the menu, the reader — drawn
                                             by the same root into the frame
                                             base.html keeps. */
                                          chrome: chrome({ status, host, reader, frames: {
                                            status: frame("status"), reader: frame("reader"), bar: frame("bar"), sub: frame("sub"),
                                            nav: frame("nav"), search: frame("search"), chips: frame("chips"),
                                            theme: frame("theme") } }) });
wireKeys(() => planes.active(), reader);
wireGuards(host, () => planes.active(), frame("plane"));
if (asked.plane && !known(asked.plane))
  host.status(host.t("plane.unknown", { asked: asked.plane, shown: PLANES[0].label(host.t) }));

/* The browser walked its own stack, which includes the part of it the page put
   there. Both halves of the entry are shown, not opened or chosen — this is not
   a new visit. An entry that names no plane is the default plane.
 *
 * One listener, because the order is the rule: the note first, so the plane
 * that stands up looks at what is read now — a map returning to another note
 * than it left turns to it. A listener of the reader's own would make the order
 * the order the modules happen to load in. */
addEventListener("popstate", (event) => {
  const to = walked(event.state);
  reader.show(to.note, false);
  planes.show(to.plane && known(to.plane) ? to.plane : PLANES[0].id);
});

/* The server says the notes changed on disk (shell/serve/watch.ts). A reload in
   the middle of an edit would take the text being written with it, so the page
   says what happened and reloads when the edit ends; a save made meanwhile is
   refused if the change was to that very note (shell/notes.ts). */
let heard = false;
addEventListener("kbdd:changed", (event) => {
  if (!reader.state().editing) return;
  event.preventDefault();
  if (!heard) host.status(host.t("reader.changed_on_disk"));
  heard = true;
});
reader.subscribe(() => { if (heard && !reader.state().editing) location.reload(); });

/* Arrived from an atlas, at a note of this base. The address carries which one,
   because going in is a page load and nothing survives it but the address
   (ADR-0006). */
const wanted = asked.note && host.note(asked.note) ? asked.note : null;
if (wanted){
  /* And at a place in it, when the address names one: a link to a section,
     copied or opened in a new tab. */
  reader.show(wanted, true, sectionAsked(location.hash));
  if (new URLSearchParams(location.search).get("edit") === "1") reader.edit(true);
}
/* The entry the page booted on gets its state, and keeps its address (address.ts). */
settle({ note: wanted, plane: first === PLANES[0].id ? null : first });
