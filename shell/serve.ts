/* The bases, served.
 *
 * Same page as `kb.html`, with the payload built on every request instead of
 * baked in once. That difference is the whole point: over http the browser is
 * not asked for filesystem access, so a save works where File System Access
 * does not: Safari and Firefox refuse the API (ADR-0015).
 *
 * One process holds every open base, and a base is named by a path: `/neighbour`,
 * `/tool`. Not tidiness - the atlas draws several bases at once, so one process
 * has to hold them, and two processes watching one disk see each other's writes
 * (ADR-0006). Everything below is therefore per base: the walk, the watcher, the
 * stream of changes and the root a write is allowed to reach.
 *
 *     kbdd serve [--port 4321] [--host 127.0.0.1] [registry]
 *
 * `--host` says which interface to answer on, and loopback is the default. This
 * server has no authentication and does not want any: everything that reaches it
 * may edit notes, connect bases and open folders on this machine (ADR-0006).
 * Bound to an address, the network it is on becomes the whole of the boundary
 * — a tailnet address is a boundary, `0.0.0.0` on a café network is not. There
 * is deliberately no filter by source address on top: it would be weaker than
 * the network and would invite trusting it.
 *
 * The network is not the only way in. The person's own browser reaches
 * loopback from any page it has open, so a request from another site, or under
 * a name instead of an address, is refused before it is read (`intruder`).
 *
 * The registry is a base like any other and is always open: its `bases:` is the
 * list of connected projects, so asking it for the list means opening it first.
 * Without an argument it is the machine's own connections base.
 *
 * A shell, like every other entry point: it walks files, answers requests and
 * watches for changes. Every rule it applies belongs to the core. Importing it
 * starts nothing: `serve` does, and the CLI is what calls it.
 */
import { spawn } from "node:child_process";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { isIP } from "node:net";
import { type NetworkInterfaceInfo, homedir, networkInterfaces } from "node:os";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";

import { connectionScreenPage, spaPage } from "./assemble.ts";
import { writeAtomic } from "./atomic.ts";
import { outsideBase } from "../core/base.ts";
import { Refused, answerOf, sayRefusal } from "../core/refusal.ts";
import type { RefusalCode } from "../core/refusal.ts";
import type { Act, Connection, Roster } from "../core/connection-screen.ts";
import { LANGS, isLang, sayer, wordsFor } from "../core/words/index.ts";
import type { Lang } from "../core/words/index.ts";
import { REGISTRY_MADE, connect, create, disconnect, madeRegistry } from "./connections.ts";
import { declare, undeclare } from "./knowledge.ts";
import { admit } from "./notes.ts";
import { MAP_LAYOUT_FILES, MACHINE, REGISTRY } from "./paths.ts";
import { readOnlyAs, sorting, writable } from "./registry.ts";
import { knowledgeFiles, readAtlas, readSnapshot, readBase } from "./read-base.ts";
import { folders, leadsOutside, underCeiling, within } from "./walk.ts";
import { type Held, type Holding, createHeld } from "./serve/held.ts";
import { type Watching, createWatch } from "./serve/watch.ts";

/* ---------- the run's settings, from the environment ---------- */

/* Pages are told to reload when what they show changes, unless this server was
   started without it (KBDD_NO_RELOAD=1): it exists for the tests that are not
   about reloading, where a page reloading under a test makes every read a
   question about timing. A property of the run, not of a request. */
const PUSHES = process.env.KBDD_NO_RELOAD !== "1";

/* Where the walk may go, and no further.
 *
 * The home directory is the ceiling. Above it lie /etc and everybody else's
 * files, and a person looking for a project of theirs has no business being
 * walked through them by a list. Overridable so a test can put the ceiling
 * somewhere it owns. `KBDD_CEILING` and not `KBDD_HOME`: `paths.ts` already has
 * a `KBDD_HOME`, and it means the machine's own place for the tool. */
const CEILING = resolve(process.env.KBDD_CEILING || homedir());

/* The one thing a page cannot do for itself and a local server can: show a base
   where it lives. No path comes from the request — which base is in the address,
   and where that base is was settled when it was opened. Overridable so a test
   can watch what is run without a window appearing on somebody's screen. The
   rule worth watching is that the argument is the base's own root and never
   anything the request said. */
