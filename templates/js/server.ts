/* The page's side of the server: what the page asks of the server it was served
 * by — a write, an export, a folder shown, a base closed — and whether there is
 * a server behind it at all.
 *
 * Two ways of opening a page, and the protocol tells them apart. Served over http
 * the files are the server's, and a save is a request. Opened from a file it is
 * a copy someone was given, with nothing behind it to write to.
 *
 * There is no third way through File System Access, a folder the person
 * connects by hand: Safari and Firefox refuse the API (ADR-0015). The server
 * does it for every browser — no folder to connect, nothing lost on reload,
 * and the same map everywhere.
 */
import { refusalSaid } from "../../core/refusal.ts";
import type { Act } from "../../core/connection-screen.ts";
import type { Position } from "../../core/payload.ts";
import type { Lang, Say } from "../../core/words/index.ts";
import { createClient } from "../connection-screen/client.ts";
import { payload } from "./payload.ts";

/* Asked, not read at load: a plane imports this service, and a module
   that read `location` and the payload when the bundle loaded could not be
   loaded without a page. The protocol does not change under a page. */
const served = () => location.protocol !== "file:";

/* Which base this page belongs to.
 *
 * Usually the first segment of its path: the server names a base by a path —
 * `/neighbour` — so the page needs no field of its own, and a note that came from
 * a neighbouring base says which one it is.
 *
 * The atlas is the exception and the reason the payload may say it instead. It
 * is one screen at `/atlas`, named after the question it answers rather than
 * after a base (ADR-0006), so its writes would otherwise go looking for a base
 * called `atlas`. */
let own: string | null = null;

export function isLive(){ return served(); }

/* A function here that says something takes the page's words, `t`, from its
   caller: the caller holds the host, and the host's `t` speaks the language the
   page speaks now. */

/* Taken on first asking and kept: the page moves its address with the person's
   history, and the base it belongs to is the one it was opened at. */
export function ownAddress(): string {
  return (own ??= served() ? (declaredOwn() ?? location.pathname.split("/")[1] ?? "") : "");
}
const declaredOwn = () => {
  const said = payload();
  return "ownAddress" in said ? said.ownAddress : null;
};

/* The way out of a page opened from a file is named as a project can type it: a project has
   the tool as a command and no package.json, so no `npm run`. */
export function statusLine(t: Say): string {
  /* Served, and still not written into: this machine connected the base
     read-only (ADR-0012). */
  if (served()) return payload().readOnly ? t("server.read_only_base") : t("server.writes_to_files");
  /* An exported snapshot was sent to somebody who has no tool and no base, so
     the way to edit is not theirs to take (ADR-0018). */
  return payload().snapshot
    ? t("server.from_file_readonly")
    : `${t("server.from_file_readonly")} ${t("server.from_file_how_to_edit")}`;
}

/* Showing a base's folder is the one thing a page cannot do and a local server
   can. It takes no path: which base is in the address, and where that base sits
   is the server's own answer. */
export async function reveal(base: string, t: Say): Promise<void> {
  const answer = await fetch(`/${base}/reveal`, { method: "POST" });
  if (!answer.ok) throw new Error(refusalSaid(t, await answer.text(), answer.status));
}

/* Changing what the server holds: closing a base, or taking it out of the
   registry. Asked through the connection screen's client, the one that speaks
   to `/bases`. The page reloads afterwards rather than patching itself with
   the roster the server answers — what is drawn depends on which bases are up,
   and that is the server's answer. */
export async function act(asked: Act, t: Say): Promise<void> {
  await createClient(fetch, t).act(asked);
  location.reload();
}

/* A snapshot of a selection, put together by the server by the rules that build
   the map and handed back. The server writes nothing: the file is the browser's
   to save, where the person says (ADR-0001, ADR-0018). It is cut in the
   language the page speaks, so it opens in what the sender saw. */
export async function snapshot(base: string, ids: string[], positions: Record<string, Position>,
                               language: Lang, t: Say): Promise<string> {
  const answer = await fetch(`/${base}/export`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids, positions, language }),
  });
  if (!answer.ok) throw new Error(refusalSaid(t, await answer.text(), answer.status));
  return answer.text();
}

/* Chromium alone has the picker, so the DOM library does not declare it; this
   is the part of it the page calls. */
interface Picking {
  showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] })
    => Promise<FileSystemFileHandle>;
}

/* Saved where the person chooses. `showSaveFilePicker` asks for the place; a
   browser without it gets a download, which asks only if it is set to. A
   dialog closed without saving is a choice, not a failure, and says so with
   false rather than with an error. */
export async function saveFile(name: string, text: string): Promise<boolean> {
  const w = window as Window & Picking;
  if (typeof w.showSaveFilePicker === "function"){
    let handle;
    try {
      handle = await w.showSaveFilePicker({
        suggestedName: name, types: [{ description: "HTML", accept: { "text/html": [".html"] } }],
      });
    } catch (err){
      if ((err as { name?: unknown } | null)?.name === "AbortError") return false;
      throw err;
    }
    const out = await handle.createWritable();
    await out.write(text);
    await out.close();
    return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type: "text/html" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/* One request, and its refusal read back as text: the server answers a bad path
   with the reason, and the reason is what the person needs to see. `was` is the
   text the edit started from: the server refuses the write when the file no
   longer holds it, so a change made on disk meanwhile is not overwritten. */
async function put(base: string, path: string, text: string, t: Say, was?: string): Promise<Response> {
  if (!served()) throw new Error(t("server.nowhere_to_write"));
  const answer = await fetch(`/${base}/write`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path, text, was }),
  });
  if (!answer.ok) throw new Error(refusalSaid(t, await answer.text(), answer.status));
  return answer;
}

/* The map's layout: a file of the tool, which links nowhere. */
export async function writeFile(base: string, path: string, text: string, t: Say): Promise<void> {
  await put(base, path, text, t);
}

/* A note. The server answers with the targets of its links that are files of
   the project and not notes: only the server sees the disk. */
export async function writeNote(base: string, path: string, text: string, t: Say, was?: string): Promise<string[]> {
  const saved = await (await put(base, path, text, t, was)).json() as { files?: unknown };
  return Array.isArray(saved.files) ? saved.files.filter((f): f is string => typeof f === "string") : [];
}
