/* What the browser specs share: the ports they listen on, the built pages they
   open, and the scratch bases and servers they make. */
import type { Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { AtlasPayload, Payload } from "../core/payload.ts";
import { BASE_FILE } from "../shell/paths.ts";

/**
 * Every port the suite listens on, allotted in one place.
 *
 * A block of a hundred per purpose, plus the index of the worker asking: the
 * suite runs fully parallel, so the tests of one file land in several workers at
 * once and each of them starts a server.
 *
 * Here rather than in the files, because a file choosing its own number cannot
 * see the others choose theirs — one number chosen twice puts a server behind a
 * page that belongs to another test, which reads as a flake and is not one.
 *
 * A block also has to answer for the numbers it does not use. `5000` is skipped
 * because `5060` and `5061` are in it: those are SIP, and the browser refuses a
 * page there with ERR_UNSAFE_PORT before it connects to anything — which reads
 * as a server that would not start, and names the wrong thing. No worker index
 * reaches sixty, but a block is spent by hand as well: `host` already takes two
 * of its numbers per worker. `ports.spec.ts` asks the browser about every number
 * every block here can hand out.
 */
export const PORT = {
  write: 4400,
  serve: 4500,
  host: 4600,        // two per worker: bound to loopback, then to an address
  reload: 4700,      // its own, so what it broadcasts reaches nobody else
  bases: 4800,
  atlas: 4900,
  own: 5100,
  far: 5200,
  knowledge: 5300,
  nav: 5400,
  connect: 5500,     // not 5000: that block holds 5060 and 5061 — see above
  named: 5600,       // a registry calling itself by another name than its folder
  export: 5700,
  quiet: 5800,       // a server's own writes, heard by nobody but the test
  planes: 5900,      // the second plane's served pages
  absent: 6300,        // a registry line whose folder has gone
  admit: 6200,       // a note the page saves meets the rules an agent's write meets
  /* The atlas fixture, served: one block per spec that reads it, because a
     spec kills its server when it ends and the next one in the same worker
     must not race it for the port. */
  fixtureAtlas: 6100,
  phone: 6400,       // the bar at the width of a phone
  language: 6700,
  touch: 6800,
  readOnly: 6900,    // a base this machine connected read-only (ADR-0012)
  images: 7000,      // a base whose notes show images of the project
  categories: 7100,  // a registry that sorts its bases (ADR-0027)
};

export const ROOT = fileURLToPath(new URL("../", import.meta.url));

/* This machine's address on its local network: a private IPv4 on an interface
   that is not a tunnel. Not the first address that is not loopback — with a VPN
   up that is the tunnel's, which this machine cannot reach itself, and a test
   of --host would go red over a server that is listening. A private address on
   a real interface is one the machine always reaches. Undefined when there is
   none, and the caller skips. */
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const TUNNEL = /^(utun|tun|tap|ppp|ipsec|wg)/;
export const localAddress = (interfaces = os.networkInterfaces()) => Object.entries(interfaces)
  .filter(([name]) => !TUNNEL.test(name))
  .flatMap(([, all]) => all ?? [])
  .find((i) => i.family === "IPv4" && !i.internal && PRIVATE.test(i.address))?.address;

/** file:// URL of a built artefact, so a test opens it the way a person does. */
export const url = (rel: string) => "file://" + path.resolve(ROOT, rel);

export const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), "utf8");

export const exists = (rel: string) => fs.existsSync(path.resolve(ROOT, rel));

/**
 * The markup without the embedded payload.
 *
 * Static checks look for what the page must NOT contain — an external script
 * tag, a remote URL. The payload is the base's own prose, and a note
 * that quotes `<script src="https://…">` is text, not a tag. Scanning the whole
 * file confuses the two, and a false alarm like that makes a red run mean
 * nothing.
 */
/* What the tool put around the base's text, with the text taken out: the
   payload carries the notes, and a link or a quoted command in a note is not
   the frame's. */
export const chrome = (rel: string) => read(rel)
  .replace(/<script id="payload"[\s\S]*?<\/script>/, "");

/** The payload as the page parses it. Throws on an unreplaced placeholder.
    A base's page by default; an atlas says so. */