const OPENERS: Partial<Record<NodeJS.Platform, string>> = { darwin: "open", win32: "explorer" };
const OPENER = process.env.KBDD_OPENER || OPENERS[process.platform] || "xdg-open";

/* ---------- the server's state ---------- */

/* What one running server holds: the registry it was started with, the bases
   that registry names and which of them are open (held.ts), the watchers and
   the streams of changes (watch.ts), and the port it answers on. Made once by
   `serve`, and handed to every route. */
interface Server {
  registryRoot: string;
  holding: Holding;
  watching: Watching;
  port: number;
}

/* The list read again, and the watchers following it: every change of what is
   held ends here. */
function refresh(server: Server){
  server.holding.refresh();
  server.watching.follow(server.holding.all());
}

/* What `kbdd serve` was given; the CLI has already checked that each flag has
   a value. A registry named here is one a test owns. */
export interface ServeOptions {
  port: string | null;
  host: string | null;
  registry: string | null;
}

/* Starts the server. A setting it cannot use, or a registry it cannot read, is
   thrown with the sentence to print; a port that is taken is known only later,
   and ends the process with 2 here. */
export function serve(options: ServeOptions): void {
  /* A port is a whole number from 1 to 65535, and anything else is refused here,
     by the flag's name. Not a number would die in node's validation with a
     stack trace, and 0 — node's «any free port» — would listen somewhere and
     print `:0` in the line that says where. */
  const portArg = options.port ?? "4321";
  const port = Number(portArg);
  if (!/^\d+$/.test(portArg) || port < 1 || port > 65535)
    throw new Error(`--port wants a whole number from 1 to 65535, not ${portArg}`);
  const host = options.host ?? "127.0.0.1";

  /* The registry named on the command line is a registry by role, not by
     address: a test names one in a directory it owns, and the machine's own is
     only the default. Both may hold paths; a project may not (ADR-0006). Every
     use case is handed this one, so a name written in a project's `bases:` is
     answered by the list this process holds.

     The connections base comes with the tool and is made on the first run that
     needs it — but only when no registry was named. A registry named on the
     command line is one a test owns and has already written; conjuring one at a
     path somebody typed wrong would answer a mistake with an empty machine. */
  const registryRoot = options.registry ? resolve(options.registry) : REGISTRY;
  if (!options.registry){
    const { at, made } = madeRegistry(registryRoot);
    if (made) process.stdout.write(REGISTRY_MADE(at));
  }

  const server: Server = { registryRoot, holding: createHeld(registryRoot), watching: createWatch(PUSHES), port };
  refresh(server);

  createServer((request, response) => route(server, request, response))
    .on("error", (err: NodeJS.ErrnoException) => {
      /* Listening is the one thing that fails before a request comes, and node
         reports it as an unhandled 'error' event: twenty lines of stack for «the
         port is taken». One line, the port and the way out, and 2. */
      process.stderr.write(err.code === "EADDRINUSE"
        ? `port ${port} on ${host} is in use, by another kbdd serve or another server: `
          + "stop it, or start this one with --port and a free port\n"
        : `cannot answer on ${host}:${port}: ${err.message}\n`);
      process.exit(2);
    })
    .listen(port, host, () => {
      for (const address of reachable(host))
        process.stdout.write(`the bases are at http://${address}:${port}\n`);
      if (!LOOPBACK.has(host))
        process.stdout.write("anyone who can reach that address can edit notes, "
          + "connect bases and open folders here - there is no password\n");
      for (const base of server.holding.all())
        process.stdout.write(`  /${base.name}  ${base.root}\n`);
    });
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

/* Every address of this machine the server can be reached at, so nobody has to
   go looking for it to type on a phone. Bound to one address that is the answer;
   bound to 0.0.0.0 it is every interface there is, which is the thing worth
   seeing written out. */
const reachable = (host: string) => (host === "0.0.0.0" || host === "::"
  ? Object.values(networkInterfaces()).flat()
    .filter((i): i is NetworkInterfaceInfo => !!i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address)
  : [host]);

/* ---------- routing ---------- */

/* One request, as every route reads it. */
interface Ask {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
}

type ServerRoute = (server: Server, ask: Ask) => void | Promise<void>;
type BaseRoute = (server: Server, ask: Ask, base: Held) => void | Promise<void>;

/* The server's own pages, by path, for any method unless the route says
   otherwise. They answer before any base, so `connections.ts` refuses these
   words as connection words (`ROUTES`), and a test holds that list to this
   table. */
const SERVER_ROUTES: Record<string, ServerRoute> = {
  "/": connectionScreen,
  "/atlas": atlas,
  "/bases": bases,
  "/events": events,
  "/folders": walkFolders,
  "/inside": inside,
};

/* What a page of one base asks of the server, at `/<base>/<action>`, by method
   and action. Only an open base answers. */
const BASE_ROUTES: Record<string, BaseRoute> = {
  "PUT write": writeNote,
  "POST export": exportSnapshot,
  "POST reveal": reveal,
};

/* The order is the rule: who may ask; then the server's own pages; then an
   action of one base; then a file of one base; then the page of one base; and
   nothing else is here. */
async function route(server: Server, request: IncomingMessage, response: ServerResponse){
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const parts = url.pathname.split("/").filter(Boolean);
  const intrusion = intruder(request, parts, server.port);
  if (intrusion){ say(response, intrusion[0], intrusion[1]); return; }
  const ask: Ask = { request, response, url };

  if (Object.hasOwn(SERVER_ROUTES, url.pathname)){ await SERVER_ROUTES[url.pathname](server, ask); return; }

  const action = `${request.method} ${parts[1]}`;
  if (parts.length === 2 && Object.hasOwn(BASE_ROUTES, action)){
    const base = openBase(server, parts[0]);
    if (!base){ refusal(response, notOpen(parts[0]), 404); return; }
    await BASE_ROUTES[action](server, ask, base);
    return;
  }

  if (request.method === "GET" && parts.length > 2 && parts[1] === FILE_ROUTE){
    const base = openBase(server, parts[0]);
    const image = base ? imageOf(base, parts.slice(2)) : null;
    if (!image){ notHere(server, ask); return; }
    response.writeHead(200, { "content-type": image.type, ...IMAGE_HEADERS }).end(image.bytes);
    return;
  }

  const base = parts.length === 1 ? openBase(server, parts[0]) : undefined;
  if (!base){ notHere(server, ask); return; }
  await htmlPage(server, response, () => page(server, base));
}

/* A base answers only while it is open, and which are open is state of this
   process. The registry always is: `act` refuses to close it. */
function openBase(server: Server, name: string): Held | undefined {
  const base = server.holding.get(name);
  return base && base.open ? base : undefined;
}

/* Who may ask, before anything is asked.
 *
 * The person's own browser is a way in that the address does not close: a page
 * on any site can send a «simple» POST — `text/plain`, no preflight — to an
 * address on this machine, and a domain that resolves to 127.0.0.1 reaches
 * every page here by name (DNS rebinding). Three refusals close both, on any
 * `--host`:
 *
 * - `Host` is an IP literal or `localhost`. A rebinding attack needs a domain
 *   name; an address cannot be rebound. A machine's own name is refused too, and
 *   the refusal names the address to use instead.
 * - `Origin`, when a browser sends one, is this server. A page of this server
 *   sends its own; a page of any other site sends its site.
 * - A body is JSON and says so. A form or a «simple» request cannot send
 *   `application/json` across sites without a preflight this server never
 *   answers. */
const READS_A_BODY = new Set(["POST /bases", "PUT write", "POST export"]);

function intruder(request: IncomingMessage, parts: string[], port: number): [number, string] | null {
  const hostHeader = request.headers.host ?? "";
  const name = hostHeader.startsWith("[") ? hostHeader.slice(1, hostHeader.indexOf("]"))
    : hostHeader.replace(/:\d+$/, "");
  if (name !== "localhost" && !isIP(name))
    return [421, `this server answers to an address, not to the name '${name}': `
                 + `open it as http://127.0.0.1:${port} or by this machine's IP address`];
  const origin = request.headers.origin;
  if (origin !== undefined){
    let from = "";
    try { from = new URL(origin).host; } catch { /* `null` and the like: not this server */ }
    if (from !== hostHeader) return [403, `a page of ${origin} may not ask this server anything`];
  }
  const what = `${request.method} ${parts.length === 1 ? "/" + parts[0] : parts[1] ?? ""}`;
  const contentType = String(request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (READS_A_BODY.has(what) && contentType !== "application/json")
    return [415, "a request with a body sends it as application/json"];
  return null;
}

/* ---------- answers ---------- */

const say = (response: ServerResponse, code: number, text: string) =>
  response.writeHead(code, { "content-type": "text/plain; charset=utf-8" }).end(text);

const json = (response: ServerResponse, value: unknown) =>
  response.writeHead(200, { "content-type": "application/json; charset=utf-8",
                            "cache-control": "no-store" }).end(JSON.stringify(value));

const html = (response: ServerResponse, text: string) =>
  response.writeHead(200, { "content-type": "text/html; charset=utf-8",
                            "cache-control": "no-store" }).end(text);

/* What went wrong, as a refusal: one raised, or anything else as
   `server-failed` with the server's own words of it. */
const refusedOf = (err: unknown): Refused => (err instanceof Refused ? err
  : new Refused("server-failed", { why: String((err as Error | null)?.message || err) },
                String((err as Error | null)?.message || err)));

/* A refusal goes to a page that asked as its code and parameters, which the
   page says in its interface language (ADR-0019). The status still says what
   went wrong — 404 for a base that is not there, 500 for what nobody foresaw —
   because clients read it; only a refusal with no status of its own is 400.

   A few refusals carry a status of their own, whatever the route would answer
   for one it does not know: 403 is «understood, and not permitted», and
   re-sending the request will not help — the connection has to change first
   (ADR-0020); 413 is a body over the limit. */
const OWN_STATUS: Partial<Record<RefusalCode, number>> = { "base-read-only": 403, "body-too-large": 413 };
const refusal = (response: ServerResponse, err: unknown, status?: number) => {
  const refused = refusedOf(err);
  response.writeHead(OWN_STATUS[refused.code] ?? status ?? (err instanceof Refused ? 400 : 500),
                     { "content-type": "application/json; charset=utf-8" })
    .end(JSON.stringify(answerOf(refused)));
};

/* A page load that went wrong has no page to word it, so the server says it in
   the words of the screen at `/`: the registry's language. */
const worded = (server: Server, response: ServerResponse, status: number, err: unknown) =>
  say(response, status, sayRefusal(sayer(registryLanguage(server)), answerOf(refusedOf(err))));

const notHere = (server: Server, { response, url }: Ask) =>
  worded(server, response, 404, new Refused("not-here", { path: url.pathname }, "not here"));

/* A page built for a person. A refusal from the core is about the data, and
   the person reading it is the person who wrote the data. It belongs on the
   page, not only in a terminal they may not be looking at. */
async function htmlPage(server: Server, response: ServerResponse, build: () => Promise<string>){
  try { html(response, await build()); }
  catch (err){ worded(server, response, 500, err); }
}

const notOpen = (name: string) => new Refused("base-not-open", { name }, `no base is open at /${name}`);

/* The most a request body may hold. A note, a layout and an act of the
   connection screen are all far below it; without a limit, one large PUT from
   anybody the server answers could exhaust its memory. Past it the body is
   read to its end and not kept, and the answer is 413. */
const BODY_LIMIT = 10 * 1024 * 1024;
const body = (request: IncomingMessage) => new Promise<string>((done, fail) => {
  const chunks: Buffer[] = [];
  let size = 0;
  request.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size <= BODY_LIMIT) chunks.push(chunk);
    else chunks.length = 0;
  });
  request.on("end", () => (size > BODY_LIMIT
    ? fail(new Refused("body-too-large", { limit: String(BODY_LIMIT) },
                       `the request body is over ${BODY_LIMIT} bytes`))
    : done(Buffer.concat(chunks).toString("utf8"))));
  request.on("error", fail);
});

