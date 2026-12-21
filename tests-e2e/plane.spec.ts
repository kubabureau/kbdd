/* The seam of planes, seen from the browser. */

import { test, expect, word } from "./words.ts";
import { execFileSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import path from "node:path";
import { PORT, ROOT, dragged, errorsOf, makeBase, openArtefact, scratch, serve } from "./helpers.ts";

test("the map is a plane under a React root, and the page opens from a file", async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(await page.evaluate(() => typeof globalThis.__kbddVendor?.react?.createElement)).toBe("function");
  expect(await page.evaluate(() => window.__kbdd.renders)).toBeGreaterThan(0);
  for (const key of ["NODES", "EDGES", "SHOWN", "SEL", "view", "DATA", "md", "open"])
    expect(await page.evaluate((k) => (window.__kbdd as unknown as Record<string, unknown>)[k] !== undefined, key)).toBe(true);
  expect(errors).toEqual([]);
});

/* The slot around the map's stage is not a full-screen fixed box. On
   1300 notes that one rule makes a drag about three times slower with no React
   render at all; time flakes under load, so the cause is held instead. */
test("the plane's slot is not a fixed box around the fixed stage", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  expect(await page.evaluate(() => getComputedStyle(document.getElementById("plane")!).position))
    .not.toBe("fixed");
});

/* The island keeps its state out of React: dragging a node on a map of 1300
   notes does not render the root once. Asserted structurally; the frame time is
   printed as a measurement, not asserted — under load it flakes, and a test that
   flakes is a test nobody believes (ADR-0015). */
test("a drag on a large map does not render React", async ({ page }) => {
  test.setTimeout(120_000);
  const dir = scratch();
  const notes: Record<string, string> = { "README.md": "# Большая база\n" };
  for (let i = 0; i < 1300; i++){
    const to = [(i * 7 + 1) % 1300, (i * 13 + 5) % 1300].map((j) => `[${j}](n${j}.md)`).join(" ");
    notes[`notes/n${i}.md`] = `---\ntype: note\n---\n\n# Заметка ${i}\n\n${to}\n`;
  }
  makeBase(dir, { notes, name: "big" });
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", dir], { stdio: "ignore" });
  await page.goto("file://" + path.join(dir, ".kbdd/kb.html"));
  await page.waitForFunction(() => window.__kbdd?.NODES?.length > 1300);
  const before = await page.evaluate(() => window.__kbdd.renders);
  const started = Date.now();
  await dragged(page);
  console.log(`drag on 1301 nodes: ${Date.now() - started} ms`);
  expect(await page.evaluate(() => window.__kbdd.renders)).toBe(before);
});

/* On a phone the map hides its picture, and the page's corner, having no size or
   paint of its own, leaves nothing behind. */
test("on a narrow screen the corner leaves no empty frame", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openArtefact(page, ".kbdd/kb.html");
  const box = (await page.locator("#corner").boundingBox())!;
  expect(box === null || box.width === 0 || box.height === 0).toBe(true);
});

/* The map comes down and goes up again, as switching planes does:
   nothing of the first instance outlives it. */
test("a map taken down answers nothing, and mounted again is the same map, its selection included",
     async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  const look = () => page.evaluate(() => ({
    nodes: window.__kbdd.NODES.map((n) => n.id).sort().join(),
    edges: window.__kbdd.EDGES.length,
    shown: window.__kbdd.SHOWN.size,
    sel: window.__kbdd.SEL.size,
    tools: document.querySelectorAll("#plane-tools > *").length,
    stages: document.querySelectorAll("#plane #stage").length,
    minis: document.querySelectorAll("#corner #mini").length,
  }));
  const before = await look();
  await page.evaluate(() => { window.__kbdd.SEL.add(window.__kbdd.NODES[0].id); window.__old = window.__kbdd.view; });
  await page.evaluate(() => window.__kbdd.remount());
  expect(await look()).toEqual({ ...before, sel: 1 });

  const old = () => page.evaluate(() => ({ ...window.__old }));
  const was = await old();
  const now = () => page.evaluate(() => window.__kbdd.view.k);
  const k = await now();
  await page.mouse.move(600, 450);
  await page.mouse.wheel(0, 300);
  await expect.poll(now).not.toBe(k);
  await page.evaluate(() => window.__kbdd.open(window.__kbdd.NODES[1].id, true));
  expect(await old()).toEqual(was);
  expect(errors).toEqual([]);
});

