/* The page's host: the one seam between the page and a plane.
 *
 * The reader, the bar and the map do not import each other; what they share
 * passes through here: the notes, the filter, «open this», «show this». A plain
 * object rather than a React context, because a plane is not React (the map is
 * an island), and the host is what a plane is handed. And typed events rather
 * than `CustomEvent` names, which no compiler checks. Not Redux: two fields of
 * shared state do not pay for its ritual. Reconsider Redux if the page gets
 * undo, which needs a history of the shared state. */
import { noteLinks } from "../../core/links.ts";
import type { AtlasNote, AtlasPayload, Group, Note, Payload } from "../../core/payload.ts";
import { indexOf } from "../../core/plane.ts";
import type { Filter } from "../../core/plane.ts";
import { rereadNote } from "../../core/spa.ts";
import { createLang, sayer, startingLang, wordsFor } from "../../core/words/index.ts";
import type { Lang, LangStore, Say } from "../../core/words/index.ts";

export type PageNote = Note | AtlasNote;

export interface HostEvents {
  notes: void;       // a note was saved: planes rebuild what they derive, the reader paints it again
  filter: Filter;    // the query changed: planes apply it
  open: string;      // somebody asked to open a note: the reader does
  /* Somebody asked to bring a note into view: the map moves its camera. Not
     «the reader shows a note»: it is not sent when the map opened the note
     itself, on Back, or on a tab — that is `reading`. */
  focus: string;
  reading: string | null;   // the reader shows another note, or none
  lang: Lang;               // the page speaks another language: every part that shows words says them again
}

export interface Host {
  readonly payload: Payload | AtlasPayload;
  notes(): readonly PageNote[];
  note(idOrPath: string): PageNote | undefined;
  /* `files` is what the server said of the saved note's links to files of the
     project; left out, the note keeps the ones it had. */
  updateNote(id: string, text: string, files?: readonly string[]): void;
  /* A file of the project outside the knowledge that a note links to: what the
     build sorted, and what a save told since. */
  hasFile(path: string): boolean;
  /* The type chips: the payload's at first, and a type a save brings in joins
     them. */
  groups(): Readonly<Record<string, Group>>;
  filter(): Filter;
  setFilter(next: Filter): void;
  openNote(id: string): void;
  focus(id: string): void;
  /* The note the reader shows: its tab, whether or not the panel is open — Esc
     hides the panel and the address keeps the note. The reader says
     so on every change; a plane that follows it reads this when it draws. */
  reading(): string | null;
  setReading(id: string | null): void;
  status(text: string): void;
  /* The interface language, and its words: the page's one
     language store (core/words). `lang()`, `t` and `setLang` are the store's
     own, named here because nearly every part reads them; `interfaceLanguage` is the
     store itself, for the React parts that draw again on a switch and for the
     switch (templates/page/words.tsx). `t` is one function for the page's life
     and always speaks the current language, so a part may hold it; what it must
     do on `lang` is draw again. Keeping the choice is the page's entry's
     (page.ts, boot.ts). */
  readonly interfaceLanguage: LangStore;
  lang(): Lang;
  readonly t: Say;
  /* The words in the base language, whatever the person chose.
     For text the page writes into the base's files (the layout file's note):
     it belongs to the base, and a person's switch must not change what the
     next person to read the file finds there (ADR-0019). */
  readonly tBase: Say;
  setLang(next: Lang): void;
  readonly toolbar: HTMLElement;
  /* The page's corner, where a plane may keep a picture of itself. Where the
     corner stands and how it steps aside for the reader is the page's CSS. */
  readonly corner: HTMLElement;
  /* How far down the page's bar reaches: a plane fitting itself to the screen
     leaves that strip alone, because the bar takes the clicks there. */
  inset(): number;
  /* Whether an event landed in a panel of the page that keeps its gestures —
     the reader, where the wheel scrolls the note.

     Asked of a node rather than of an element. `selectstart` names the text
     node it is about, and a text node has no `closest`: an optional call such
     as `ev.target.closest?.("#reader")` would answer `undefined`, which reads
     as «not in the reader», and refuse every selection in the panel before it
     begins. `contains` asks the panel instead, and a text node answers like
     any other. */
  inPanel(target: EventTarget | null): boolean;
  on<K extends keyof HostEvents>(event: K, run: (value: HostEvents[K]) => void): () => void;
}

/* What a plane is handed of the host: what planes read, ask and write, and not
   the page's own writers. Saving a note is the reader's, the filter is the
   bar's, which note is read is the reader's again — a plane that set it would
   have the reader showing a note it never opened. And `open` is the page's word
   to the reader; no plane listens to it. Narrowed by type only: the
   page hands its one host, and a plane cannot name what it was not given.
   Widened by need — a member joins when a plane has a use for it, not before,
   because what a plane may touch is what the contract has to keep. `lang`
   is here for the map's export, which cuts a snapshot in the language the page
   speaks. */