/* ---------- the server's own pages ---------- */

/* The connection screen, in the language the connections base declares. */
async function connectionScreen(server: Server, { response }: Ask){
  html(response, await connectionScreenPage(registryLanguage(server)));
}

/* The language the connection screen starts in: the words for the connections
   base's own declaration (ADR-0019). Read from the file at each request, as a
   hand edit of it should show on a reload; a registry that cannot be read
   speaks English rather than leaving the screen without a page. */
function registryLanguage(server: Server): Lang {
  try { return wordsFor(server.holding.declaration(server.registryRoot).language); } catch { return "en"; }
}

/* The atlas is a screen of the application, not a page of one base: addressed by
   its own name, and there is no second one (ADR-0006). The registry answers for
   it, because the atlas is the connections base's page and the connections base
   is the registry. It goes through the same error path as a base's page: on a
   path of its own, it could throw where nothing catches it, and the request
   would never finish. */
async function atlas(server: Server, ask: Ask){
  const registry = server.holding.get(server.holding.registryName());
  if (!registry){ notHere(server, ask); return; }
  await htmlPage(server, ask.response, () => atlasPage(server, registry));
}

/* The stream of changes a page listens to, for the bases it names. */
function events(server: Server, { request, response, url }: Ask){
  server.watching.listen(request, response, (url.searchParams.get("bases") ?? "").split(",").filter(Boolean));
}