/* Opened from a file there is no server to export to, and the button is not
   made at all (ADR-0018). */
test("a page from a file has no export button", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  await expect(page.locator("#btn-export")).toHaveCount(0);
});

/* A remount is what a switch of planes does to the map, and the person's work
   survives it: where nodes were moved and where the camera stood. */
test("mounted again, the map keeps the nodes where they were moved and the camera where it stood",
     async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  const grab = await dragged(page);
  await page.evaluate(() => { Object.assign(window.__kbdd.view, { x: 33, y: -21, k: 1.7 }); });
  const at = () => page.evaluate((id) => {
    const n = window.__kbdd.NODES.find((m) => m.id === id)!;
    return { x: n.x, y: n.y, view: { ...window.__kbdd.view } };
  }, grab.id);
  const was = await at();
  await page.evaluate(() => window.__kbdd.remount());
  expect(await at()).toEqual(was);
  expect(errors).toEqual([]);
});

/* A served page writes moves to the layout file, not to the browser's draft; a
   draft left from before is laid once, at load. Laid again on a return to the
   map, it would put back what was dragged since. */
test.describe("served", () => {
  let server: ChildProcess, origin: string;
  test.beforeAll(async () => {
    const dir = scratch();
    makeBase(path.join(dir, "registry"), { bases: { near: "../near" }, notes: { "README.md": "# Реестр\n" } });
    makeBase(path.join(dir, "near"), { notes: {
      "README.md": "# Корень\n\n[Альфа](notes/a.md)\n",
      "notes/a.md": "---\ntype: note\n---\n\n# Альфа\n\n[Бета](b.md)\n",
      "notes/b.md": "---\ntype: note\n---\n\n# Бета\n",
    } });
    ({ server, origin } = await serve("registry", PORT.planes + test.info().workerIndex, dir));
  });
  test.afterAll(() => server?.kill());

  test("a return to the map does not lay the browser's draft over what was moved since",
       async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${origin}/near`);
    await page.waitForFunction(() => window.__kbdd?.NODES?.length > 0);
    await page.evaluate(() => {
      const nodes = Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [Math.round(n.x), Math.round(n.y)]]));
      localStorage.setItem("kbdd:layout:" + window.__kbdd.DATA.id,
                           JSON.stringify({ base: JSON.stringify(window.__kbdd.DATA.layout.nodes), nodes }));
    });
    await page.reload();
    await page.waitForFunction(() => window.__kbdd?.NODES?.length > 0);
    const grab = await dragged(page);
    const where = () => page.evaluate((id) => {
      const n = window.__kbdd.NODES.find((m) => m.id === id)!; return [Math.round(n.x), Math.round(n.y)];
    }, grab.id);
    const moved = await where();
    await page.evaluate(() => window.__kbdd.remount());
    expect(await where()).toEqual(moved);
    expect(errors).toEqual([]);
  });
});

/* The foot says how the plane that stands is used: the map's gestures belong to
   the map, and would lie under another plane. */
test("the hint under the map is the map's", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  await expect(page.locator("#hint")).toContainText(word("plane.map_hint").slice(-30));
  expect(await page.evaluate(() => window.__kbdd.plane)).toBe("map");
});

test("an address naming a plane there is not shows the map, and says so", async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html?plane=nope");
  expect(await page.evaluate(() => window.__kbdd.plane)).toBe("map");
  await expect(page.locator("#status")).toContainText(word("plane.unknown", { asked: "nope", shown: word("plane.map") }));
  expect(errors).toEqual([]);
});
