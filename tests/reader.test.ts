/* The reader's state, without a browser.
 *
 *     node tests/reader.test.ts
 *
 * Every rule of the reader, one case each:
 * what is a visit and what is not, what the address is told, what the host is
 * told, and what a save does. The host is real; the address, the disk and the
 * dive are stand-ins that write down what they were asked. */
import "./machine-guard.ts";
import { noteLinks } from "../core/links.ts";
import { buildPayload, readNotes } from "../core/spa.ts";
import type { AtlasNote, AtlasPayload, Payload } from "../core/payload.ts";
import type { Place } from "../templates/page/address.ts";
import { createHost } from "../templates/page/host.ts";
import type { PageNote } from "../templates/page/host.ts";
import { createReader } from "../templates/page/reader.ts";
import { sayer } from "../core/words/index.ts";
import type { ReaderParts } from "../templates/page/reader.ts";
import { ok, report } from "./harness.ts";

const TYPES = { known: ["note"], default: "note" };
const PAYLOAD = buildPayload({ id: "t", graphs: [],
  notes: readNotes([
    { path: "a.md", text: "# А\n" },
    { path: "b.md", text: "# Б\n" },
    { path: "c.md", text: "# В\n" },
  ], TYPES, noteLinks),
  base: { types: [{ id: "note", label: "Заметки", color: null }], default: "note", strict: true, knowledge: [], bases: {}, language: "en" },
  layout: { path: "layout.json", text: null } });

/* A neighbour's note on an atlas: read here, written in its own base. */
const OUT: AtlasNote = { id: "left:out", path: "left:out.md", file: "notes/out.md", base: "left", foreign: true,
              title: "Наружу", type: "note", status: null, updated: null, body: "# Наружу\n", links: [], files: [] };
const ATLAS: AtlasPayload = { ...PAYLOAD, ownAddress: "home", notes: [OUT],
                groups: { note: { label: "Заметки", color: null } }, types: TYPES, ownTypes: TYPES };

interface Made {
  payload?: Payload | AtlasPayload;
  live?: boolean;
  write?: ReaderParts["write"];
  dive?: (note: PageNote) => boolean;
}

/* The toolbar and the corner are only handed on by the host, never asked, so
   an empty object stands in for each. */
function made({ payload = PAYLOAD, live = true, write = async () => [], dive = () => false }: Made = {}){
  const status = { textContent: "" as string | null };
  const host = createHost(payload, { toolbar: {} as HTMLElement, corner: {} as HTMLElement, status,
                                     bar: { getBoundingClientRect: () => ({ bottom: 0 }) }, panels: [] });
  const went: string[] = [], focused: string[] = [], read: (string | null)[] = [], dived: string[] = [];
  host.on("focus", (id) => focused.push(id));
  host.on("reading", (id) => read.push(id));
  let at: Place = { note: null, plane: null };
  const reader = createReader({
    host,
    here: () => at,
    go: (change, how) => { went.push(`${change.note ?? null} ${how}`); at = { ...at, ...change }; },
    write, live: () => live, ownAddress: () => "home", idle: () => "тихо",
    dive: (note) => { dived.push(note.id); return dive(note); },
  });
  return { host, reader, status, went, focused, read, dived };
}

{
  const { reader, went, focused, read } = made();
  reader.open("a.md");
  const s = reader.state();
  ok("a visit opens the panel on the note", s.open && s.tabs.join() === "a.md" && s.active === 0);
  ok("and is written to the address as a visit", went.join() === "a.md push", went.join());
  ok("and brings the note into view", focused.join() === "a");
  ok("and the host hears what is read", read.join() === "a");
  reader.open("a.md");
  ok("the same note again is not a second visit", went.length === 1, went.join());
  ok("and not a second change of what is read", read.length === 1, read.join());
  const looked = focused.length;
  reader.open("b.md", false);
  ok("a visit asked without focus moves no camera", focused.length === looked, focused.join());
  ok("a second note is a second tab, and the active one", reader.state().tabs.join() === "a.md,b.md"
     && reader.state().active === 1);
}

{
  const { reader, went } = made();
  reader.show("a.md");
  ok("put there by the history, the note is not a visit", went.length === 0 && reader.state().open);
  reader.show(null);
  ok("Back past the first note closes the panel and keeps the tabs",
     !reader.state().open && reader.state().tabs.join() === "a.md");
}

