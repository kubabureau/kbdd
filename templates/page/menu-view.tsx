/* The menu drawn. Its own `#menu`, rendered into the body: a portal
   cannot set its container's `hidden` or its place, and a frame kept in
   base.html would need both written from outside React.

   The keys follow the WAI-ARIA menu pattern: the menu takes the focus on
   its first item, the arrows move it and wrap, Home and End go to the ends,
   Enter and Space choose. Esc is the page's, first in its chain (keys.ts). Tab
   closes the menu: the focus goes back to what opened it, and the Tab itself
   then moves on from there. The focus goes back only from the menu or from
   nowhere: a press elsewhere has put it where the person aimed it. */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { hideMenu, menu } from "./menu.ts";
import type { MenuAt } from "./menu.ts";

function onKeyDown(ev: KeyboardEvent<HTMLDivElement>){
  if (ev.key === "Tab"){ hideMenu(); return; }
  const all = [...ev.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[ev.key];
  if (to === undefined) return;
  ev.preventDefault();
  all[(to + all.length) % all.length]?.focus();
}

export function Menu(){
  const at = useSyncExternalStore(menu.subscribe, menu.state);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<MenuAt | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  /* Placed where the pointer is and nudged back inside the window: the width is
     not known until the labels are in. Measured before paint. */
  useLayoutEffect(() => {
    if (!at || !box.current){
      const was = shown.current;
      shown.current = null;
      setPlace(null);
      const now = document.activeElement;
      if (was && (now === document.body || box.current?.contains(now))){
        if (was.from?.isConnected) was.from.focus();
        else (now as HTMLElement | null)?.blur();
      }
      return;
    }
    shown.current = at;
    const r = box.current.getBoundingClientRect();
    setPlace({ left: Math.min(at.x, innerWidth - r.width - 8), top: Math.min(at.y, innerHeight - r.height - 8) });
    box.current.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [at]);
  return createPortal(
    <div id="menu" role="menu" ref={box} hidden={!at} style={place ?? undefined} onKeyDown={onKeyDown}>
      {at?.items.map(([label, run, why], k) => (
        <button key={k} type="button" className="mitem" role="menuitem" tabIndex={-1} title={why}
                onClick={() => { hideMenu(); run(); }}>{label}</button>
      ))}
    </div>,
    document.body);
}
