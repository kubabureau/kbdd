/**
 * The bases over http, the way a person works in them.
 *
 * Everything else in this suite opens a file, because that is how a person
 * opens the artefact. This one opens a server, because that is how a person
 * works in the base: a page opened from a file writes to a folder only
 * through File System Access, which Safari and Firefox refuse, and the server
 * writes for every browser (ADR-0015).
 *
 * The registry is named on the command line, and it is the fixture that lives in
 * the repository rather than the machine's own connections base — that one holds
 * whatever is connected on this machine and is not there at all on a fresh clone
 * (ADR-0006). It declares two bases inside this repository: the tool's own corpus
 * at /kbdd, and a small neighbour at /neighbour whose notes write `tool:` for the
 * very same folder the registry calls `kbdd`. Those two words are allowed to
 * differ, and here they do on purpose (ADR-0007).
 *
 * The fixture carries that asymmetry on purpose: the property is worth more
 * than any one example of it.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect } from "./words.ts";
import { existsSync, readFileSync, utimesSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { Roster } from "../core/connection-screen.ts";
import type { AtlasNote } from "../core/payload.ts";
import path from "node:path";
import { PORT, ROOT, errorsOf, localAddress, makeBase, payload, scratch, serve, url } from "./helpers.ts";

/* The registry the server is handed, and it is the machine the tests own —
   generated beside the fixtures and pointed at by KBDD_HOME. Not the atlas
   fixture wearing the registry's hat: a project names its neighbours rather
   than pointing at them, names are answered by one registry, and there cannot
   be two of it (ADR-0007). */
const FIXTURE = "tests-e2e/machine/connections";

/* The payload minus what a built file cannot be expected to carry.
 *
 * Where a name written in a link answers is a fact about this machine and about
 * what is open on it, so the server knows it and the artefact cannot.
 *
 * The node positions are dropped for a different reason: the server reads them
 * off the disk on every request, the artefact carries the ones that were there
 * when it was built, and between those two moments anybody may drag a node —
 * this base is the tool's own corpus and somebody's map of it may be open right
 * now. Comparing them would fail this test for that, which reads as a flake and
 * is a person working. Which file the positions come from is the part that
 * belongs to this test, and `layout.path` still says it.
 *
 * Where the project's files answer is dropped for the first reason: it is a
 * fact about where the page stands, the server's route for one and the folder
 * above for the other (`filesAt`, core/payload.ts).
 *
 * Everything else must agree exactly. */
const alike = (data: { bases: unknown; layout: { path: string }; filesAt?: string }) => {
  const { bases, layout, filesAt, ...rest } = data;
  return { ...rest, layout: { path: layout.path } };
};

let server: ChildProcess;
let ORIGIN: string;

test.beforeAll(async () => {
  /* Live reload off: left on, it is a flake that looks like several. A reload
     is pushed to every page this server holds, and the tests below run in
     parallel: when one of them changes a file, the page another is in the
     middle of asking about navigates out from under it — «Execution context was
     destroyed». The one test that is about reloading brings its own server,
     further down. */
  ({ server, origin: ORIGIN } = await serve(FIXTURE, PORT.serve + test.info().workerIndex,
                                        ROOT, { KBDD_NO_RELOAD: "1" }));
});

test.afterAll(() => server?.kill());

test("the served page is the artefact, built from the files as they are", async ({ page }) => {
  const errors = errorsOf(page);
  /* The neighbour rather than the tool's own corpus, because this test asks two
     things at once and only one base answers both: that the served payload is
     the built one, and that a neighbour it declares is actually addressed. The
     tool's corpus declares no neighbour, so there the second half
     would ask nothing. */
  await page.goto(`${ORIGIN}/neighbour`);
  expect(errors).toEqual([]);

  const built = payload("tests-e2e/atlas-neighbour/.kbdd/kb.html");
  const served = await page.evaluate(() => window.__kbdd.DATA);
  expect(served.notes.length).toBe(built.notes.length);
  expect(served.title).toBe(built.title);
  /* The same payload, not a similar one: the server reads the base through the
     same core the build does, so a difference here is a second implementation. */
  expect(JSON.stringify(alike(served))).toBe(JSON.stringify(alike(built)));

  /* The names are the same on both sides — they are what tells `tool:` from
     a URL scheme, and that is a fact about the base. The addresses are not: the
     file has none at all, and every one the server gives is a base it holds. */
  expect(Object.keys(served.bases)).toEqual(Object.keys(built.bases));
  expect(Object.values(built.bases)).toEqual(Object.values(built.bases).map(() => null));
  const roster: Roster = await (await page.request.get(`${ORIGIN}/bases`)).json();
  const open = new Set(roster.bases.filter((b) => b.open).map((b) => `/${b.name}`));
  const addressed = Object.values(served.bases).filter(Boolean) as string[];
  expect(addressed.length).toBeGreaterThan(0);
  for (const at of addressed) expect([at, open.has(at)]).toEqual([at, true]);
});

