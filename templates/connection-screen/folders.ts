/* The disk walk, the name in the field, and the two ways a folder joins the
 * list: connecting a base that is there, and making one.
 *
 * The page cannot open a folder picker, so the server lists the folders and
 * this holds where the walk stands. A base is connected once, so the price of
 * stepping down to it is small. */
import { reason } from "./client.ts";
import type { Client, Folders, Act } from "./client.ts";
import { suggest } from "./names.ts";
import type { RosterStore } from "./roster.ts";
import type { StatusLine } from "./status-line.ts";
import type { Lang } from "../../core/words/index.ts";

export interface FoldersState {
  found: Folders | null;
  name: string;
  /* Whether the next base is connected read-only (ADR-0012). Kept across the
     walk, unlike the name: it is the person's choice, not the folder's. */
  readOnly: boolean;
}

export interface FoldersStore {
  state(): FoldersState;
  subscribe(run: () => void): () => void;
  walk(to: string | null): Promise<void>;
  setName(name: string): void;
  setReadOnly(readOnly: boolean): void;
  connect(): Promise<void>;
  create(): Promise<void>;
}

/* `interfaceLanguage` is asked at the moment of creating, not before: a base
   made after a switch declares as its base language the interface language
   the screen shows then. */
export interface FoldersParts { client: Client; roster: RosterStore; show: StatusLine["show"]; interfaceLanguage(): Lang }

export function createFolders({ client, roster, show, interfaceLanguage }: FoldersParts): FoldersStore {
  let state: FoldersState = { found: null, name: "", readOnly: false };
  const listeners = new Set<() => void>();
  const set = (next: Partial<FoldersState>) => {
    state = { ...state, ...next };
    for (const run of listeners) run();
  };
  /* The number of the question the walk waits on: an answer, or a failure, to
     any but the last is dropped — the same rule as the knowledge panel's, for
     the same reason. */
  let asked = 0;
  /* Where the walk stands: the last folder asked for, until it fails, and then
     the folder still on screen. An action walks here again rather than where
     its button was pressed — otherwise a person who moved on while the server
     was connecting would be taken back. */
  let toward: string | null = null;

  async function walk(to: string | null){
    const mine = ++asked;
    toward = to;
    let found: Folders;
    try { found = await client.folders(to); }
    catch (err){
      if (mine === asked){
        toward = state.found?.at ?? null;
        show(reason(err), true);
      }
      return;
    }
    if (mine !== asked) return;
    /* A base offers the name it gives itself; a folder that is not one offers
       its own, which is what a base made here would be called. The folder's
       name is the last resort either way, and it is the server's answer as
       much as this one's (ADR-0001). What was typed by hand is written over at
       every step. */
    set({ found, name: found.named || suggest(found.at) });
    if (found.error) show(found.error, true);
  }

  async function add(how: "connect" | "create"){
    /* Before the first walk has answered there is no folder to name, and
       nothing is sent. A `path: null` would reach the server as "", which
       resolves to its own working directory: «Create a base here»
       (`connection_screen.create`) would make a base wherever `kbdd serve` was started, and
       «Connect» (`connection_screen.connect`) would connect that folder if it is one. After
       a roster that failed to load there is never a walk, so the door would
       stand open the whole session. */
    const at = state.found?.at;
    if (at === undefined) return;
    /* The folder just became a base, and the walk is asked again to wear the
       mark — where it stands, which is where this began unless the person
       went on meanwhile. */
    const name = state.name.trim();
    const asked: Act = how === "create" ? { do: "create", path: at, name, language: interfaceLanguage() }
                                        : { do: "connect", path: at, name, readOnly: state.readOnly };
    if (await roster.act(asked)) await walk(toward);
  }

  return {
    state: () => state,
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
    walk,
    setName(name){ set({ name }); },
    setReadOnly(readOnly){ set({ readOnly }); },
    connect: () => add("connect"),
    create: () => add("create"),
  };
}
