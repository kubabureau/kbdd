/* A plane: one way of looking at the base (ADR-0017). It projects the payload
   into a model — a pure function, in the domain — and mounts a view of it into
   an element the page gives it, talking to the page only through the host.
   The contract does not require React: a plane brings its own rendering, and
   the map brings an imperative island.

   The model lives as long as the page and keeps its identity: the page projects
   it on the plane's first showing and hands the same object to every later
   mount, so a plane may tie its memory of the session to it. Without that a
   plane taken down throws away the person's work — the map would roll its
   layout back to the build.

   The first frame need not be synchronous. `mount` is called inside the page
   root's commit, where a React plane cannot render its own root synchronously;
   a plane that needs the page's state when it draws asks the host then, rather
   than waiting for an event that may already have passed. */
import type { AtlasPayload, Payload } from "../../core/payload.ts";
import type { Say } from "../../core/words/index.ts";
import type { PlaneEvents, PlaneHost } from "./host.ts";

/* The host is part of the contract: a plane names its type through here, and so
   never imports the page to say what it is handed. Its share of the
   host, not the whole: the page's own writers stay the page's. */
export type { PlaneEvents, PlaneHost };

export interface Mounted {
  /* Take down everything the mount hung and drew — the slot, its share of the
     toolbar and the corner, every listener. Called before the next plane
     mounts into the same slot. */
  unmount(): void;
  /* Esc: the plane dropped something of its own — true, and the page goes no
     further down its chain (menu, then the plane, then the reader). */
  escape?(): boolean;
  /* Cmd/Ctrl+A with the reader closed. */
  selectAll?(): void;
  /* Whether a selection may start in the plane's words. The page refuses one
     outside its panels and fields, because over the map a held press is a
     gesture; a plane with no gestures of that kind says so, and its
     title and paths can be copied. */
  selectable?: boolean;
  /* The plane's share of window.__kbdd, the browser tests' view of the page;
     lent while the plane stands and taken back when it goes. */
  debug?: Record<string, unknown>;
}

/* A plane that failed to stand says so where it would have been, and in the
   page's status, and the page goes on: the switch still offers the others. A
   half-alive page — the bar, no plane, keys that do nothing — says nothing at
   all. Here rather than in the root, because a plane that draws in its
   own React root fails after `mount` has returned, where the root cannot catch
   it, and has to say the same sentence itself. */
export function refuse(slot: HTMLElement, host: PlaneHost, label: string, err: unknown): void {
  const said = host.t("plane.refused", { label, why: err instanceof Error ? err.message : String(err) });
  console.error(err);
  const p = document.createElement("p");
  p.className = "plane-refused";
  p.textContent = said;
  slot.replaceChildren(p);
  host.status(said);
}

export interface Plane<M> {
  id: string;
  /* Its name and its foot line are words of the interface, so they are asked
     with the page's `t` each time they are drawn: a switch of language changes
     them without a plane standing again. */
  label(t: Say): string;
  /* What the foot says under this plane: how its gestures go. A foot fixed by
     the page would carry the map's, and lie under any other plane. */
  hint?(t: Say): string;
  project(payload: Payload | AtlasPayload): M;
  mount(el: HTMLElement, model: M, host: PlaneHost): Mounted;
}
