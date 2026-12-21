/* The surroundings drawn: three columns — who links here, the note,
   where it links — and, with nothing read, where to begin. React from the top:
   the plane has no gesture that would pay for an island. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { paint } from "../../../core/palette.ts";
import { isCollapsed } from "../../../core/plane.ts";
import { surroundings, startHere } from "../../../core/planes/surroundings.ts";
import type { SurroundingsModel, SurroundingsNote, Card, Group } from "../../../core/planes/surroundings.ts";
import type { PlaneHost as Host } from "../../page/plane.ts";
import { dive } from "../../js/dive.ts";

const HEARD = ["reading", "notes", "filter", "lang"] as const;

/* What the page says, as a value that changes when it does. The surroundings
   are computed from the host on every render; a snapshot that is a new object
   each time would render for ever.

   The note read is in the snapshot, not only counted. React subscribes after
   the first commit, and a count could not see a note the reader started
   showing in between — as at boot, when `?note=` is opened right after the
   plane mounts; read again after subscribing, the snapshot does. */
function useHost(host: Host): string {
  const seen = useRef(0);
  const subscribe = useCallback((changed: () => void) => {
    const offs = HEARD.map((event) => host.on(event, () => { seen.current++; changed(); }));
    return () => { for (const off of offs) off(); };
  }, [host]);
  return useSyncExternalStore(subscribe, () => `${seen.current} ${host.reading() ?? ""}`);
}

/* Where the bar ends: the columns start below it, because the bar takes the
   clicks there. */
function useInset(host: Host): number {
  const [top, setTop] = useState(() => host.inset());
  useEffect(() => {
    const again = () => setTop(host.inset());
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [host]);
  return top;
}

/* Where a note is, said the way a person finds it: its path, and on the atlas
   the base it belongs to; a collapsed base by how much it holds. */
function place(note: SurroundingsNote, host: Host): string {
  if (!("base" in note)) return note.path;
  if (note.collapsed) return host.t("surroundings.collapsed_base", { base: note.base, n: note.collapsed.notes });
  return note.foreign ? `${note.base} · ${note.path}` : note.path;
}

/* A card is a way to a note — and a collapsed base's card a way into the base,
   as its circle on the map is: one node of the atlas means one thing on both
   planes, not the collapsed base's node opened as a note and centred. */
function visit(note: SurroundingsNote, host: Host): void {
  if ("collapsed" in note && note.collapsed && dive(note, host.note)) return;
  host.openNote(note.id);
}

function CardView({ card, host }: { card: Card; host: Host }){
  return (
    <button type="button" className="surroundings-card" data-id={card.note.id}
            onClick={() => visit(card.note, host)}>
      <span className="surroundings-title">{card.note.title}</span>
      <span className="surroundings-path">{place(card.note, host)}</span>
      {card.semantic && <span className="surroundings-sem">{host.t("surroundings.from_model")}</span>}
    </button>
  );
}

function Column({ side, title, groups, hidden, host }: {
  side: "incoming" | "outgoing"; title: string; groups: Group[]; hidden: number; host: Host;
}){
  return (
    <section className="surroundings-col" data-side={side}>
      <h2>{title}</h2>
      {groups.map((g) => (
        <div className="surroundings-group" key={g.type ?? ""}
             style={{ "--dot": g.type === null ? "var(--c-base)" : paint(g.color) } as CSSProperties}>
          {/* The collapsed bases are no type: their name is the page's word. */}
          <h3>{g.type === null ? host.t("atlas.bases") : g.label}</h3>
          {g.cards.map((c) => <CardView key={c.note.id} card={c} host={host} />)}
        </div>
      ))}
      {!groups.length && !hidden && <p className="surroundings-none">{host.t("surroundings.nobody")}</p>}
      {hidden > 0 && <p className="surroundings-hidden">{host.t("surroundings.hidden", { n: hidden })}</p>}
    </section>
  );
}

function Centre({ note, label, inbound, outbound, host }: {
  note: SurroundingsNote; label: string; inbound: number; outbound: number; host: Host;
}){
  const when = [note.status, note.updated].filter(Boolean).join(" · ");
  return (
    <section className="surroundings-centre" data-id={note.id}
             style={{ "--dot": "collapsed" in note && note.collapsed ? "var(--c-base)"
                                 : paint(host.groups()[note.type]?.color) } as CSSProperties}>
      <span className="surroundings-type">{label}</span>
      <h1>{note.title}</h1>
      <p className="surroundings-path">{place(note, host)}</p>
      {when && <p className="surroundings-when">{when}</p>}
      <p className="surroundings-count">{host.t("surroundings.counts", { inbound, outbound })}</p>
    </section>
  );
}

function Start({ notes, host }: { notes: SurroundingsNote[]; host: Host }){
  return (
    <section className="surroundings-start">
      <h2>{host.t("surroundings.start_title")}</h2>
      <p>{host.t("surroundings.start_text")}</p>
      {notes.map((n) => (
        <button type="button" className="surroundings-card" key={n.id} data-id={n.id} onClick={() => visit(n, host)}>
          <span className="surroundings-title">{n.title}</span>
          <span className="surroundings-path">{place(n, host)}</span>
        </button>
      ))}
      {!notes.length && <p className="surroundings-none">{host.t("surroundings.start_none")}</p>}
    </section>
  );
}

const count = (groups: Group[], hidden: number) => groups.reduce((n, g) => n + g.cards.length, 0) + hidden;

export function SurroundingsView({ model, host }: { model: SurroundingsModel; host: Host }){
  useHost(host);
  const top = useInset(host);
  const groups = host.groups();
  const now = surroundings(host.notes(), model.semantic, host.reading(), host.filter(), groups, model.baseLanguage);
  return (
    <div className="surroundings" style={{ paddingTop: top + 12 }}>
      {now.centre
        ? <>
            <Column side="incoming" title={host.t("surroundings.incoming")} groups={now.incoming}
                    hidden={now.hidden.incoming} host={host} />
            <Centre note={now.centre} label={isCollapsed(now.centre) ? host.t("atlas.bases") : groups[now.centre.type]?.label ?? now.centre.type}
                    inbound={count(now.incoming, now.hidden.incoming)}
                    outbound={count(now.outgoing, now.hidden.outgoing)} host={host} />
            <Column side="outgoing" title={host.t("surroundings.outgoing")} groups={now.outgoing}
                    hidden={now.hidden.outgoing} host={host} />
          </>
        : <Start notes={startHere(host.notes(), model.semantic, host.filter(), model.baseLanguage)} host={host} />}
    </div>
  );
}
