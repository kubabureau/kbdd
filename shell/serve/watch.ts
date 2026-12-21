/* The server's ears: the disk under every base that is open, and the pages told
 * when what they show has changed.
 *
 * Told to reload rather than handed a patch. The map is rebuilt from the notes
 * anyway, and the arrangement lives in a file, so a reload loses nothing that
 * was not already on disk. A page says which bases it shows, because a page of
 * one base has no business reloading when a neighbour changed.
 *
 * The state is the server's — watchers, listeners, the marks of its own writes
 * — so it lives in what `createWatch` returns, one per server.
 */
import { type FSWatcher, watch } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

import { isTemporary } from "../atomic.ts";
import { DATA } from "../paths.ts";
import type { Held } from "./held.ts";

/* How long a write of the server's own is not news: the watcher hears it a
   moment later, and a page that asked for it must not reload under the person reading it. */
const OWN_WRITE_MS = 2000;

/* What a base is built from, which is what a change in it is worth reloading for:
 * the declared knowledge and `data/`, and nothing else (ADR-0001). `data/` is
 * here because the base is built from it too: a graph, an entity or the
 * vocabulary changes and the page is stale, the same as when a note does. */
const concerns = (base: Held, rel: string) => {
  /* A file the server writes stands in a temporary file first (atomic.ts):
     its steps are the server's own write, which `wrote` marks by the path. */
  if (isTemporary(rel)) return false;
  /* The tool's own place answers first, because it starts with a dot and the
     rule below would throw it out with the editor's swap files. */
  if (rel === DATA || rel.startsWith(`${DATA}/`)) return true;
  if (rel.split("/").some((seg) => seg.startsWith("."))) return false;
  return base.knowledge.some((path) => rel === path || rel.startsWith(`${path}/`));
};

export interface Watching {
  /* The script a page carries to hear about its bases; empty when the server
     pushes nothing. */
  live(names: string[]): string;
  /* Watch the bases that are open, and stop watching the rest. */
  follow(bases: Held[]): void;
  /* A page that wants to hear about these bases. */
  listen(request: IncomingMessage, response: ServerResponse, names: string[]): void;
  /* A path this server has just written in a base, so the watcher does not tell
     the page to reload for a change the page itself asked for. */
  wrote(base: string, path: string): void;
}

/* `pushes` is off for the tests that are not about reloading (KBDD_NO_RELOAD):
   a page that reloads under a test makes every read a question about timing. */
export function createWatch(pushes: boolean): Watching {
  const watchers = new Map<string, { watcher: FSWatcher; root: string }>();
  /* What each base watched declares now: `follow` puts the latest record
     here, and the watcher asks it at every change. A watcher that kept the
     record it was made with would never hear a path declared after it. */
  const current = new Map<string, Held>();
  const listeners = new Set<{ response: ServerResponse; bases: Set<string> }>();
  /* Keyed by base and path, not by path alone. Every base has a README.md, and a
     single key would let a write in one base swallow the notice of somebody
     else's edit in another. */
  const justWritten = new Map<string, number>();
  const mark = (base: string, path: string) => `${base} ${path}`;

  const announce = (name: string) => {
    for (const listener of listeners)
      if (listener.bases.has(name)) listener.response.write("data: changed\n\n");
  };
  const unwatch = (name: string) => {
    const watched = watchers.get(name);
    if (watched){ watched.watcher.close(); watchers.delete(name); }
    current.delete(name);
  };
  /* One watcher per base. A base may be a whole repository, so it sees other
     corpora change as well — and says nothing, because they are not in its list. */
  const watchBase = (base: Held) => {
    current.set(base.name, base);
    /* The same word at another folder is another disk to listen to. */
    if (watchers.get(base.name)?.root === base.root) return;
    unwatch(base.name);
    current.set(base.name, base);
    const { name: word, root } = base;
    let pending: ReturnType<typeof setTimeout> | undefined;
    watchers.set(word, { root, watcher: watch(root, { recursive: true }, (_event, name) => {
      const now = current.get(word);
      if (!name || !now) return;
      const rel = String(name);
      if (!concerns(now, rel)) return;
      const mine = justWritten.get(mark(word, rel));
      if (mine && Date.now() - mine < OWN_WRITE_MS) return;
      clearTimeout(pending);
      pending = setTimeout(() => announce(word), 150);
    }) });
  };

  return {
    /* The page may hold the reload back by cancelling "kbdd:changed": a page in
       the middle of an edit says so and reloads when the edit ends, rather than
       losing the text being written (boot.ts). A page that does not listen
       reloads at once. */
    /* The address is one JSON string literal, every `<` escaped: the registry's
       word is the folder name of a registry given on the command line, and
       written raw, a `"` in it would break the script. */
    live: (names) => (pushes
      ? "<script>new EventSource("
        + JSON.stringify(`/events?bases=${names.map(encodeURIComponent).join(",")}`).replaceAll("<", "\\u003c")
        + ').onmessage=()=>{if(dispatchEvent(new Event("kbdd:changed",{cancelable:true})))location.reload()};</script>\n'
      : ""),
    follow(bases){
      const open = new Set(bases.filter((b) => b.open).map((b) => b.name));
      for (const name of [...watchers.keys()]) if (!open.has(name)) unwatch(name);
      for (const base of bases) if (base.open) watchBase(base);
    },
    listen(request, response, names){
      response.writeHead(200, { "content-type": "text/event-stream",
                                "cache-control": "no-cache", connection: "keep-alive" });
      response.write(": open\n\n");
      const listener = { response, bases: new Set(names) };
      listeners.add(listener);
      request.on("close", () => listeners.delete(listener));
    },
    wrote(base, path){
      const now = Date.now();
      /* Marks older than the window are of no use to anybody: taken out as new
         ones come in, or the map would grow for the server's life. */
      for (const [key, at] of justWritten) if (now - at >= OWN_WRITE_MS) justWritten.delete(key);
      justWritten.set(mark(base, path), now);
    },
  };
}