/* The folder walk of the connection screen, held under the ceiling. */
function walkFolders(server: Server, { response, url }: Ask){
  json(response, folders(url.searchParams.get("at"), CEILING, (root) => nameOf(server, root)));
}

/* What a base under the walk calls itself, or null: the walk offers it in place
   of the folder's name (walk.ts). */
function nameOf(server: Server, root: string){
  try { return server.holding.declaration(root).name; } catch { return null; }
}

/* The walk inside one project, so its knowledge can be pointed at rather than
   typed. A base that is closed still answers: what it declares is a fact in a
   file, and being closed is state of this process. */
function inside(server: Server, { response, url }: Ask){
  const name = url.searchParams.get("base") ?? "";
  const base = server.holding.get(name);
  if (!base){ refusal(response, new Refused("unknown-base", { name }, `no base is called '${name}'`), 404); return; }
  json(response, within(base.root, url.searchParams.get("at")));
}

/* The list of bases for the connection screen, and the acts it asks for. Any
   other method finds no page: `bases` is no base's word. */
async function bases(server: Server, ask: Ask){
  const { request, response } = ask;
  if (request.method === "GET"){ answerRoster(server, response); return; }
  if (request.method !== "POST"){ notHere(server, ask); return; }
  try { act(server, JSON.parse(await body(request))); }
  /* A body that is not even JSON is the asker's fault: 400. */
  catch (err){ refusal(response, err, 400); return; }
  answerRoster(server, response);
}