{
  const { reader, read } = made();
  reader.show("a.md");
  reader.edit(true);
  reader.hide();
  const s = reader.state();
  ok("Esc puts the panel away and leaves the source", !s.open && !s.editing);
  ok("and keeps the note read", read.join() === "a", read.join());
  reader.show("b.md");
  ok("a walk to another note brings the panel back", reader.state().open && reader.current()?.path === "b.md");
}

{
  const { reader, went, read } = made();
  reader.open("a.md"); reader.open("b.md"); reader.open("c.md");
  went.length = 0; read.length = 0;
  reader.closeTab(2);
  ok("closing the active tab shows the one before it", reader.current()?.path === "b.md");
  ok("and corrects the address rather than visiting", went.join() === "b.md replace", went.join());
  ok("and tells the host", read.join() === "b", read.join());
  reader.closeTab(0);
  ok("closing a tab before the active one keeps the note shown", reader.current()?.path === "b.md"
     && reader.state().active === 0, String(reader.state().active));
  reader.closeTab(0);
  const s = reader.state();
  ok("closing the last tab closes the panel", !s.open && s.tabs.length === 0 && s.active === -1);
  ok("and says no note in the address", went.at(-1) === "null replace", went.join());
  ok("and nothing is read", read.at(-1) === null);
}

{
  const { reader, went, read } = made();
  reader.open("a.md"); reader.open("b.md");
  reader.closeAll();
  const s = reader.state();
  ok("✕ closes everything", !s.open && s.tabs.length === 0 && s.active === -1);
  ok("and says no note in the address", went.at(-1) === "null replace" && read.at(-1) === null);
}

{
  const { reader } = made();
  reader.show("a.md");
  const before = reader.state().shown;
  reader.edit(true);
  ok("editing is a state of the reader", reader.state().editing);
  reader.show("b.md");
  ok("another note shown leaves the source", !reader.state().editing);
  ok("and counts as painted again", reader.state().shown > before);
}

{
  const { reader, host, focused } = made();
  host.openNote("b.md");
  ok("asked through the host, the reader opens the note", reader.current()?.path === "b.md");
  ok("without moving the camera: the one asking already shows it", focused.length === 0, focused.join());
}

{
  const writes: string[] = [];
  const { reader, host, status } = made({ write: async (...args) => { writes.push(args.join(" ")); return []; } });
  reader.show("a.md");
  reader.edit(true);
  const shown = reader.state().shown;
  await reader.save("# Новое\n");
  /* Over the text it was opened with: the server refuses the write when the
     file holds something else by now. */
  ok("a save writes the note's own file in this base, over what it opened",
     writes.join() === "home a.md # Новое\n # А\n", writes.join());
  ok("and the page reads it again", host.note("a.md")?.title === "Новое");
  ok("and leaves the source", !reader.state().editing);
  ok("and says where it went", status.textContent === host.t("reader.saved", { path: "a.md" }), status.textContent);
  ok("and paints the note again", reader.state().shown > shown);
}

{
  const { reader, status, host } = made({ write: async () => { throw new Error("нет места"); } });
  reader.show("a.md");
  reader.edit(true);
  await reader.save("# Новое\n");
  ok("a failed save says why", status.textContent === host.t("reader.save_failed", { why: "нет места" }), status.textContent);
  ok("and keeps the source open", reader.state().editing);
}

{
  let wrote = false;
  const { reader, status } = made({ live: false, write: async () => { wrote = true; return []; } });
  reader.show("a.md");
  await reader.save("# Новое\n");
  ok("a page opened from a file writes nothing", !wrote);
  ok("and says its own line", status.textContent === "тихо", status.textContent);
}

{
  const writes: string[] = [];
  const { reader, dived, status, host } = made({ payload: ATLAS, write: async (...args) => { writes.push(args.join(" ")); return []; } });
  reader.show("left:out");
  reader.edit(true);
  ok("a neighbour's note is not edited here: it dives into its base", dived.join() === "left:out"
     && !reader.state().editing, dived.join());
  /* A press that changes nothing reads as a fault (design-language): the dive
     had nowhere to go, and the page says so. */
  ok("and where the dive has nowhere to go, the page says so",
     status.textContent === host.t("reader.cannot_open_base", { base: "left" }), status.textContent);
  await reader.save("# Тут\n");
  ok("and were it saved, it would go to its base and its file", writes.join() === "left notes/out.md # Тут\n # Наружу\n",
     writes.join());
}