/* The neighbour declares the tool's corpus as `tool`; the registry answers for
   that same folder at `/kbdd`. Nothing makes the two words agree — the first
   belongs to the base that writes the link, the second to the registry — and
   matching them by name loses the neighbour without a word (ADR-0007). */
test("a neighbour is found by its root, under whatever name the base calls it",
  async ({ page }) => {
  await page.goto(`${ORIGIN}/neighbour`);
  const bases = await page.evaluate(() => window.__kbdd.DATA.bases);
  expect(bases.tool).toBe("/kbdd");
});

/* One atlas, because there is one question it answers: which projects are
   connected and what they touch on. A page of a single base beside its
   neighbours is not a smaller version of that question but a different one, and
   giving every base its own would leave an atlas layout in every base and an
   atlas link on every row of the connection screen (ADR-0006). */
test("the atlas is one screen, and no base has one of its own", async ({ page }) => {
  await page.goto(`${ORIGIN}/atlas`);
  const foreign = await page.evaluate(() =>
    window.__kbdd.DATA.notes.filter((n) => (n as AtlasNote).foreign).length);
  expect(foreign).toBeGreaterThan(0);

  for (const gone of ["neighbour", "kbdd", "atlas-fixture"])
    expect([gone, (await page.request.get(`${ORIGIN}/${gone}/atlas`)).status()])
      .toEqual([gone, 404]);
});

/* The atlas draws a neighbour's own notes, and those notes write names of their
   own — `tool` in a note of the neighbour, for the folder the registry calls
   `kbdd`. Those names have to answer here too, or a link is dead on the one page
   that shows both of its ends. */
test("on the atlas the neighbours' own names answer as well", async ({ page }) => {
  await page.goto(`${ORIGIN}/atlas`);
  const bases = await page.evaluate(() => window.__kbdd.DATA.bases);
  expect(bases.neighbour).toBe("/neighbour");
  expect(bases.kbdd).toBe("/kbdd");
  /* Written by the neighbour about the same folder the registry calls `kbdd`,
     and answering all the same. */
  expect(bases.tool).toBe("/kbdd");
});

/* And what all of it is for: standing in one base, a link into another opens it
   there. Read, not edited — the note belongs to the base that owns it. */
test("a link into a neighbour opens that base on the note it names", async ({ page }) => {
  await page.goto(`${ORIGIN}/neighbour`);
  const found = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const host = document.createElement("div");
    for (const n of DATA.notes){
      host.innerHTML = md(n.body, n.path);
      if (host.querySelector("a.wl.other[href]")) return n.id;
    }
    return null;
  });
  expect(found).not.toBeNull();

  await page.evaluate((s) => window.__kbdd.open(s, false), found!);
  await page.locator("#body a.wl.other[href]").first().click();
  await page.waitForURL(/\/kbdd\?note=/);

  const wanted = new URL(page.url()).searchParams.get("note");
  await expect(page.locator("#rpath")).toHaveText(wanted!);
  await expect(page.locator("body")).not.toHaveClass(/editing/);
});

/* The page is assembled by one function, not by a copy of it living in the
   server. A copy drifts: one that replaces only the first `__TITLE__` of the two
   in the template leaves every served page carrying the placeholder where its own
   name belongs. */
