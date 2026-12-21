/* The reader's state: which notes are open in tabs, which one is
   shown, whether the panel is out and whether its source is being edited —
   and what the reader does: visits, walks, closes, edits, saves.

   A store of its own rather than state the rest of the page reads off the DOM:
   otherwise the keys would read `#reader`'s class to know whether the panel is
   open, and two listeners on the history would hold their order by
   the order their modules load. Next to the host rather than inside
   it: the host is the seam between the page and a plane, and a plane has no
   business with tabs.

   What it touches outside itself comes in through `parts` — the address, the
   disk, the dive — so the rules run in node with stand-ins. */
import type { Place } from "./address.ts";
import type { Host, PageNote } from "./host.ts";

export interface ReaderState {
  readonly tabs: readonly string[];
  readonly active: number;
  readonly open: boolean;
  readonly editing: boolean;
  /* Bumps every time the shown note is to be painted afresh: shown, its tab
     closed onto, read again after a save. The editor is keyed by it, so text
     typed and not saved is dropped at exactly these moments. */
  readonly shown: number;
  /* The place in the shown note a link named, brought into view at this
     showing; null for the note's top. Said with the showing, so the
     next showing without one does not scroll back to it. */
  readonly section: string | null;
}

export interface ReaderParts {
  host: Host;
  here(): Place;
  go(change: Partial<Place>, how: "push" | "replace"): void;
  /* `was` is the text the edit started from (shell/notes.ts admit). The
     answer is the targets of the note's links that are files of the project. */
  write(base: string, path: string, text: string, was: string): Promise<string[]>;
  live(): boolean;
  ownAddress(): string;
  /* What the status says on a page opened from a file, which has nowhere
     to write. */
  idle(): string;
  dive(note: PageNote): boolean;
}

export interface Reader {
  state(): ReaderState;
  subscribe(run: () => void): () => void;
  current(): PageNote | null;
  /* A visit: shown, and written to the address. `section` is a place in the
     note a link named (core/markdown.ts `slug`). */
  open(id: string, focus?: boolean, section?: string): void;
  /* Put where the history already says the reader is: no visit. `null` is
     Back past the first note — the panel closes, the tabs stay. */
  show(id: string | null, focus?: boolean, section?: string): void;
  closeTab(i: number): void;
  closeAll(): void;
  /* Esc: the panel goes, the note stays read. */
  hide(): void;
  edit(on: boolean): void;
  save(text: string): Promise<void>;
}

/* A neighbour's note on the atlas: read here, edited in its own base. Exported
   so the panel's labels ask the very rule the store acts on: written twice,
   the button could say “Edit in base” over a store that edits. */
export const near = (note: PageNote | null): boolean =>
  !!note && "foreign" in note && !!note.foreign && !!note.file;

/* A page of a base this machine connected read-only: no note of it is edited
   here, and the server would refuse the save (ADR-0012). Exported for the same
   reason as `near`: the buttons ask the rule the store acts on. */
export const readOnlyBase = (host: Pick<Host, "payload">): boolean => host.payload.readOnly === true;