/* The registry is edited by hand, and saved half-way it cannot be read. The
   screen then hears why, and the server goes on. */
function answerRoster(server: Server, response: ServerResponse){
  try { json(response, roster(server)); }
  catch (err){ refusal(response, err, 500); }
}

/* What the screen is told about the bases. Paths as they are on disk, because
   the person choosing a folder is choosing on disk. */
const roster = (server: Server): Roster => ({
  registry: server.holding.registryName(),
  ceiling: CEILING,
  /* So the screen can write a path the way a person does: `~/dev/…`. Not the
     ceiling: under `KBDD_CEILING=/srv/projects`, `~/foo` would name a folder
     that is not there. */
  home: homedir(),
  /* Where the machine's own things live, and whether they are kept. The screen
     shows the state of this machine, and this is part of it — a recommendation
     without an address is no use (ADR-0006). */
  machine: MACHINE,
  versioned: existsSync(join(MACHINE, ".git")),
  bases: server.holding.all().map((b) => ({ name: b.name, root: b.root, open: b.open,
                                            fixed: b.name === server.holding.registryName(),
                                            knowledge: b.knowledge, ...counted(b),
                                            readOnly: readOnlyAs(server.registryRoot, b.root) !== null })),
  sorting: sorting(server.registryRoot),
});

/* How many notes the declared list actually comes to, and what went wrong if it
 * comes to nothing.
 *
 * A declared path that is not on disk stops the base being built at all. Here it
 * is a line on the screen beside the list that caused it, rather than a server
 * error when the base is opened. */
function counted(base: Held): Pick<Connection, "notes" | "error"> {
  if (base.absent) return { notes: null, error: base.absent };
  try { return { notes: knowledgeFiles(base.root, base.knowledge).files.length, error: null }; }
  catch (err){ return { notes: null, error: String((err as Error).message || err) }; }
}

