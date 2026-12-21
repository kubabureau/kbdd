/* The bar's contents: the count under the name, the ways out, the
   query, the type chips, the theme. The frame — the name, the switch's place,
   the map's toolbar — stays in base.html; these are portalled into it.

   The chips change the host's filter, and every plane reads it. */
import { useCallback, useRef, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { isCollapsed } from "../../core/plane.ts";
import { paint } from "../../core/palette.ts";
import type { Address } from "../../core/payload.ts";
import type { Filter } from "../../core/plane.ts";
import { isLive } from "../js/server.ts";
import { flipTheme } from "../js/theme.ts";
import type { Host, HostEvents } from "./host.ts";
import { menu, showMenu } from "./menu.ts";
import { LangSwitch } from "./words.tsx";

/* A value that changes when the host says `event`: a counter, so the snapshot is
   stable between events. */
function useHeard(host: Host, event: keyof HostEvents): number {
  const seen = useRef(0);
  const subscribe = useCallback((changed: () => void) =>
    host.on(event, () => { seen.current++; changed(); }), [host, event]);
  return useSyncExternalStore(subscribe, () => seen.current);
}

/* One chip: a type of note, or the collapsed bases of an atlas. */
interface Chip { key: string; label: string; dot: string; on: boolean; toggle(filter: Filter): Filter }

function Chips({ host }: { host: Host }){
  useHeard(host, "filter");
  useHeard(host, "lang");
  const filter = host.filter();
  const chips: Chip[] = Object.entries(host.groups()).map(([t, g]) => ({
    key: `type:${t}`, label: g.label, dot: paint(g.color), on: filter.types.has(t),
    toggle: (f) => { const types = new Set(f.types); if (types.has(t)) types.delete(t); else types.add(t); return { ...f, types }; },
  }));
  /* The collapsed bases of an atlas are no type: their chip is the page's,
     worded here and in the tool's own colour, beside the types'. */
  if (host.notes().some(isCollapsed))
    chips.push({ key: "bases", label: host.t("atlas.bases"), dot: "var(--c-base)", on: filter.bases,
                 toggle: (f) => ({ ...f, bases: !f.bases }) });
  const every = (on: boolean): Filter =>
    ({ ...filter, types: new Set(on ? Object.keys(host.groups()) : []), bases: on });
  return <>{chips.map((chip) => (
    /* A toggle button (WAI-ARIA): the state is on aria-pressed, not only in a
       class a screen reader does not read. */
    <button key={chip.key} type="button" className={"chip" + (chip.on ? " on" : "")} aria-pressed={chip.on}
            style={{ "--dot": chip.dot } as CSSProperties}
            title={host.t(chip.on ? "bar.chips_off" : "bar.chips_on")}
            onClick={(ev) => {
              /* A plain click toggles one chip. Shift+click works from the chip
                 that was hit: an enabled one turns them all off, a disabled one
                 turns them all on — «leave only one» and back in one gesture. */
              host.setFilter(ev.shiftKey ? every(!chip.on) : chip.toggle(filter));
            }}>{chip.label}</button>
  ))}</>;
}

/* The ways out of this screen. Only when served: opened from a file there is no
   list behind the page — it is a copy somebody was given, and a
   link to `/` from it would lead into whatever happens to be there.

   Three at most, and they wrap into the row the bar already has: measured at
   390px, the bar is the same height with them as without.

   The neighbours are behind one button rather than laid out one by one: a base
   declares as many as it likes, and a row of them grows with somebody else's
   config. This base's own declared neighbours and nothing further — a
   neighbour's neighbour is not reachable from here. Named by the
   word this base writes in a link, which is the one the prose uses (ADR-0007).
   Only the ones that answer: a closed base is still a name a link may use, but
   nowhere to go right now, and an offer to go there would be a lie. */
function Nav({ bases, t }: { bases: Record<string, Address>; t: Host["t"] }){
  /* The button says whether its menu is open (WAI-ARIA menu button). */
  const button = useRef<HTMLButtonElement>(null);
  const open = useSyncExternalStore(menu.subscribe, menu.state);
  if (!isLive()) return null;
  const near = Object.entries(bases).filter((entry): entry is [string, string] => !!entry[1]);
  return <>
    <a href="/">{t("bar.bases")}</a>
    {/* No link to where you are standing. */}
    {location.pathname !== "/atlas" && <a href="/atlas">{t("bar.atlas")}</a>}
    {near.length > 0 && <button type="button" className="tbtn" id="btn-near"
                                ref={button} aria-haspopup="menu" aria-expanded={!!open?.from && open.from === button.current}
                                title={t("bar.neighbours_title")}
                                onClick={(ev) => {
                                  const r = ev.currentTarget.getBoundingClientRect();
                                  showMenu(r.left, r.bottom + 4,
                                           near.map(([name, at]) => [name, () => { location.href = at; }] as const),
                                           ev.currentTarget);
                                }}>{t("bar.neighbours")}</button>}
  </>;
}

export interface BarFrames { sub: HTMLElement; nav: HTMLElement; search: HTMLElement; chips: HTMLElement; theme: HTMLElement }

export function Bar({ host, frames }: { host: Host; frames: BarFrames }): ReactNode {
  return <>
    {createPortal(host.t("bar.as_of", { generated: host.payload.generated, n: host.notes().length }), frames.sub)}
    {createPortal(<Nav bases={host.payload.bases} t={host.t} />, frames.nav)}
    {createPortal(<input id="q" type="search" placeholder={host.t("bar.search")} autoComplete="off"
                         spellCheck={false}
                         onInput={(ev) => host.setFilter({ ...host.filter(), text: ev.currentTarget.value })} />,
                  frames.search)}
    {createPortal(<Chips host={host} />, frames.chips)}
    {/* The theme and the language are the page's, not a plane's: they stay when
        the plane changes. */}
    {createPortal(<>
      <LangSwitch store={host.interfaceLanguage} />
      <button type="button" className="tbtn" id="btn-theme" title={host.t("bar.theme")} onClick={flipTheme}>◐</button>
    </>, frames.theme)}
  </>;
}