test("the served page is titled, in both places the template names", async ({ page }) => {
  await page.goto(`${ORIGIN}/kbdd`);
  await expect(page.locator("#brand")).toContainText(payload(".kbdd/kb.html").title);
  expect(await page.title()).toBe(payload(".kbdd/kb.html").title);
  /* Without the payload: it is the base's own text, and a note may quote the
     placeholder. */
  const frame = (await page.content()).replace(/<script id="payload"[\s\S]*?<\/script>/, "");
  expect(frame).not.toContain("__TITLE__");
});

test("the map works there, without a folder to connect", async ({ page }) => {
  await page.goto(`${ORIGIN}/kbdd`);
  await expect(page.locator("#nodes .node").first()).toBeVisible();
  await page.locator("#nodes .node circle").first().click();
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await expect(page.locator("#chips .chip")).toHaveCount(
    Object.keys(payload(".kbdd/kb.html").groups).length);
});

/* Every base through the same process, checked the same way: the path in the URL
   is what decides which root is read, and getting it wrong would serve one
   payload under every name.

   Which bases those are is asked of the server, not written here — they come
   from the registry, and the registry is edited from the connection screen. */
test("each base is served from its own root, not from the registry's",
  async ({ page }) => {
  const roster: Roster = await (await page.request.get(`${ORIGIN}/bases`)).json();
  const others = roster.bases.filter((b) => !b.fixed);
  expect(others.length).toBeGreaterThan(0);
  for (const base of others){
    await page.goto(`${ORIGIN}/${base.name}`);
    const served = await page.evaluate(() => window.__kbdd.DATA);
    expect(JSON.stringify(alike(served)))
      .toBe(JSON.stringify(alike(payload(path.relative(ROOT, path.join(base.root, ".kbdd/kb.html"))))));
  }
});

/* The way back to the list, and only where there is a list to go back to.
   Opened from a file the page has nothing behind it — it is a copy
   somebody was given, and a link to `/` from it leads into whatever happens to
   be running there. */
test("a served base offers the way back to the list, and the artefact does not",
  async ({ page }) => {
  await page.goto(`${ORIGIN}/kbdd`);
  await page.locator("#nav a[href='/']").click();
  await expect(page.locator("#bases")).toBeVisible();

  await page.goto(url(".kbdd/kb.html"));
  await page.waitForSelector("#nodes .node");
  await expect(page.locator("#nav a")).toHaveCount(0);
});

/* Which interface the server answers on.
 *
 * It has no authentication and does not want any: everything that reaches it may
 * edit notes and open folders on this machine. So the address it is bound to is
 * the whole of the boundary, loopback is the default, and opening another one is
 * something a person types out and is told about (ADR-0006).
 */
const outside = localAddress();

test("loopback by default, and --host opens the address it is given", async () => {
  test.skip(!outside, "this machine has no address on a local network");
  const port = PORT.host + test.info().workerIndex * 2;

  /* Killed in `finally`, or a failing assertion leaves the port held and every
     later run of this test fails on it instead of on what broke. */
  const shut = await serve(FIXTURE, port);
  try {
    /* Bound to loopback, the port is not answered on any other address this
       machine has. */
    await expect(fetch(`http://${outside}:${port}/`)).rejects.toThrow();
    expect(shut.told.out).not.toContain("no password");
  } finally { shut.server.kill(); }

  const open = await serve(FIXTURE, port + 1, ROOT, {}, ["--host", outside!]);
  try {
    expect((await fetch(`http://${outside}:${port + 1}/`)).status).toBe(200);
    /* And says what it has done, because nothing else will. */
    await expect.poll(() => open.told.out, { timeout: 5000 }).toContain("no password");
    expect(open.told.out).toContain(`http://${outside}:${port + 1}`);
  } finally { open.server.kill(); }
});