/* What a request is allowed to change, and by whose rule.
 *
 * Connecting, creating and disconnecting are not this file's: they are the same
 * acts however they were asked for, so they live in `connections.ts`
 * and this shell is one of three callers. What stays is what is
 * genuinely the server's — which bases this process holds open, and a write into
 * a project's own config. Every one of them ends by re-reading the registry,
 * because that is what this process is holding and a write nobody re-read is a
 * screen showing yesterday.
 */
function act(server: Server, asked: Act){
  const { holding, registryRoot } = server;
  const known = (name: string) => {
    const base = holding.get(name);
    if (!base) throw new Refused("unknown-base", { name }, `no base is called '${name}'`);
    return base;
  };

  /* The refusal is the caller's, because what the connections base is not
     available for differs by action: it cannot be closed because it holds the
     list, and its knowledge is not editable because it comes with the tool. One
     sentence for both would say something false about one of them. This one is
     about state of this process, so it stays here; the other lives with the
     rule it belongs to, in `knowledge.ts`. */
  if (asked.do === "open" || asked.do === "close"){
    const base = known(asked.name);
    if (base.name === holding.registryName())
      throw new Refused("registry-always-open", {}, "the connections base holds the registry and is always open");
    /* Nothing to open: the folder is not on this disk. */
    if (asked.do === "open" && base.absent) throw new Refused("base-absent", { root: base.root }, base.absent);
    base.open = asked.do === "open";
    refresh(server);
    return;
  }
  if (asked.do === "declare" || asked.do === "undeclare"){
    (asked.do === "declare" ? declare : undeclare)(registryRoot, known(asked.name).root, asked.path);
    refresh(server);
    return;
  }

  if (asked.do === "disconnect"){
    disconnect(registryRoot, asked.name);
    refresh(server);
    return;
  }

  /* The type says what the screen sends; the body is whatever arrived. */
  if (asked.do !== "create" && asked.do !== "connect")
    throw new Refused("unknown-action", { action: String((asked as { do: unknown }).do) },
                      `unknown action: ${(asked as { do: unknown }).do}`);
  if (asked.do === "create"){
    /* The type says it is a language; the body is whatever arrived. A base made
       from the screen declares the screen's language, and a screen that sent
       none, or one this tool has no words for, is refused rather than guessed. */
    if (!isLang(asked.language))
      throw new Refused("language-unknown", { language: String(asked.language), languages: LANGS.join(", ") },
                        `language is ${JSON.stringify(asked.language)}; the languages are ${LANGS.join(", ")}`);
    create(registryRoot, walked(asked.path), { name: asked.name, language: asked.language });
  } else {
    /* The type says it is true or false; the body is whatever arrived. Left
       out, it is false, as the agent's `read_only` is; anything else is
       refused rather than read as «no», because «no» is the writable base the
       person did not ask for (ADR-0012). */
    const readOnly: unknown = asked.readOnly ?? false;
    if (typeof readOnly !== "boolean")
      throw new Refused("read-only-not-yes-no", {}, "readOnly is true or false");
    connect(registryRoot, walked(asked.path), { name: asked.name, readOnly });
  }
  refresh(server);
}

/* The folder a request to connect or create names, held to the walk's bounds.
 *
 * The screen sends only a folder the walk showed it: a full path under the
 * ceiling. Any page can still send a request of its own, and the server is the
 * one that writes, so it holds the same bounds. An empty path would resolve to
 * the folder `kbdd serve` was started in, and a relative one would resolve from
 * there: neither is a folder the person chose. */
function walked(path: unknown): string {
  if (typeof path !== "string" || !path.trim()) throw new Refused("path-missing", {}, "no path was given");
  if (!isAbsolute(path) || !underCeiling(resolve(path), CEILING))
    throw new Refused("outside-the-walk", { path, ceiling: CEILING },
                      `${path} is not a folder the walk reaches: it takes a full path under ${CEILING}`);
  return resolve(path);
}

/* ---------- the files of one base ---------- */

/* The action under which a page is handed the project's images, at
   `/<base>/<this>/<path>`. Named once, for the route and for the page that is
   told where its files answer (`filesAt`, core/payload.ts). */
const FILE_ROUTE = "file";

/* What the server hands out as an image, by extension, and the type it says. */
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml",
};

