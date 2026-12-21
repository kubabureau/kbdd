/* The reader drawn: tabs, the head, the note, the source. Everything
   it shows comes from the reader's store; everything it does is the store's.

   The one named place on the page outside the map where the DOM is written by
   hand: CSS is built on `#reader.open`,
   `body.editing`, `body.place-*` and `--reader-scale` on <html>; a portal
   cannot set a class on its container, and the panel cannot leave the frame —
   `#reader.open ~ #corner` needs it a sibling of the corner. So the frame's
   classes and the variable are set here, in layout effects, from state alone. */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import type { Host } from "./host.ts";
import { NoteBody } from "./note.tsx";
import { STANDS, chooseStand, otherStand, rememberedStand } from "./place.ts";
import type { Stand } from "./place.ts";
import { near, readOnlyBase } from "./reader.ts";
import type { Reader } from "./reader.ts";
import { Region } from "./region.tsx";
import { STEPS, keepScale, rememberedScale, stepScale } from "./textsize.ts";

function TextSize({ t }: { t: Host["t"] }){
  const [scale, setScale] = useState(rememberedScale);
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--reader-scale", String(scale));
  }, [scale]);
  const at = STEPS.indexOf(scale);
  const now = t("reader.scale_now", { percent: Math.round(scale * 100) });
  const step = (by: number) => { const next = stepScale(scale, by); keepScale(next); setScale(next); };
  /* At an end the button refuses rather than doing nothing: a press with no
     effect reads as a fault (kb/00-meta/design-language.md). */
  return <>
    <button type="button" className="tbtn" id="btn-smaller" aria-label={t("reader.smaller")} title={`${t("reader.smaller")} — ${now}`}
            disabled={at === 0} onClick={() => step(-1)}>{"A−"}</button>
    <button type="button" className="tbtn" id="btn-larger" aria-label={t("reader.larger")} title={`${t("reader.larger")} — ${now}`}
            disabled={at === STEPS.length - 1} onClick={() => step(1)}>{"A+"}</button>
  </>;
}

function PlaceButton({ base, t }: { base: string; t: Host["t"] }){
  const [stand, setStand] = useState<Stand>(() => rememberedStand(base));
  useLayoutEffect(() => {
    for (const id of STANDS) document.body.classList.toggle(`place-${id}`, id === stand);
  }, [stand]);
  const next = otherStand(stand);
  /* The button says where the reader will go, not where it is: an offer, with
     the state on aria-pressed for whoever is not reading the label. */
  return <button type="button" className="tbtn" id="btn-place" title={t("reader.place_there")}
                 aria-pressed={stand === "centre"}
                 onClick={() => { chooseStand(base, next); setStand(next); }}>
    {t(`place.${next}`)}
  </button>;
}

/* One tab: the name is the tab, the cross a button beside it, not inside it — a
   tab holds no control of its own (WAI-ARIA tabs pattern). Only the tab that
   is shown, and its cross, stand in the Tab order; the arrows reach the rest. */
function Tab({ path, on, i, reader, host, close }: {
  path: string; on: boolean; i: number; reader: Reader; host: Host; close(i: number): void;
}){
  const note = host.note(path);
  return <div className={"tab" + (on ? " on" : "")} role="presentation"
              onMouseDown={(ev) => { if (ev.button === 1) ev.preventDefault(); }}
              onAuxClick={(ev) => { if (ev.button !== 1) return; ev.preventDefault(); ev.stopPropagation(); reader.closeTab(i); }}>
    {/* Switching to a tab is a visit like any other. */}
    <button type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1}
            onClick={() => reader.open(path, false)}>{note ? note.title : path}</button>
    <button type="button" className="x" tabIndex={on ? 0 : -1} aria-label={host.t("reader.close_tab")}
            title={host.t("reader.close_tab")}
            onClick={(ev) => { ev.stopPropagation(); close(i); }}>×</button>
  </div>;
}

/* The arrows move the focus and do not show: showing a tab is a visit, and
   arrows walked across three tabs would leave three entries in the history.
   Enter and Space show it, as a button does. Delete closes the focused tab. A
   tab closed from the keyboard hands the focus to the tab shown next, or it
   would fall out of the panel with the button that held it. */
