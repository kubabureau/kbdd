/* What is connected on this machine, and the actions on that list.
 *
 * Two lists, and they are not the same kind of thing (ADR-0006). Which bases
 * exist is a fact in a file — the `bases:` of the connections base, which is the
 * registry. Which of them are open is state of the running server and dies with
 * it, so Close (`connection_screen.close`) takes a base off this machine's screen and
 * changes nothing on disk, while Disconnect (`connection_screen.disconnect`) takes the line
 * out of the file. Either way the answer is the server's whole list, and it
 * replaces this one whole: the screen keeps nothing of its own about which
 * bases there are. */
import { reason } from "./client.ts";
import type { Client, Roster, Act } from "./client.ts";
import type { StatusLine } from "./status-line.ts";
import type { Key, Say as Words } from "../../core/words/index.ts";

export interface RosterStore {
  state(): Roster | null;
  subscribe(run: () => void): () => void;
  /* True when the roster came: the disk walk waits for it, because the roster
     carries the home directory the walk is written against. */
  load(): Promise<boolean>;
  /* True when the server took it, so the caller knows whether to look again. */
  act(asked: Act): Promise<boolean>;
}

export interface RosterParts { client: Client; show: StatusLine["show"]; t: Words }

/* What each action says when it went through. Here whole, the connecting ones
   included: this is the vocabulary of the server's actions, not of the part
   that happens to call one. */
const DONE: Record<Act["do"], Key> = {
  create: "connection_screen.done_create",
  connect: "connection_screen.done_connect",
  disconnect: "connection_screen.done_disconnect",
  declare: "connection_screen.done_declare",
  undeclare: "connection_screen.done_undeclare",
  open: "connection_screen.done_ok",
  close: "connection_screen.done_ok",
};

export function createRoster({ client, show, t }: RosterParts): RosterStore {
  let roster: Roster | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Roster) => {
    roster = next;
    for (const run of listeners) run();
  };
  return {
    state: () => roster,
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
    async load(){
      try { set(await client.roster()); return true; }
      catch (err){ show(reason(err), true); return false; }
    },
    async act(asked){
      try { set(await client.act(asked)); }
      catch (err){ show(reason(err), true); return false; }
      show(t(DONE[asked.do]));
      return true;
    },
  };
}