/* Every image goes out under these. An SVG is a document when a browser is
   sent to its address, and a script in it would run as this server, which
   takes writes: the sandbox and the empty policy leave it a picture. The type
   is not guessed again by the browser, and a page of another site is not
   given the file to show. Not kept: the file may change under the page. */
const IMAGE_HEADERS = {
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "x-content-type-options": "nosniff",
  "cross-origin-resource-policy": "same-origin",
  "cache-control": "no-store",
};

/* An image of the project that a note of the base shows (`![alt](src)`), or
 * null when there is nothing here to hand out.
 *
 * A page asks for it by the path from the base's root, each name encoded. It
 * is a file of the project and not of the knowledge, as the file a link may
 * lead to is (`hasFile`): a README shows a picture from `docs/`. So the rule
 * is not «declared» but «an image, inside the base»: an extension of the
 * list above, and a path that stays inside the base on disk. The disk alone is
 * asked (`leadsOutside`): it answers for a path that climbs, for one that
 * starts at the root of the disk and for a link on the way that leads out, and
 * a second test by the spelling would only repeat it. A folder named like an
 * image is not read, so it is not here either. One answer for every refusal,
 * so the route does not tell a file that is there and refused from one that
 * is not.
 */
function imageOf(base: Held, names: string[]): { type: string; bytes: Buffer } | null {
  let path: string;
  try { path = names.map((name) => decodeURIComponent(name)).join("/"); } catch { return null; }
  const extension = extname(path).slice(1).toLowerCase();
  if (!Object.hasOwn(IMAGE_TYPES, extension)) return null;
  if (leadsOutside(base.root, path)) return null;
  try { return { type: IMAGE_TYPES[extension], bytes: readFileSync(join(base.root, path)) }; }
  catch { return null; }
}

/* ---------- the pages of one base ---------- */

async function page(server: Server, base: Held){
  const { holding, registryRoot, watching } = server;
  const { payload } = readBase(registryRoot, base.root, holding.addresses([base.root]));
  /* The page of a base this machine reads only shows no way to edit it: the
     write would be refused here anyway, and a button that only ever fails is a
     fault the person meets (ADR-0012). */
  /* And it is told where the project's files answer, for the images its notes
     show. */
  const told = { ...payload, filesAt: `/${base.name}/${FILE_ROUTE}/` };
  const text = await spaPage(readOnlyAs(registryRoot, base.root) !== null ? { ...told, readOnly: true } : told);
  return text.replace("</body>", watching.live([base.name]) + "</body>");
}

/* The atlas, and there is one (ADR-0006).
 *
 * The atlas draws the connections base, in the singular: one page. An
 * atlas per base, at `/<base>/atlas`, would mean an atlas layout file in every
 * base and an atlas link on every row of the connection screen. There is one
 * atlas because there is one question it answers: which projects are connected
 * and what they touch on.
 *
 * It shows more than one base, so it is told about a change in any of them —
 * that is the one page for which a neighbour's change is its own news. */
async function atlasPage(server: Server, base: Held){
  const { holding, registryRoot, watching } = server;
  /* Only the bases that are open are drawn. Closing one is a real action and
     has to be visible; an atlas that still drew it would make «closed» mean
     nothing. Which ones are open is asked by root, and so is where each of them
     answers: this base's word for a neighbour and the registry's word for the
     same folder are two different words. */
  const near = new Map<string, Held>();
  for (const neighbour of base.near){
    const held = holding.heldAt(neighbour.root);
    if (held) near.set(neighbour.name, held);
  }
  const held = [...near.values()];
  /* `base.name` is the registry's word for it: where the page sends its writes.
     What the base calls itself, the atlas reads from the base (ADR-0018). */
  const payload = readAtlas(registryRoot, base.root, base.name, (name) => `/${near.get(name)!.name}`,
                            new Set(near.keys()),
                            holding.addresses([base.root, ...held.map((b) => b.root)]));
  const text = await spaPage(payload);
  /* And the page is told about a change in a neighbour by the name the server
     announces it under, which is the registry's. */
  return text.replace("</body>", watching.live([base.name, ...held.map((b) => b.name)]) + "</body>");
}

/* The files a page may create; every other target has to exist already, because
   the page can only ever save a note it opened. */
