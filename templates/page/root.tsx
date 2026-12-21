/* The page's React root. It holds the life of the plane in the page's slot and
   draws the switch between planes. It draws the bar, the reader and
   the panels too, as `chrome` (chrome.tsx), into the frame base.html
   keeps.

   A plane is mounted in a layout effect and taken down in its cleanup, so the
   plane standing is always the one React last committed. The first mount runs
   under flushSync, so boot goes on with the plane standing. What needs that is
   the status line: a plane that stands says the idle line first, and boot's
   word about the address — a plane the page has not — comes after; mounted a
   frame later, the idle line would cover it. `?note=` does not need it: the
   map asks the host what is read when it draws, as plane.ts says a
   plane does.

   Models are projected on a plane's first showing and kept for the page's life:
   a plane taken down and shown again is handed the same model, and may tie its
   memory of the session to it (plane.ts). */
import { useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { go } from "./address.ts";
import type { Host } from "./host.ts";
import { refuse } from "./plane.ts";
import type { Mounted, Plane } from "./plane.ts";
import { useWords } from "./words.tsx";

/* Set by the bundler (assemble.ts): true only in a build for the browser tests. */
declare const __KBDD_TEST_HOOKS__: boolean;

/* How many times the root has rendered: a drag on the map must not change it —
   the island keeps its state out of React (ADR-0015). Counted
   only in a build for the browser tests, the one reader of it. */
let renders = 0;
export const rendered = (): number => renders;

export interface Shell {
  /* `any`: each plane has its own model type, and the root only carries it
     from `project` to `mount` of the same plane. */
  planes: readonly Plane<any>[];
  host: Host;
  slot: HTMLElement;
  switcher: HTMLElement | null;
  hint: HTMLElement | null;
  /* The plane to stand first: the address's, already checked against `planes`. */
  first: string;
  /* What the status says when nothing has happened. Said again as each plane
     stands, so a refusal of the plane before does not stay on the line under
     one that works. */
  idle(): string;
  /* Told after every mount: the keys and the test hook follow the plane. */
  stood(id: string, mounted: Mounted): void;
  /* The page's chrome (chrome.tsx), drawn by this root so there is one React
     tree on the page. Absent in the tests' harnesses, which stand planes alone. */
  chrome?: ReactNode;
}

export interface Planes {
  /* Stand this plane without making a visit of it: the browser walked there. */
  show(id: string): void;
  active(): Mounted;
  plane(): string;
}

/* A plane that failed to stand: the sentence is the contract's (plane.ts). */
function refused(slot: HTMLElement, host: Host, label: string, err: unknown): Mounted {
  refuse(slot, host, label, err);
  return { unmount(){ slot.replaceChildren(); } };
}

function Root({ shell, models, bind }: {
  shell: Shell; models: Map<string, unknown>; bind: (set: (id: string) => void) => void;
}){
  if (__KBDD_TEST_HOOKS__) renders++;
  const [id, setId] = useState(shell.first);
  /* The switcher's names and the foot line are words: say them again when the
     language changes. The plane standing is not touched — it listens for the
     language itself if it has words of its own. */
  useWords(shell.host.interfaceLanguage);
  useLayoutEffect(() => { bind(setId); }, []);
  useLayoutEffect(() => {
    const standing = shell.planes.find((p) => p.id === id)!;
    shell.host.status(shell.idle());
    let mounted: Mounted;
    try {
      if (!models.has(id)) models.set(id, standing.project(shell.host.payload));
      mounted = standing.mount(shell.slot, models.get(id), shell.host);
      /* Told inside the catch: the page may refuse a plane that stood — its
         share of the test hook names what the page holds (lend.ts). Thrown out
         of this effect, that refusal would take the whole tree down, the switch
         with it, and leave the plane standing. */
      try { shell.stood(id, mounted); }
      catch (err){ mounted.unmount(); throw err; }
    } catch (err){
      mounted = refused(shell.slot, shell.host, standing.label(shell.host.t), err);
      shell.stood(id, mounted);
    }
    return () => mounted.unmount();
  }, [id]);

  /* The default plane is not named in the address: an address that names no
     plane, a link kept from anywhere, means the default one. A choice is a
     visit, so Back returns to the plane left. */
  const choose = (next: string) => {
    if (next === id) return;
    go({ plane: next === shell.planes[0].id ? null : next }, "push");
    setId(next);
  };
  const plane = shell.planes.find((p) => p.id === id)!;
  return <>
    {/* One plane is nothing to switch between. */}
    {shell.planes.length > 1 && shell.switcher && createPortal(shell.planes.map((p) => (
      <button key={p.id} type="button" className="tbtn" aria-pressed={p.id === id}
              onClick={() => choose(p.id)}>{p.label(shell.host.t)}</button>
    )), shell.switcher)}
    {/* The foot says how the plane that stands is used. */}
    {shell.hint && createPortal(plane.hint?.(shell.host.t) ?? "", shell.hint)}
    {shell.chrome}
  </>;
}

export function mountRoot(el: HTMLElement, shell: Shell): Planes {
  const models = new Map<string, unknown>();
  let set: (id: string) => void = () => {};
  let active: Mounted = { unmount(){} };
  let current = shell.first;
  const told: Shell = { ...shell, stood(id, mounted){ active = mounted; current = id; shell.stood(id, mounted); } };
  flushSync(() => {
    createRoot(el).render(<Root shell={told} models={models} bind={(s) => { set = s; }} />);
  });
  return {
    show(id){ if (id !== current) flushSync(() => set(id)); },
    active: () => active,
    plane: () => current,
  };
}