/* Closing a tab keeps the source open on the note it closes onto — unless that
   note is a neighbour's, which is not edited here. */
{
  const MINE: AtlasNote = { id: "mine", path: "mine.md", base: "home", title: "Своя", type: "note",
                 status: null, updated: null, body: "# Своя\n", links: [], files: [] };
  const { reader } = made({ payload: { ...ATLAS, notes: [OUT, MINE] } });
  reader.show("left:out");
  reader.show("mine");
  reader.edit(true);
  reader.closeTab(1);
  ok("a tab closed onto a neighbour's note leaves the source", reader.current()?.id === "left:out"
     && !reader.state().editing);
}

{
  const { reader } = made();
  reader.show("a.md"); reader.show("b.md");
  reader.edit(true);
  reader.closeTab(1);
  ok("a tab closed onto a note of this base keeps the source open", reader.state().editing);
}

{
  const { reader, status } = made({ payload: ATLAS, dive: () => true });
  reader.show("left:out");
  reader.edit(true);
  ok("a dive that leaves the page leaves the reader as it was", !reader.state().editing);
  ok("and says nothing: the page is leaving", status.textContent === "", status.textContent);
}

/* Esc on a panel already put away changes nothing, and nothing is told: a
   listener woken for no change draws the panel again for nothing. */
{
  const { reader } = made();
  let heard = 0;
  reader.subscribe(() => { heard++; });
  reader.hide();
  ok("Esc on a closed panel is not news", heard === 0, String(heard));
  reader.show("a.md");
  const after = heard;
  reader.hide();
  reader.hide();
  ok("and the second Esc after the first is not either", heard === after + 1, String(heard - after));
}

{
  const { reader, host } = made();
  let heard = 0;
  reader.subscribe(() => { heard++; });
  reader.show("a.md");
  const shown = reader.state().shown;
  host.updateNote("b", "# Другая\n");
  ok("a note saved elsewhere repaints the reader", reader.state().shown > shown && heard >= 2);
}

/* A link may name a place in its note: the showing carries it, so the
   panel brings that heading into view; the next showing without one does not
   scroll back to it. */
{
  const { reader, went } = made();
  reader.open("a.md", false, "part");
  ok("a visit to a place in a note says which place", reader.state().section === "part");
  ok("and the address still names the note", went.join() === "a.md push", went.join());
  const shown = reader.state().shown;
  reader.open("a.md", false, "part");
  ok("the same place again is shown again, so it comes back into view", reader.state().shown > shown);
  reader.open("b.md");
  ok("a visit with no place names none", reader.state().section === null);
  reader.show("a.md", false, "other");
  ok("and a walk of the history can carry one too", reader.state().section === "other");
}

{
  const { reader, host } = made();
  reader.open("a.md", false, "part");
  host.updateNote("b", "# Другая\n");
  ok("a repaint after a save does not bring the place back into view", reader.state().section === null);
  reader.open("b.md", false, "part");
  reader.closeTab(1);
  ok("nor does the note a closed tab hands over to", reader.state().section === null);
}


/* What the server says of a saved note's links to files of the project
   is what the page knows of them from then on. */
{
  const { reader, host } = made({ write: async () => ["docs/other.md"] });
  reader.show("a.md");
  reader.edit(true);
  await reader.save("# А\n\n[o](docs/other.md)\n");
  ok("a saved note knows the files of the project it now links to",
     JSON.stringify(host.note("a.md")?.files) === JSON.stringify(["docs/other.md"]), JSON.stringify(host.note("a.md")?.files));
  ok("and the page counts them among the files of the project", host.hasFile("docs/other.md") && !host.hasFile("docs/none.md"));
}

/* A base this machine connected read-only (ADR-0012): the store does not open
   its source, whatever asked, and says why; the server would refuse the save. */
{
  const { reader, status } = made({ payload: { ...PAYLOAD, readOnly: true } });
  reader.open("a.md");
  reader.edit(true);
  ok("a note of a read-only base is not opened for editing", !reader.state().editing);
  ok("and the status says why", status.textContent === sayer("en")("reader.read_only_title"), status.textContent);
}

report();
