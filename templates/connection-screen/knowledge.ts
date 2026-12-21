/* What a base declares as its knowledge: which base's panel is open, and where
 * the walk inside that project stands.
 *
 * Declared and not guessed at, which is the whole of why the panel exists: a
 * project the tool has just been shown has no notes until somebody says which
 * of its files are notes (ADR-0001). Declaring and taking back are actions on
 * the list — the roster's — and the panel's buttons call it; this store holds
 * only what is open and where.
 *
 * Nothing re-walks after declaring. What is declared comes back with the roster
 * the action itself answered with, and declaring creates and removes no files,
 * so the folder the walk is standing in is the folder it was. A second request
 * there would look prudent and be worth nothing: no test could tell it from
 * its absence. */
import { reason } from "./client.ts";
import type { Client, Inside } from "./client.ts";
import type { RosterStore } from "./roster.ts";
import type { StatusLine } from "./status-line.ts";

export interface KnowledgeState {
  open: string | null;
  /* Where the walk stands inside the open project; "" is its root. */
  at: string | null;
  /* Null until the walk answers: the panel is drawn anyway, so it opens where
     the click was instead of after a round trip. */
  walk: Inside | null;
}

export interface KnowledgeStore {
  state(): KnowledgeState;
  subscribe(run: () => void): () => void;
  toggle(name: string): Promise<void>;
  step(path: string): Promise<void>;
}

export interface KnowledgeParts { client: Client; roster: RosterStore; show: StatusLine["show"] }

const CLOSED: KnowledgeState = { open: null, at: null, walk: null };

export function createKnowledge({ client, roster, show }: KnowledgeParts): KnowledgeStore {
  let state: KnowledgeState = CLOSED;
  const listeners = new Set<() => void>();
  const set = (next: Partial<KnowledgeState>) => {
    state = { ...state, ...next };
    for (const run of listeners) run();
  };
  /* The number of the question the walk waits on. Without it, two quick steps
     end on whichever answer arrives last, and the screen shows a folder already
     left; an answer, or a failure, to any question but the last is dropped. A
     toggle and a base leaving stop the wait as well. */
  let asked = 0;

  /* A panel whose base has left the list closes. A panel that kept the name
     would open by itself when the same name is connected again, on a stale walk.
     The arrow points from the panel to the list: the list knows nothing of it. */
  roster.subscribe(() => {
    const list = roster.state();
    if (state.open === null || !list || list.bases.some((b) => b.name === state.open)) return;
    asked++;   // the base that left takes its pending walk with it
    set(CLOSED);
  });

  async function step(path: string){
    const base = state.open;
    if (base === null) return;
    const mine = ++asked;
    let walk: Inside;
    try { walk = await client.inside(base, path); }
    catch (err){
      if (mine === asked) show(reason(err), true);
      return;
    }
    if (mine !== asked) return;
    set({ walk, at: walk.at });
    if (walk.error) show(walk.error, true);
  }

  return {
    state: () => state,
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
    async toggle(name){
      const open = state.open === name ? null : name;
      asked++;   // a toggle stops waiting on the walk it leaves
      set({ open, walk: null, at: open === null ? null : "" });
      if (open !== null) await step("");
    },
    step,
  };
}
