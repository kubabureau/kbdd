/* The connection screen, `/`: what is connected, and how to connect more.
 *
 * The screen places two parts — Bases and Add — each behind its own
 * error boundary, and puts round them what belongs to this screen and not to
 * the parts: the headings, the line about the machine's own place, the status
 * line, and the bar's contents. A part that fails says so where it would have
 * been and on the line; the other goes on. */
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { flipTheme } from "../js/theme.ts";
import { Region } from "../page/region.tsx";
import { LangSwitch, useWords } from "../page/words.tsx";
import type { LangStore } from "../../core/words/index.ts";
import { AddPart } from "./add-view.tsx";
import { BasesPart } from "./bases-view.tsx";
import type { FoldersStore } from "./folders.ts";
import type { KnowledgeStore } from "./knowledge.ts";
import { tilde } from "./names.ts";
import type { RosterStore } from "./roster.ts";
import type { StatusLine } from "./status-line.ts";

export interface ScreenParts {
  roster: RosterStore;
  knowledge: KnowledgeStore;
  folders: FoldersStore;
  status: StatusLine;
  lang: LangStore;
  frames: { sub: HTMLElement; nav: HTMLElement; tools: HTMLElement };
}

function Count({ roster, lang }: { roster: RosterStore; lang: LangStore }){
  const list = useSyncExternalStore(roster.subscribe, roster.state);
  const t = useWords(lang);
  return <>{list ? t("connection_screen.connected", { n: list.bases.filter((b) => !b.fixed).length }) : ""}</>;
}

/* Where the machine's own things live, said quietly, and what it costs to keep
   them nowhere else. A recommendation, not a requirement: nothing here fails,
   nothing blinks, and the tool never starts a repository in somebody's home
   directory itself (ADR-0006). */
function Machine({ roster, lang }: { roster: RosterStore; lang: LangStore }){
  const list = useSyncExternalStore(roster.subscribe, roster.state);
  const t = useWords(lang);
  const text = !list ? ""
    : t(list.versioned ? "connection_screen.registry_versioned" : "connection_screen.registry_unversioned",
        { where: tilde(list.machine, list.home) });
  return <p id="machine" className="lede">{text}</p>;
}

function Line({ status }: { status: StatusLine }){
  const line = useSyncExternalStore(status.subscribe, status.state);
  return <div id="say" role="status" aria-live="polite" className={line.bad ? "bad" : undefined}>{line.text}</div>;
}

function Screen({ parts }: { parts: ScreenParts }){
  const { roster, knowledge, folders, status, lang, frames } = parts;
  const t = useWords(lang);
  const refused = (text: string) => status.show(text, true);
  /* The list, read here to try a part that reads it again when it comes again:
     without it, a part that failed stays failed until a reload. It
     comes again after every action, and the one action a screen whose Bases
     part failed still has is in the Add part.
     The Add part gets no such key. What it draws comes again only when it walks,
     and a part that failed has nothing left to walk with: the key would never
     turn. Recovering it wants a control of the region's own, which is a
     change to the page's Region as well. */
  const list = useSyncExternalStore(roster.subscribe, roster.state);
  return (
    <>
      {/* The count and the line about the machine read the roster outside the
          parts, and stand behind boundaries of their own: unguarded, a roster
          without what they read would take the whole root down, the line that
          would say why included. */}
      {createPortal(<Region name={t("part.counter")} t={t} say={refused} retry={list}><Count roster={roster} lang={lang} /></Region>, frames.sub)}
      {/* One atlas, and it is a screen of the application rather than a page
          of any one base (ADR-0006). It lives in the bar because that is where
          the way out of this screen belongs — and comes with the list, so the
          bar never offers the atlas over an empty screen. */}
      {list && createPortal(<a href="/atlas">{t("bar.atlas")}</a>, frames.nav)}
      {createPortal(<>
        <LangSwitch store={lang} />
        <button type="button" className="tbtn" id="btn-theme" title={t("bar.theme")} onClick={flipTheme}>◐</button>
      </>, frames.tools)}
      <section id="held">
        <h2>{t("connection_screen.bases")}</h2>
        <Region name={t("connection_screen.bases")} t={t} say={refused} retry={list}><BasesPart roster={roster} knowledge={knowledge} lang={lang} /></Region>
        <Region name={t("part.registry")} t={t} say={refused} retry={list}><Machine roster={roster} lang={lang} /></Region>
      </section>
      <section id="add">
        <h2>{t("connection_screen.add_base")}</h2>
        <Region name={t("part.add")} t={t} say={refused}><AddPart folders={folders} lang={lang} /></Region>
      </section>
      <Line status={status} />
    </>
  );
}

export function mountScreen(el: HTMLElement, parts: ScreenParts): void {
  createRoot(el).render(<Screen parts={parts} />);
}