export const payload = <T extends Payload | AtlasPayload = Payload>(rel: string): T => {
  const raw = read(rel).match(/<script id="payload"[^>]*>([\s\S]*?)<\/script>/);
  if (!raw) throw new Error(`${rel} carries no payload`);
  return JSON.parse(raw[1].replace(/<\\\//g, "</"));
};

/** Every page the tool writes as a file. Self-containment is checked on all of them. */
export const BUILT_PAGES = [
  ".kbdd/kb.html",
];

/**
 * A search query that narrows the graph without emptying it, found by asking the
 * page rather than by writing a word from the prose into the test. Notes get
 * added and renamed; a literal here would be a second place to keep in step.
 */
export const narrowingQuery = async (page: Page, total: number) => {
  const ids = await page.evaluate(() => window.__kbdd.DATA.notes.map((n) => n.id));
  for (const id of ids) {
    await page.fill("#q", id);
    const shown = await page.evaluate(() => window.__kbdd.SHOWN.size);
    if (shown > 0 && shown < total) return id;
  }
  throw new Error("nothing in the base narrows the graph");
};

/* A finger on the glass; one without an id is numbered by its place. */
interface Point { x: number; y: number; id?: number }

/**
 * A hand: touch points the browser turns into pointer events, as a real one is.
 *
 * Dispatched through the browser's own input pipeline rather than synthesised as
 * DOM events, because what a finger gets is decided before any handler runs —
 * `touch-action` says whether the gesture belongs to the page or to the element,
 * and a synthetic `pointermove` bypasses exactly that decision.
 */
export async function hand(page: Page){
  const cdp = await page.context().newCDPSession(page);
  const at = (points: Point[]) => points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1 }));
  return {
    down: (...points: Point[]) => cdp.send("Input.dispatchTouchEvent",
      { type: "touchStart", touchPoints: at(points) }),
    move: (...points: Point[]) => cdp.send("Input.dispatchTouchEvent",
      { type: "touchMove", touchPoints: at(points) }),
    /* Lifting names the fingers that go, and naming none lifts the whole hand —
       which is every gesture here except the pinch that loses one finger while
       the other stays on the glass. */
    up: (...points: Point[]) => cdp.send("Input.dispatchTouchEvent",
      { type: "touchEnd", touchPoints: at(points) }),
    cancel: () => cdp.send("Input.dispatchTouchEvent",
      { type: "touchCancel", touchPoints: [] }),
  };
}

/** Everything the page complained about, from the moment this is called. */
export const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
};

/** Opens an artefact and fails the test if the page logged an error while booting. */
export const openArtefact = (page: Page, rel: string) => openAt(page, url(rel));

/** The same for a page at any address: a file, or a page a server answers with. */
export const openAt = async (page: Page, address: string) => {
  const errors = errorsOf(page);
  await page.goto(address);
  /* A base page publishes `window.__kbdd` when its module has run, and every test
     that reads page state reads it. `goto` comes back on `load`, which on a busy
     machine can precede that publication: NODES then answers `undefined`, about
     one run in ten and only ever under load. Waited for here rather than in each
     page, because it is one fact about one moment. Every page opened here
     publishes it. */
  await page.waitForFunction(() => window.__kbdd !== undefined);
  return errors;
};

/* What a test base is made of; everything but the notes has a default. */
interface Made {
  bases?: Record<string, string>;
  knowledge?: string[] | null;
  notes: Record<string, string>;
  name?: string;
}

/**
 * A base made from nothing: the one file the tool creates, plus the notes given.
 *
 * The tests that change files use these rather than the repository. Two reasons,
 * and the second is the one that matters: a run must not dirty the checkout, and
 * two workers must not end up watching one disk — each would take the other's
 * writes for somebody's change, and the tests that write could not run in
 * parallel.
 */
export const makeBase = (root: string, { bases = {}, knowledge = null, notes,
                                        name = path.basename(root) }: Made) => {
  fs.mkdirSync(path.dirname(path.join(root, BASE_FILE)), { recursive: true });
  const declared = Object.entries(bases).map(([n, at]) => `  ${n}: ${at}`).join("\n");
  /* Declared from the notes it was given, unless a test wants otherwise: a base
     made for a test keeps exactly what the test put in it, and nothing else the
     scratch directory happens to acquire. */
  const paths = knowledge ?? [...new Set(Object.keys(notes)
    .map((rel) => (rel.includes("/") ? rel.slice(0, rel.indexOf("/")) : rel)))].sort();
  fs.writeFileSync(path.join(root, BASE_FILE),
    /* A comment, because a base.yaml is hand-written and the thing most easily
       lost when something edits it is exactly this line. */
    "# Что база знает о себе.\n"
    /* The name it calls itself, which is what a neighbour's `bases:` points at
       (ADR-0007). A base that declares none cannot be named by anybody, and a
       test base is a base. */
    + `name: ${name}\n`
    + "types:\n  - {id: note, label: Заметки}\n  - {id: index, label: Указатели}\n"
    /* As a block, which is how a base written by hand looks and the only shape a
       path can be added to from the screen: an inline list is refused rather than
       mangled. */
    + "default: index\n"
    + (paths.length ? `knowledge:\n${paths.map((at) => `  - ${at}`).join("\n")}\n` : "knowledge: []\n")
    + (declared ? `bases:\n${declared}\n` : ""), "utf8");
  for (const [rel, text] of Object.entries(notes)){
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text, "utf8");
  }
  return root;
};

