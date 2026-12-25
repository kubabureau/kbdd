/* What the connection screen's suites share: a server that answers when told to, a
 * status line that writes down what it heard, and rosters to answer with.
 *
 * Not a suite — `tests/all.ts` runs `*.test.ts` only. The server is scripted
 * rather than canned: each question waits until the test resolves it, so the
 * order in which answers arrive is the test's to choose, which is the whole of
 * what the race rules are about. */
import { sayer } from "../core/words/index.ts";
import type { Connection, Client, Roster, Act } from "../templates/connection-screen/client.ts";

/* The screen's words in Russian: the language the suites assert the screen's
   phrases in. */
export const words = sayer("ru");

/* What a store asked, as the test reads it back: the question, and the two ways
   the test may answer it. One shape with every field optional rather than a
   union: a test asks after the field it sent, and narrowing first would say
   nothing the field itself does not. */
export interface Asked {
  what: { roster?: true; act?: Act; folders?: string | null; inside?: [string, string] };
  resolve(value: unknown): void;
  reject(err: unknown): void;
}

export function scripted(): { client: Client; asked: Asked[] } {
  const asked: Asked[] = [];
  const wait = <T>(what: Asked["what"]) => new Promise<T>((resolve, reject) => {
    asked.push({ what, resolve: resolve as (value: unknown) => void, reject });
  });
  const client: Client = {
    roster: () => wait({ roster: true }),
    act: (asked) => wait({ act: asked }),
    folders: (at) => wait({ folders: at }),
    inside: (base, at) => wait({ inside: [base, at] }),
  };
  return { client, asked };
}

export function line(){
  const heard: string[] = [];
  return { heard, show: (text: string, bad = false) => { heard.push(`${bad ? "bad" : "ok"}: ${text}`); } };
}

export const base = (name: string, more: Partial<Connection> = {}): Connection => ({ name, root: `/h/${name}`, open: true, fixed: false,
                                                                         knowledge: [], notes: 0, error: null, readOnly: false, ...more });

export const roster = (...bases: Connection[]): Roster => ({ registry: "connections", ceiling: "/h", home: "/h", machine: "/h/.kbdd",
                                                      versioned: false,
                                                      bases: [base("connections", { fixed: true }), ...bases], sorting: { filed: [], fault: null } });

/* Lets the awaits queued behind a resolved answer run. */
export const settle = () => new Promise((done) => setTimeout(done, 0));
