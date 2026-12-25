/* What the server and the connection screen say to each other.
 *
 * The screen asks the server for the bases, for the folders on the disk and for
 * what is inside one project, and tells it what to do with them. The
 * two are different adapters, and an adapter imports no other adapter, so the
 * shape they share lives here, inward of both — the way the page's payload does
 * in `payload.ts`. Types only: nothing here runs.
 *
 * Both sides import these types, so a difference between what the server sends
 * and what the screen reads turns `typecheck` red, not only the browser tests.
 */

import type { Sorting } from "./categories.ts";
import type { Lang } from "./words/index.ts";

/* One connection, as the screen is told about it: a base registered on this
   machine under a name, with what the server could count in it. */
export interface Connection {
  name: string;
  root: string;
  /* The server holds the base open and serves its page. State of the running
     server, not of the disk. */
  open: boolean;
  /* The connections base: it holds the registry, and is offered nothing. */
  fixed: boolean;
  knowledge: string[];
  /* Null when the declared list could not be counted; `error` says why. */
  notes: number | null;
  error: string | null;
  /* This machine reads the base and writes nothing into it (ADR-0012). Asked
     by the folder, as the guard asks, so the row says what a write would meet. */
  readOnly: boolean;
}

export interface Roster {
  registry: string;
  /* The top of the folder walk (`KBDD_CEILING`, else the home directory). */
  ceiling: string;
  /* The person's home directory, so the screen can write a path from `~`. */
  home: string;
  machine: string;
  versioned: boolean;
  bases: Connection[];
  /* How the registry sorts them, in its order (ADR-0027). */
  sorting: Sorting;
}

/* What the screen asks the server to do. */
export type Act =
  | { do: "open" | "close" | "disconnect"; name: string }
  | { do: "declare" | "undeclare"; name: string; path: string }
  /* The screen says it every time; the server reads it left out as false, as
     the agent's `read_only` is (ADR-0012). */
  | { do: "connect"; path: string; name: string; readOnly: boolean }
  /* A base made from the screen declares the language the screen shows at that
     moment: creating it is the person's declaration, not a person's switch. */
  | { do: "create"; path: string; name: string; language: Lang };

/* One folder of the walk. `parent` is null at the ceiling, where the walk
   goes no higher. `error` is why the folder could not be read; the entries
   are then empty rather than absent. */
export interface Folders {
  at: string;
  parent: string | null;
  ceiling: string;
  home: string;
  base?: boolean;
  /* What a base here calls itself; null when this is no base. */
  named: string | null;
  entries: { name: string; path: string; base: boolean }[];
  error?: string;
}

/* One thing on the disk inside a project. A note counts itself, so a folder and
   a note answer the same question — how many `.md` choosing this one would
   declare. */
export interface Entry { name: string; path: string; folder: boolean; notes: number }

/* `parent` is null at the root, where there is nowhere above to go, and "" one
   level below it, where above is the root: two answers, not one falsy value.
   `error` is why the folder could not be read; the entries are then empty
   rather than absent. */
export interface Inside { at: string; parent: string | null; entries: Entry[]; error?: string }