export function createReader(parts: ReaderParts): Reader {
  const { host } = parts;
  let state: ReaderState = { tabs: [], active: -1, open: false, editing: false, shown: 0, section: null };
  const listeners = new Set<() => void>();
  /* Nothing changed is nothing to tell: Esc on a panel already put away would
     wake every listener and draw the panel again for nothing. */
  const set = (next: Partial<ReaderState>) => {
    const keys = Object.keys(next) as (keyof ReaderState)[];
    if (keys.every((key) => Object.is(state[key], next[key]))) return;
    state = { ...state, ...next };
    for (const run of listeners) run();
  };
  const current = (): PageNote | null =>
    (state.active >= 0 ? host.note(state.tabs[state.active]) ?? null : null);

  /* Where a note's file is. A note of this page's own base is written to the
     page's address, not to the base it names: the server holds it under the
     registry's word, and `ownAddress()` is that word (ADR-0018). A neighbour's keeps
     its own base. */
  const fileOf = (note: PageNote) => ({
    base: "foreign" in note && note.foreign ? note.base : parts.ownAddress(),
    path: ("file" in note && note.file) || note.path,
  });

  function show(id: string | null, focus?: boolean, section?: string): void {
    if (!id){ host.setReading(null); set({ open: false }); return; }
    const note = host.note(id);
    if (!note) return;
    let at = state.tabs.indexOf(note.path);
    const tabs = at < 0 ? [...state.tabs, note.path] : state.tabs;
    if (at < 0) at = tabs.length - 1;
    host.setReading(note.id);
    set({ tabs, active: at, open: true, editing: false, shown: state.shown + 1, section: section ?? null });
    if (focus !== false) host.focus(note.id);
  }

  function open(id: string, focus?: boolean, section?: string): void {
    const note = host.note(id);
    if (!note) return;
    show(id, focus, section);
    /* The path, not the id: the address names a note the way a cross-base link
       does, or one key would mean two things (ADR-0007). */
    if (parts.here().note === note.path) return;
    parts.go({ note: note.path }, "push");
  }

  /* Closing a tab is not navigating away from it: the entry stays and Back opens
     the note again, as a browser does. Only where the current entry says the
     reader is gets corrected, and that is a replacement. */
  function closeTab(i: number): void {
    const tabs = state.tabs.filter((_, k) => k !== i);
    if (!tabs.length){
      host.setReading(null);
      set({ tabs, active: -1, open: false });
      parts.go({ note: null }, "replace");
      return;
    }
    let active = Math.min(state.active >= i ? state.active - 1 : state.active, tabs.length - 1);
    if (active < 0) active = 0;
    host.setReading(host.note(tabs[active])?.id ?? null);
    /* The source stays open on the note closed onto — unless that
       note is a neighbour's, which is not edited here (ADR-0006). Said here
       rather than by the panel, so what the store says is what is shown. */
    set({ tabs, active, shown: state.shown + 1, section: null,
          editing: state.editing && !near(host.note(tabs[active]) ?? null) });
    parts.go({ note: tabs[active] }, "replace");
  }

  /* The map and the surroundings ask through the host; the note is already in
     front of them, so the camera stays. */
  host.on("open", (id) => open(id, false));
  /* A note read again after a save — this one or another — is painted again. */
  host.on("notes", () => set({ shown: state.shown + 1, section: null }));

  return {
    state: () => state,
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
    current,
    open,
    show,
    closeTab,
    closeAll(){
      host.setReading(null);
      set({ tabs: [], active: -1, open: false });
      parts.go({ note: null }, "replace");
    },
    hide(){ set({ open: false, editing: false }); },
    edit(on){
      /* On a neighbour's note “Edit” goes to its base rather than editing
         a base past its own map (ADR-0006) — and stays shut if the dive had
         nowhere to go: a source whose save is disabled is not an editor. */
      const note = current();
      if (on && readOnlyBase(host)){ host.status(host.t("reader.read_only_title")); return; }
      if (on && near(note)){
        /* A press that changes nothing reads as a fault
           (kb/00-meta/design-language.md): a neighbour whose page this page
           does not know is said, not left to silence. */
        if (!parts.dive(note!)) host.status(host.t("reader.cannot_open_base", { base: (note as { base: string }).base }));
        return;
      }
      set({ editing: on });
    },
    async save(text){
      const note = current();
      if (!note) return;
      if (!parts.live()){ host.status(parts.idle()); return; }
      try {
        const where = fileOf(note);
        const files = await parts.write(where.base, where.path, text, note.body);
        /* Applied here and now rather than waiting for the server to notice the
           file and send the page back to the top of what was just edited. */
        host.updateNote(note.id, text, files);
        set({ editing: false });
        host.status(host.t("reader.saved", { path: where.path }));
      } catch (err){
        host.status(host.t("reader.save_failed", { why: err instanceof Error ? err.message : String(err) }));
      }
    },
  };
}
