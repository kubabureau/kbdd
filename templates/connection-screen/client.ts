/* What the server answers the connection screen, and how to ask it.
 *
 * The screen's only door to the server, handed `fetch` rather than reaching for
 * it, so the stores above it are tested in node against a scripted server. The
 * walk is the server's: a page has no directory picker — two of the three
 * browser engines hand a page no folder (ADR-0006) — so the server lists and
 * the screen shows the list.
 *
 * The types of what goes over the wire are the server's as much as the
 * screen's, so they live inward of both, in `core/connection-screen.ts`, and the server is
 * checked against the same ones. */
import { refusalSaid } from "../../core/refusal.ts";
import type { Connection, Folders, Inside, Roster, Act } from "../../core/connection-screen.ts";
import type { Say } from "../../core/words/index.ts";

export type { Connection, Folders, Inside, Roster, Act };

export interface Client {
  roster(): Promise<Roster>;
  act(asked: Act): Promise<Roster>;
  folders(at: string | null): Promise<Folders>;
  inside(base: string, at: string): Promise<Inside>;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/* `t` is the screen's words: the one sentence the client says itself, when the
   server refused with nothing to say. */
export function createClient(fetch: Fetch, t: Say): Client {
  /* The server answers a bad path with the reason, and the reason is what the
     person needs to see. */
  async function ask<T>(url: string, init?: RequestInit): Promise<T> {
    const answer = await fetch(url, init);
    if (!answer.ok) throw new Error(refusalSaid(t, await answer.text(), answer.status));
    return await answer.json() as T;
  }
  return {
    roster: () => ask<Roster>("/bases"),
    act: (asked) => ask<Roster>("/bases", { method: "POST",
                                          headers: { "content-type": "application/json" },
                                          body: JSON.stringify(asked) }),
    folders: (at) => ask<Folders>(`/folders?at=${encodeURIComponent(at ?? "")}`),
    inside: (base, at) => ask<Inside>(`/inside?base=${encodeURIComponent(base)}&at=${encodeURIComponent(at)}`),
  };
}
