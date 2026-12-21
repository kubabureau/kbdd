/* The page's chrome — everything around the plane — drawn by the page's one
   root through portals into the frame base.html keeps. Each part
   stands in a region of its own (region.tsx): one that fails to draw says so
   and the rest go on. Under a single boundary a reader that threw would take
   the bar, the switch and the map down with it — the half-alive page the
   planes do not allow either. */
import { useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bar } from "./bar.tsx";
import type { BarFrames } from "./bar.tsx";
import type { Host } from "./host.ts";
import { Menu } from "./menu-view.tsx";
import type { Reader } from "./reader.ts";
import { ReaderPart } from "./reader-view.tsx";
import { Region } from "./region.tsx";
import type { Status } from "./status.ts";
import { useWords } from "./words.tsx";

function StatusLine({ status }: { status: Status }){
  return <>{useSyncExternalStore(status.subscribe, () => status.textContent)}</>;
}

export interface ChromeParts {
  status: Status;
  host: Host;
  reader: Reader;
  frames: { status: HTMLElement; reader: HTMLElement; bar: HTMLElement } & BarFrames;
}

export function chrome(parts: ChromeParts): ReactNode {
  return <Chrome {...parts} />;
}

function Chrome({ status, host, reader, frames }: ChromeParts){
  /* Drawn again when the page changes language: the parts below take their
     words from `t` as they draw, and would keep the old ones otherwise. */
  const t = useWords(host.interfaceLanguage);
  const say = (text: string) => { status.textContent = text; };
  /* Where the bar ends, for the reader to stand below it (frame.css). Watched
     rather than read once: the bar wraps to more rows as the window narrows,
     and its words change with the language. */
  useEffect(() => {
    const root = document.documentElement;
    const follow = () => root.style.setProperty("--bar-bottom", `${frames.bar.getBoundingClientRect().bottom}px`);
    const watch = new ResizeObserver(follow);
    watch.observe(frames.bar);
    return () => { watch.disconnect(); root.style.removeProperty("--bar-bottom"); };
  }, [frames.bar]);
  return <>
    {/* Into the bar itself, though the bar draws only portals: a region that
        fails shows its sentence where it stands, and standing in the root it
        would stand under the bar, unseen. */}
    {createPortal(<Region name={t("part.bar")} t={t} say={say}><Bar host={host} frames={frames} /></Region>, frames.bar)}
    {createPortal(<ReaderPart reader={reader} host={host} frame={frames.reader} say={say} />, frames.reader)}
    {createPortal(<Region name={t("part.status")} t={t} say={say}><StatusLine status={status} /></Region>, frames.status)}
    <Region name={t("part.menu")} t={t} say={say}><Menu /></Region>
  </>;
}