// The point of serving rather than building: an agent edits a note and the map
// on screen is the map of the note as it now is.
test("a change on disk reaches the open page", async ({ page }) => {
  /* Its own server and its own base, and the only one in this file with live
     reload left on.
   *
   * Not a file in this repository under the shared server: every worker runs a
   * server over the same repository, so the push would go to pages that belong
   * to other tests, and a test asserting on a page it does not own fails for
   * reasons it cannot name. Here the base is a scratch one nobody else can see,
   * so what this broadcast reaches is exactly one page: this one. */
  const dir = scratch();
  makeBase(path.join(dir, "registry"),
           { bases: { alone: "../alone" }, notes: { "README.md": "# Реестр\n" } });
  makeBase(path.join(dir, "alone"), { notes: { "README.md": "# Один\n" } });
  const own = await serve("registry", PORT.reload + test.info().workerIndex, dir);
  try {
    await page.goto(`${own.origin}/alone`);
    await expect(page.locator("#nodes .node").first()).toBeVisible();
    const seen = page.waitForEvent("load", { timeout: 15000 });
    // Touched, not written: the watcher reacts to the file changing, and what
    // the change is does not matter to it.
    const now = new Date();
    utimesSync(path.join(dir, "alone", "README.md"), now, now);
    await seen;
    await expect(page.locator("#nodes .node").first()).toBeVisible();
  } finally { own.server.kill(); }
});

/* What the page asked the server to write is not news to the page. The first
   drag in a base writes its layout into a folder that is not there yet, and the
   watcher hears the folder appear: with the mark on the file alone, every first
   drag would reload the page — and, under load, the page of whatever test comes
   next. Listened to without a browser, because the question is what the server
   says, and a browser would add only a race. */
test("the server's own first write of a layout is not news to the page", async () => {
  const dir = scratch();
  makeBase(path.join(dir, "registry"),
           { bases: { alone: "../alone" }, notes: { "README.md": "# Реестр\n" } });
  makeBase(path.join(dir, "alone"), { notes: { "README.md": "# Один\n" } });
  const own = await serve("registry", PORT.quiet + test.info().workerIndex, dir);
  const ctl = new AbortController();
  let said = 0;
  const listening = fetch(`${own.origin}/events?bases=alone`, { signal: ctl.signal })
    .then(async (res) => {
      for await (const chunk of res.body!) if (Buffer.from(chunk).toString().includes("changed")) said++;
    }).catch(() => {});
  const quiet = (ms: number) => new Promise((done) => setTimeout(done, ms));
  try {
    await quiet(300);
    const answer = await fetch(`${own.origin}/alone/write`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: ".kbdd/data/map/layout.json", text: "{\"nodes\":{}}\n" }),
    });
    expect(answer.ok).toBe(true);
    await quiet(1500);
    expect(said).toBe(0);
    /* And the listener hears at all: a change nobody asked this server for. */
    const now = new Date();
    utimesSync(path.join(dir, "alone", "README.md"), now, now);
    await expect.poll(() => said, { timeout: 10000 }).toBeGreaterThan(0);
  } finally {
    ctl.abort(); await listening; own.server.kill();
  }
});

/* A request with the headers a browser or a rebinding attack would send, which
   `fetch` will not let a test set: `Host` is the client's to choose there. */
const asked = (origin: string, at: string, { method = "GET", headers = {}, body }:
               { method?: string; headers?: Record<string, string>; body?: string } = {}) =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    const to = new URL(at, origin);
    const req = httpRequest({ host: to.hostname, port: to.port, path: to.pathname + to.search, method, headers },
                            (res) => {
                              let text = "";
                              res.on("data", (chunk) => { text += chunk; });
                              res.on("end", () => done({ status: res.statusCode ?? 0, text }));
                            });
    req.on("error", fail);
    if (body) req.write(body);
    req.end();
  });

/* The person's own browser is the way in. A page on any site can send
   a «simple» POST — `text/plain`, no preflight — to an address on this machine,
   and a server that reads its body as JSON whatever it is called lets a base be
   made in any folder from a web page. And a domain that resolves to 127.0.0.1
   reaches every page here by name — DNS rebinding. */
test("a request from another site is refused, and nothing is made", async () => {
  const dir = scratch();
  const make = JSON.stringify({ do: "create", path: dir, name: "made-from-a-web-page", language: "en" });
  const host = new URL(ORIGIN).host;

  const foreign = await asked(ORIGIN, "/bases", { method: "POST", body: make,
    headers: { "content-type": "text/plain", origin: "http://evil.example", host } });
  expect(foreign.status).toBe(403);

  const plain = await asked(ORIGIN, "/bases", { method: "POST", body: make,
    headers: { "content-type": "text/plain", host } });
  expect(plain.status).toBe(415);
  expect(existsSync(path.join(dir, ".kbdd"))).toBe(false);

  const rebound = await asked(ORIGIN, "/", { headers: { host: `evil.example:${new URL(ORIGIN).port}` } });
  expect(rebound.status).toBe(421);
  expect((await asked(ORIGIN, "/kbdd", { headers: { host: `evil.example:${new URL(ORIGIN).port}` } })).status).toBe(421);
});

