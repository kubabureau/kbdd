/* The note's body: the markdown parser's HTML. Links to notes are
   caught by one handler on the body rather than wired one by one; diagrams are
   drawn into the placeholders the parser leaves. */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { createPortal } from "react-dom";
import { baseBody } from "../../core/atlas.ts";
import { headingId } from "../../core/markdown.ts";
import type { PayloadGraph } from "../../core/payload.ts";
import type { Say } from "../../core/words/index.ts";
import { md } from "../js/markdown.ts";
import { Diagram } from "./diagram.tsx";
import type { PageNote } from "./host.ts";

export function NoteBody({ note, open, graphs, lang, t, section, shown }: {
  note: PageNote | null;
  open(id: string, section?: string): void;
  graphs: Record<string, PayloadGraph>;
  /* Only to draw again: the parser says a few words of its own, and says them in
     the interface language. */
  lang: string;
  /* A collapsed base on the atlas has no text of its own: the build sends its
     counts, and its body is worded here, in the interface language. */
  t: Say;
  /* The place a link named in this note, and the showing it was named at: the
     heading is brought into view once per showing. */
  section: string | null;
  shown: number;
}){
  const html = useMemo(() => {
    if (!note) return "";
    const src = "collapsed" in note && note.collapsed ? baseBody(note, t) : note.body;
    return md(src, note.path, t);
  }, [note?.path, note?.body, lang, t]);
  const body = useRef<HTMLDivElement>(null);
  const click = (ev: MouseEvent<HTMLDivElement>) => {
    const a = (ev.target as Element).closest?.("a.wl") as HTMLAnchorElement | null;
    /* Only a link to a note of this page carries `data-wl` (core/markdown.ts):
       one into another base carries an href and leaves the page (ADR-0007), a
       dead one leads nowhere. Their classes are not asked as well: that would
       say the same thing twice. */
    const to = a?.dataset.wl;
    if (!to) return;
    /* A note's link is a real address. A modified click is the
       browser's — a new tab, a new window, a download — and goes where the
       address says; a plain click or Enter opens the note here, without a page
       load. */
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    open(to, a.dataset.at);
  };
  /* The placeholders the parser left, found once the HTML is in, and a
     diagram portalled into each: one React tree, so the region that holds the
     reader catches a diagram that fails. */
  /* After the HTML is in, and again at each showing: a link to the place in
     the note that is already shown is a new showing of the same HTML. */
  useLayoutEffect(() => {
    if (!section) return;
    body.current?.querySelector(`[id="${CSS.escape(headingId(section))}"]`)?.scrollIntoView({ block: "start" });
  }, [html, shown]);
  const [spots, setSpots] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    setSpots([...(body.current?.querySelectorAll<HTMLElement>(".diagram") ?? [])]);
  }, [html]);
  return <>
    <div id="body" ref={body} onClick={click} dangerouslySetInnerHTML={{ __html: html }} />
    {spots.map((spot, k) => {
      const graph = graphs[spot.dataset.graph ?? ""];
      return graph ? createPortal(<Diagram graph={graph} open={open} />, spot, `${k} ${spot.dataset.graph}`) : null;
    })}
  </>;
}