/* A directory of this run's own. Resolved through the symlinks macOS puts in
   front of the temporary directory, because the file watcher reports the real
   path and a mismatch would look like the change never happened.

   Thrown away when the worker exits, as `temporary` does for the unit suites,
   and not by the test that made it: a test that makes one inside itself kills
   its server in `finally` and forgets the folder. The worker's exit
   is also after every server started over it is dead, so the removal
   does not race a watcher that is still looking at the folder. */
const SCRATCH: string[] = [];
process.on("exit", () => {
  for (const dir of SCRATCH) fs.rmSync(dir, { recursive: true, force: true });
});
export const scratch = () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kbdd-")));
  SCRATCH.push(dir);
  return dir;
};

/* The node nearest the middle of the canvas: the toolbar overlays the top of
   the svg and the hint strip its bottom left, and a press on either starts
   nothing at all. Shared, because a drag is asked of a served map and of one
   opened from a file alike, and two copies of where to press would diverge. */
export const grabbable = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    const mid = { x: (svg.left + svg.right) / 2, y: (svg.top + svg.bottom) / 2 };
    let best: { d: number; id: string | undefined; x: number; y: number } | null = null;
    for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
      const r = g.querySelector("circle")!.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (document.elementFromPoint(at.x, at.y) !== g.querySelector("circle")) continue;
      const d = Math.hypot(at.x - mid.x, at.y - mid.y);
      if (!best || d < best.d) best = { d, id: g.dataset.id, ...at };
    }
    return best;
  });

/* One node pressed and moved, the way a hand does it. */
export const dragged = async (page: Page) => {
  const grab = await grabbable(page);
  if (!grab) throw new Error("no node can be pressed: every circle is covered");
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 60, grab.y + 45, { steps: 8 });
  await page.mouse.up();
  return grab;
};

/**
 * The server, holding the registry named and every base it declares.
 *
 * A port per worker: the suite runs fully parallel, so the tests of one file can
 * land in different workers and every one of them starts its own.
 */
export const serve = async (registry: string | null, port: number, cwd = ROOT,
                            env: Record<string, string> = {}, extra: string[] = []) => {
  /* A registry of `null` names none, which is how the machine's own is asked for
     — the case where the tool makes it itself (ADR-0006). Give such a test a
     `KBDD_HOME` of its own, or it will make one in somebody's home directory. */
  const server = spawn("node", [path.resolve(ROOT, "shell/cli.ts"), "serve",
                                "--port", String(port), ...extra,
                                ...(registry ? [registry] : [])],
                       { cwd, stdio: "pipe", env: { ...process.env, ...env } });
  /* Everything the server said, kept: what it prints when it opens a port
     outside loopback is the only warning anybody gets. */
  const told = { out: "", err: "" };
  await new Promise<void>((done, fail) => {
    server.stdout.on("data", (chunk) => { told.out += chunk; if (told.out.includes("http://")) done(); });
    server.stderr.on("data", (chunk) => { told.err += chunk; });
    server.on("error", fail);
    server.on("exit", () => fail(new Error(`the server stopped: ${told.err}`)));
    setTimeout(() => fail(new Error("the server did not say it was up")), 10000);
  });
  return { server, told, origin: `http://127.0.0.1:${port}` };
};

/**
 * The atlas of `tests-e2e/atlas-fixture`, served at `${origin}/atlas`.
 *
 * The atlas is a screen of the server and nothing else, and the
 * server draws it around the registry it holds. So the fixture is copied into
 * this run's scratch and held as the registry: its own notes stay what they
 * are, and its neighbours become the absolute paths that a registry, and only a
 * registry, may hold (ADR-0006). The fixture in the repository names them by
 * name, as any project does, and is not changed.
 *
 * Without live reload: nothing that reads this atlas is about reloading, and a
 * reload in the middle of a read is a flake, not a finding.
 */
export const servedAtlas = async (port: number) => {
  const root = path.join(scratch(), "atlas-fixture");
  fs.cpSync(path.resolve(ROOT, "tests-e2e/atlas-fixture"), root, { recursive: true });
  const file = path.join(root, BASE_FILE);
  const declared = fs.readFileSync(file, "utf8");
  const held = declared
    .replace(/^ {2}neighbour: atlas-neighbour$/m, `  neighbour: ${path.resolve(ROOT, "tests-e2e/atlas-neighbour")}`)
    .replace(/^ {2}kbdd: kbdd-public$/m, `  kbdd: ${path.resolve(ROOT)}`);
  /* Said rather than served wrong: a fixture whose neighbours were renamed
     would give an atlas with none, and every test below would ask the wrong
     page. */
  if (held.split("\n").filter((line, i) => line !== declared.split("\n")[i]).length !== 2)
    throw new Error(`${file}: the neighbours are not the two this helper knows`);
  fs.writeFileSync(file, held, "utf8");
  const served = await serve(root, port, ROOT, { KBDD_NO_RELOAD: "1" });
  return { ...served, atlas: `${served.origin}/atlas` };
};