test("this machine's own names and the page's own requests still pass", async ({ page }) => {
  const port = new URL(ORIGIN).port;
  for (const name of [`localhost:${port}`, `127.0.0.1:${port}`])
    expect((await asked(ORIGIN, "/", { headers: { host: name } })).status).toBe(200);
  /* A same-origin request from the page, with the Origin a browser sends. */
  expect((await asked(ORIGIN, "/bases", { method: "POST",
    body: JSON.stringify({ do: "open", name: "neighbour" }),
    headers: { "content-type": "application/json", origin: ORIGIN, host: new URL(ORIGIN).host } })).status).toBe(200);
  await page.goto(`${ORIGIN}/`);
  await expect.poll(async () => (await page.evaluate(async () => (await fetch("/bases")).status))).toBe(200);
});

/* A note the page saves meets the rules an agent's write meets: a type the base
   declared, links that land, what the base requires. A server that writes
   whatever it is sent leaves `kbdd check` red afterwards over a save nobody was
   told about; the rule lives in one use case both shells call
   (shell/notes.ts). */
test("a save the base would refuse is refused before the file changes", async () => {
  const dir = scratch();
  makeBase(path.join(dir, "registry"),
           { bases: { alone: "../alone" }, notes: { "README.md": "# Реестр\n" } });
  makeBase(path.join(dir, "alone"), { notes: { "README.md": "# Один\n" } });
  const own = await serve("registry", PORT.admit + test.info().workerIndex, dir);
  const put = (text: string) => fetch(`${own.origin}/alone/write`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: "README.md", text }),
  });
  try {
    const typed = await put("---\ntype: nonsense\n---\n\n# Один\n");
    expect(typed.status).toBe(400);
    /* A refusal is sent as its code, which the page says in its own words. */
    const said = await typed.json();
    expect(said.refused).toBe("type-undeclared");
    expect(said.params.type).toBe("nonsense");
    const linked = await put("# Один\n\nСм. [пропавшую](missing.md).\n");
    expect(linked.status).toBe(400);
    expect(await linked.text()).toContain("missing.md");
    expect(readFileSync(path.join(dir, "alone", "README.md"), "utf8")).toBe("# Один\n");
    expect((await put("---\ntype: note\n---\n\n# Один\n")).status).toBe(200);
  } finally { own.server.kill(); }
});

/* A line of the registry whose folder has gone is a circumstance, not a defect:
   `kbdd check` and `kbdd bases` call it `absent` (ADR-0009). The server holds it as absent:
   listed, saying why, and not served — so it neither refuses to start over it
   nor answers a write to the registry with 400 because another line is
   stale. */
test("a base the registry names and the disk has not got is absent, and the server stands", async () => {
  const dir = scratch();
  makeBase(path.join(dir, "registry"),
           { bases: { alone: "../alone", gone: "../nowhere" }, notes: { "README.md": "# Реестр\n" } });
  makeBase(path.join(dir, "alone"), { notes: { "README.md": "# Один\n" } });
  const own = await serve("registry", PORT.absent + test.info().workerIndex, dir);
  try {
    const roster = await (await fetch(`${own.origin}/bases`)).json() as Roster;
    const gone = roster.bases.find((b) => b.name === "gone");
    expect(gone?.open).toBe(false);
    expect(gone?.error).toBeTruthy();
    expect((await fetch(`${own.origin}/gone`)).status).toBe(404);
    expect((await fetch(`${own.origin}/alone`)).status).toBe(200);
    /* And the list can still be written: closing a base re-reads it. */
    const closed = await fetch(`${own.origin}/bases`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ do: "close", name: "alone" }),
    });
    expect(closed.status).toBe(200);
  } finally { own.server.kill(); }
});
