/* The pictures in the README, taken from the demo bases.
 *
 *     node scripts/screenshots.ts          writes docs/images/map.png and atlas.png
 *
 * A picture of a page goes stale the day the page changes, and one taken by
 * hand cannot be taken again the same way. So the pictures are a script: it
 * serves the two demo bases from a machine's place of its own, opens the pages
 * in Playwright's Chromium and writes the files.
 *
 * Its `KBDD_HOME` is a temporary folder, always: the run connects bases, and
 * the registry it writes into must not be the real one. For the same reason the
 * connection screen is never in a picture: it lists the folders of the home
 * directory of whoever runs this.
 *
 * The camera moves are tuned by eye for the demo bases as they are. After a
 * change to the examples or to the map, look at the pictures before committing
 * them.
 */
import { chromium } from "@playwright/test";
import type { Page } from "@playwright/test";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "shell/cli.ts");
const OUT = join(ROOT, "docs/images");
const DEMO_BASES = ["examples/tool-library", "examples/volunteer-handbook"];

/* The width GitHub gives a README is about 900 px, so 1360 px at a pixel ratio
   of 1 is already sharper than the page shows it, and keeps a file small. */
const WIDTH = 1360;
/* The atlas shows the types of every base, and its bar needs this much to keep
   them on one row. */
const ATLAS_WIDTH = 1440;

/* A port nobody holds: asked of the system, then given back for the server. */
const freePort = () => new Promise<number>((done, failed) => {
  const probe = createServer().on("error", failed).listen(0, "127.0.0.1", () => {
    const address = probe.address();
    probe.close(() => (address && typeof address === "object" ? done(address.port) : failed(new Error("no port"))));
  });
});

/* The server, started and heard to say where it answers. */
const served = (home: string, port: number) => new Promise<ChildProcess>((done, failed) => {
  const server = spawn(process.execPath, [CLI, "serve", "--port", String(port)],
                       { cwd: ROOT, env: { ...process.env, KBDD_HOME: home }, stdio: ["ignore", "pipe", "inherit"] });
  server.stdout.on("data", (said: Buffer) => { if (String(said).includes("the bases are at")) done(server); });
  server.on("exit", (code) => failed(new Error(`kbdd serve exited with ${code}`)));
});

/* The map moves for a moment after a camera move or a drag, and a picture taken
   in that moment is a blur of where things were. */
const settled = (page: Page) => page.waitForTimeout(1200);

async function drag(page: Page, from: [number, number], to: [number, number]){
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 8 });
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
  await settled(page);
}

/* One base: its map, and a note with a diagram open in the reader. The camera
   steps back and aside, so that the whole map stands in the part of the page
   the reader leaves free. */
async function map(page: Page, origin: string){
  await page.setViewportSize({ width: WIDTH, height: 800 });
  await page.goto(`${origin}/tool-library?note=${encodeURIComponent("policies/borrowing.md")}`);
  await settled(page);
  await page.mouse.move(340, 420);
  await page.mouse.wheel(0, 260);
  await settled(page);
  await drag(page, [60, 150], [135, 130]);
  await page.mouse.move(600, 150);
  await page.screenshot({ path: join(OUT, "map.png") });
}

/* Both bases on the atlas. They start a screen apart, so one is dragged beside
   the other, and the camera comes closer. */
async function atlas(page: Page, origin: string){
  await page.setViewportSize({ width: ATLAS_WIDTH, height: 720 });
  await page.goto(`${origin}/atlas`);
  await settled(page);
  await page.mouse.move(720, 396);
  await page.mouse.wheel(0, 200);
  await settled(page);
  await drag(page, [1123, 396], [800, 396]);
  await page.mouse.move(558, 396);
  await page.mouse.wheel(0, -175);
  await settled(page);
  await drag(page, [1250, 150], [1412, 150]);
  await page.mouse.move(720, 80);
  await page.screenshot({ path: join(OUT, "atlas.png") });
}

const home = mkdtempSync(join(tmpdir(), "kbdd-screenshots-"));
let server: ChildProcess | undefined;
const browser = await chromium.launch();
try {
  for (const base of DEMO_BASES){
    const connected = spawnSync(process.execPath, [CLI, "connect", base],
                                { cwd: ROOT, env: { ...process.env, KBDD_HOME: home }, encoding: "utf8" });
    if (connected.status !== 0) throw new Error(`could not connect ${base}: ${connected.stderr}`);
  }
  const port = await freePort();
  server = await served(home, port);
  mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ deviceScaleFactor: 1, colorScheme: "light" });
  const page = await context.newPage();
  await map(page, `http://127.0.0.1:${port}`);
  await atlas(page, `http://127.0.0.1:${port}`);
} finally {
  await browser.close();
  server?.kill();
  rmSync(home, { recursive: true, force: true });
}