export type PlaneEvents = Pick<HostEvents, "notes" | "filter" | "focus" | "reading" | "lang">;

export interface PlaneHost extends Pick<Host, "notes" | "note" | "groups" | "filter" | "reading" | "openNote"
                                           | "status" | "toolbar" | "corner" | "inset" | "inPanel"
                                           | "t" | "tBase" | "lang"> {
  on<K extends keyof PlaneEvents>(event: K, run: (value: PlaneEvents[K]) => void): () => void;
}

/* The pieces of the page the host writes to or asks about, handed in so a test
   can pass stand-ins. */
export interface HostParts {
  toolbar: HTMLElement;
  corner: HTMLElement;
  status: { textContent: string | null };
  bar: { getBoundingClientRect(): { bottom: number } };
  panels: readonly { contains(node: Node | null): boolean }[];
}

/* `kept` is the person's kept choice of language for this page, if any; the
   host starts from it or from the payload's declaration by the one rule
   (`startingLang`). */
export function createHost(payload: Payload | AtlasPayload, parts: HostParts, kept?: unknown): Host {
  /* The page's own copy: saving changes it, and the payload is what was shipped. */
  const notes: PageNote[] = payload.notes.slice();
  /* Rebuilt after a save, so the index never depends on what a save keeps. */
  let index = indexOf(notes);
  const reindex = () => { index = indexOf(notes); };

  /* Kept here rather than read off the payload, because a save can bring a type
     no note carried when the page was built. Without a chip it has no way on,
     and the filter shows only what a chip switched on — so the saved note would
     leave the map until a reload. Hiding only what was switched off instead
     would leave a note that no chip can hide, the «leave only this one» click
     included.

     The new chip is named by the type itself: the payload carries the labels of
     the types that occur and only the ids of the rest, so a declared label
     arrives with the next build. A chip whose last note moved away stays until
     then too. */
  const groups: Record<string, Group> = { ...payload.groups };
  let filter: Filter = { text: "", types: new Set(Object.keys(groups)), bases: true };
  let reading: string | null = null;
  const listeners = new Map<keyof HostEvents, Set<(value: unknown) => void>>();
  const emit = <K extends keyof HostEvents>(event: K, value: HostEvents[K]) => {
    for (const run of listeners.get(event) ?? []) run(value);
  };

  const interfaceLanguage = createLang(startingLang(kept, payload.language));
  /* The declaration alone, with no person's choice in it: the base's words. */
  const tBase = sayer(wordsFor(payload.language));
  interfaceLanguage.subscribe(() => { emit("lang", interfaceLanguage.lang()); });

  return {
    payload,
    toolbar: parts.toolbar,
    notes: () => notes,
    note: (key) => index.get(key),
    updateNote(id, text, files){
      const note = notes.find((n) => n.id === id);
      if (!note) return;
      /* In place: the map's nodes hold these very objects, and a copy would
         leave them drawing the text from before the save. */
      /* Only a note of the base you stand in is saved here, and it is read by
         that base's vocabulary, not the atlas's. */
      const types = "ownTypes" in payload ? payload.ownTypes : payload.types;
      Object.assign(note, rereadNote(note, text, types, noteLinks,
                                     ("file" in note && note.file) || note.path));
      if (files) note.files = [...files];
      reindex();
      const fresh = !(note.type in groups) ? note.type : null;
      if (fresh !== null){
        groups[fresh] = { label: fresh, color: null };
        filter = { ...filter, types: new Set([...filter.types, fresh]) };
      }
      /* The notes first: a plane rebuilds from them, and the filter that follows
         is applied to what it rebuilt. */
      emit("notes", undefined);
      if (fresh !== null) emit("filter", filter);
    },
    hasFile: (path) => notes.some((n) => n.files.includes(path)),
    groups: () => groups,
    filter: () => filter,
    setFilter(next){ filter = next; emit("filter", next); },
    openNote(id){ emit("open", id); },
    focus(id){ emit("focus", id); },
    reading: () => reading,
    setReading(id){
      if (id === reading) return;
      reading = id;
      emit("reading", id);
    },
    status(text){ parts.status.textContent = text; },
    interfaceLanguage,
    lang: interfaceLanguage.lang,
    t: interfaceLanguage.t,
    tBase,
    setLang: interfaceLanguage.set,
    corner: parts.corner,
    inset: () => parts.bar.getBoundingClientRect().bottom,
    inPanel(target){
      if (!target || typeof (target as Node).nodeType !== "number") return false;
      return parts.panels.some((p) => p.contains(target as Node));
    },
    on(event, run){
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set);
      const held = run as (value: unknown) => void;
      set.add(held);
      return () => { set.delete(held); };
    },
  };
}