function Tabs({ reader, host, tabs, active }: { reader: Reader; host: Host; tabs: readonly string[]; active: number }){
  const list = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    list.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus();
  });
  const close = (i: number) => { refocus.current = true; reader.closeTab(i); };
  const onKeyDown = (ev: KeyboardEvent) => {
    const all = [...list.current!.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = all.indexOf(ev.target as HTMLElement);
    if (at < 0) return;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: all.length - 1 }[ev.key];
    if (to !== undefined){
      ev.preventDefault();
      all[(to + all.length) % all.length].focus();
    } else if (ev.key === "Delete"){
      ev.preventDefault();
      close(at);
    }
  };
  return <div id="tabs" role="tablist" aria-label={host.t("reader.tabs")} ref={list} onKeyDown={onKeyDown}>
    {tabs.map((path, i) => <Tab key={path} path={path} on={i === active} i={i} reader={reader} host={host} close={close} />)}
  </div>;
}

/* The reader's frame and its region. The frame's classes are set here, outside
   the region, from the store alone: set by the panel inside it, they would go
   with a panel that failed, and Esc could not put the panel away. The store never edits a neighbour's note (reader.ts), so its word
   is drawn as it is. A panel that failed is tried again at the next showing. */
export function ReaderPart({ reader, host, frame, say }: {
  reader: Reader; host: Host; frame: HTMLElement; say(text: string): void;
}){
  const s = useSyncExternalStore(reader.subscribe, reader.state);
  useLayoutEffect(() => {
    frame.classList.toggle("open", s.open);
    document.body.classList.toggle("editing", s.editing);
  }, [s.open, s.editing]);
  return <Region name={host.t("part.reader")} t={host.t} say={say} retry={s.shown}><ReaderPanel reader={reader} host={host} say={say} /></Region>;
}

function ReaderPanel({ reader, host, say }: { reader: Reader; host: Host; say(text: string): void }){
  const s = useSyncExternalStore(reader.subscribe, reader.state);
  const note = reader.current();
  const far = near(note);
  const shut = readOnlyBase(host);
  const source = useRef<HTMLTextAreaElement>(null);
  const open = (id: string, section?: string) => reader.open(id, true, section);
  return <>
    <Tabs reader={reader} host={host} tabs={s.tabs} active={s.active} />
    <div id="rhead">
      <span id="rpath">{note?.path ?? ""}</span>
      <TextSize t={host.t} />
      <PlaceButton base={host.payload.id} t={host.t} />
      {/* A note of another base is read on the atlas and not written
          (ADR-0006); a note of a base this machine connected read-only is not
          written at all (ADR-0012). Disabled rather than absent, so each says
          why. */}
      <button type="button" className="tbtn" id="btn-edit" disabled={shut}
              title={shut ? host.t("reader.read_only_title")
                : far ? host.t("reader.edit_far_title", { base: (note as { base: string }).base }) : ""}
              onClick={() => reader.edit(!s.editing)}>{far ? host.t("reader.edit_in_base") : host.t("reader.edit")}</button>
      <button type="button" className="tbtn" id="btn-save" disabled={far || shut}
              title={shut ? host.t("reader.read_only_title") : far ? host.t("reader.save_far_title") : ""}
              onClick={() => { if (source.current) void reader.save(source.current.value); }}>{host.t("reader.save")}</button>
      {/* A sign is no name: the button is named by the words, as the tab's cross is. */}
      <button type="button" className="tbtn" id="btn-close" aria-label={host.t("reader.close_all")}
              title={host.t("reader.close_all")} onClick={() => reader.closeAll()}>✕</button>
    </div>
    {/* The note in a region of its own: what is most likely to fail is one
        note's body or diagram, and the tabs and ✕ stand around it. */}
    <Region name={host.t("part.note")} t={host.t} say={say} retry={s.shown}>
      <NoteBody note={note} open={open} graphs={host.payload.graphs} lang={host.lang()} t={host.t}
                section={s.section} shown={s.shown} />
    </Region>
    {/* Keyed by what the store counts as a fresh showing, so typed text is
        dropped when a note is shown afresh and nowhere else. */}
    <textarea id="edit" aria-label={host.t("reader.source")} spellCheck={false} ref={source}
              key={`${note?.id ?? ""} ${s.shown}`}
              defaultValue={note?.body ?? ""} />
  </>;
}