const LAYOUTS = new Set(MAP_LAYOUT_FILES);

/* A page's save: a note it opened, or the map's layout. */
async function writeNote(server: Server, { request, response }: Ask, base: Held){
  try {
    /* First, for the layout as for a note: both are writes into the base. */
    writable(server.registryRoot, base.root);
    const { path, text, was } = JSON.parse(await body(request));
    const refused = pathRefusal(base, path);
    if (refused){ refusal(response, refused); return; }
    if (typeof text !== "string"){ refusal(response, new Refused("text-missing", {}, "text is missing")); return; }
    /* A note meets the rules an agent's write meets, before the file changes
       (shell/notes.ts); the layout is the map's file and is no note. */
    if (LAYOUTS.has(path)){
      write(server, base, path, text);
      response.writeHead(204).end();
      return;
    }
    let files: string[];
    try { files = admit(server.registryRoot, base.root, path, text,
                        typeof was === "string" ? was : undefined).becomes.files; }
    catch (notAdmitted){ refusal(response, notAdmitted); return; }
    write(server, base, path, text);
    /* Which targets of the note are files of the project: only this side
       sees the disk, and the page draws them as files, not as broken. */
    json(response, { files });
  } catch (err){
    refusal(response, err, 500);
  }
}

/* What a page is allowed to write, and why each rule is here.

   The path is relative to the base that owns the note and stays inside it: `..`
   and an absolute path are the whole attack surface of an endpoint like this,
   and a server on localhost is still a server. The server holds several bases,
   so the root is the root of the base whose note is being edited, not one root
   of the process.

   Beyond that the target must be a note that already exists - the reader can
   only save what it opened - or a layout file, which the map creates the first
   time a node is dragged. */
function pathRefusal(base: Held, path: unknown): Refused | null {
  if (typeof path !== "string" || !path) return new Refused("path-missing", {}, "path is missing");
  const outside = outsideBase(path);
  if (outside) return outside;
  const full = resolve(base.root, path);
  if (full !== join(base.root, path))
    return new Refused("path-resolves-outside", { path }, `path does not resolve inside the base: ${path}`);
  /* And the disk: a symbolic link inside the base can lead out of it. */
  const away = leadsOutside(base.root, path);
  if (away) return away;
  if (LAYOUTS.has(path)) return null;
  if (!path.endsWith(".md"))
    return new Refused("not-writable", { path }, `only notes and the layout are writable, not ${path}`);
  if (!existsSync(full))
    return new Refused("no-such-note", { base: base.name, path }, `no such note in ${base.name}: ${path}`);
  return null;
}

function write(server: Server, base: Held, path: string, text: string){
  const full = join(base.root, path);
  const topmostMade = mkdirSync(dirname(full), { recursive: true });
  writeAtomic(full, text);
  server.watching.wrote(base.name, path);
  /* And every folder the write had to make. The first drag in a base writes its
     layout where no `map/` is yet, and the watcher hears the folder appear as a
     change of its own: marked on the file alone, every first drag would reload
     the page that made it. */
  if (topmostMade)
    for (let dir = dirname(path); dir !== "."; dir = dirname(dir)){
      server.watching.wrote(base.name, dir);
      if (join(base.root, dir) === topmostMade) break;
    }
}

/* A snapshot of a selection: put together here by the rules that build the
   map and handed back. Nothing is written on this side — the browser saves
   the file where the person chooses, and a path of their choosing is neither
   this tool's place nor one the project named (ADR-0001, ADR-0018). */
async function exportSnapshot(server: Server, { request, response }: Ask, base: Held){
  try {
    const { ids, positions, language } = JSON.parse(await body(request));
    if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === "string")){
      refusal(response, new Refused("nothing-selected", {}, "nothing is selected")); return;
    }
    /* The language the page was speaking when the person cut it.
       Anything else is not trusted: the snapshot then speaks the base's own. */
    html(response, await spaPage(readSnapshot(server.registryRoot, base.root, ids, positions ?? {},
                                              isLang(language) ? language : undefined)));
  } catch (err){
    refusal(response, err, 500);
  }
}

function reveal(_server: Server, { response }: Ask, base: Held){
  spawn(OPENER, [base.root], { detached: true, stdio: "ignore" }).unref();
  response.writeHead(204).end();
}
