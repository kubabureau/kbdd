/**
 * The corner that says where you are.
 *
 * All of it is geometry and real mouse events, so there is nowhere but a browser
 * to check it. The property under test throughout is that there is one camera:
 * the frame is derived from it on every move rather than kept beside it, and two
 * answers to «where is the view» disagree at the first zoom.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ROOT, makeBase, openArtefact, scratch } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  await page.waitForSelector("#nodes .node");
  expect(errors).toEqual([]);
});

const frame = (page: Page) => page.evaluate(() => {
  const r = document.querySelector("#miniframe")!;
  return Object.fromEntries(["x", "y", "width", "height"]
    .map((a) => [a, +r.getAttribute(a)!]));
});

const camera = (page: Page) => page.evaluate(() => ({ ...window.__kbdd.view }));

test("every node on the map is a dot in the corner", async ({ page }) => {
  const seen = await page.evaluate(() => ({
    dots: document.querySelectorAll("#minidots circle").length,
    nodes: window.__kbdd.NODES.length,
  }));
  expect(seen.dots).toBe(seen.nodes);
  expect(seen.dots).toBeGreaterThan(10);
});

test("zooming shrinks the frame and panning moves it", async ({ page }) => {
  const whole = await frame(page);

  /* Zoomed in, less of the map is on screen, so the frame is smaller. */
  await page.mouse.move(600, 500);
  await page.mouse.wheel(0, -600);
  const closer = await frame(page);
  expect(closer.width).toBeLessThan(whole.width);
  expect(closer.height).toBeLessThan(whole.height);

  /* Panned, the same amount of map is on screen somewhere else. */
  await page.mouse.move(600, 500);
  await page.mouse.down();
  await page.mouse.move(400, 500, { steps: 6 });
  await page.mouse.up();
  const moved = await frame(page);
  expect(moved.x).toBeGreaterThan(closer.x);
  expect(Math.round(moved.width)).toBe(Math.round(closer.width));
});

/* The corner is a picture of the map, so it is a picture of the map as it is
   now. Built once at load it goes on showing an arrangement nobody has any
   more, and it is the one part of the screen a person looks at to trust the
   rest. */
test("the dots follow the nodes when the map is rearranged", async ({ page }) => {
  const grab = await page.evaluate(() => {
    const all = [...document.querySelectorAll<SVGGElement>("#nodes .node")];
    for (const g of all){
      const c = g.querySelector("circle")!;
      const r = c.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (document.elementFromPoint(at.x, at.y) === c)
        return { ...at, i: all.indexOf(g) };
    }
    return null;
  });
  expect(grab).not.toBeNull();
  const dot = () => page.evaluate((i) => {
    const c = document.querySelectorAll("#minidots circle")[i];
    return [+c.getAttribute("cx")!, +c.getAttribute("cy")!];
  }, grab!.i);

  const before = await dot();
  await page.mouse.move(grab!.x, grab!.y);
  await page.mouse.down();
  await page.mouse.move(grab!.x + 260, grab!.y + 190, { steps: 10 });
  await page.mouse.up();

  const after = await dot();
  /* Down and to the right on the map is down and to the right in the corner:
     the corner is the same picture, only smaller. */
  expect(after[0]).toBeGreaterThan(before[0]);
  expect(after[1]).toBeGreaterThan(before[1]);
});

/* Everything stays inside the picture. A node dragged past the old edge would
   otherwise be drawn outside the corner's own box and clipped away — the map
   would have somewhere the corner says does not exist. */
test("and everything stays inside the corner", async ({ page }) => {
  const grab = await page.evaluate(() => {
    for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
      const c = g.querySelector("circle")!;
      const r = c.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (document.elementFromPoint(at.x, at.y) === c) return at;
    }
    return null;
  });
  await page.mouse.move(grab!.x, grab!.y);
  await page.mouse.down();
  await page.mouse.move(grab!.x - 700, grab!.y - 500, { steps: 12 });
  await page.mouse.up();

  const outside = await page.evaluate(() => {
    const box = document.querySelector("#mini")!.getBoundingClientRect();
    return [...document.querySelectorAll("#minidots circle")]
      .map((c) => ({ x: +c.getAttribute("cx")!, y: +c.getAttribute("cy")! }))
      .filter((p) => p.x < 0 || p.y < 0 || p.x > box.width || p.y > box.height).length;
  });
  expect(outside).toBe(0);
});

/* One press is a jump; a press held is a tow. The reference is the minimap of a
   strategy game, and there you drag the frame around rather than clicking your
   way across the map one press at a time. */
test("holding the press tows the view across the map", async ({ page }) => {
  await page.mouse.move(600, 500);
  await page.mouse.wheel(0, -600);

  const mini = await page.evaluate(() => {
    const r = document.querySelector("#mini")!.getBoundingClientRect();
    return { left: r.left + 20, right: r.right - 20, y: (r.top + r.bottom) / 2 };
  });
  await page.mouse.move(mini.left, mini.y);
  await page.mouse.down();
  const first = await camera(page);
  await page.mouse.move((mini.left + mini.right) / 2, mini.y, { steps: 5 });
  const middle = await camera(page);
  await page.mouse.move(mini.right, mini.y, { steps: 5 });
  const last = await camera(page);
  await page.mouse.up();

  /* The camera keeps up all the way across, not only where the button went
     down: three different places, and each one further along. */
  expect(middle.x).toBeLessThan(first.x);
  expect(last.x).toBeLessThan(middle.x);

  /* And dragged off the end it stops at the end: two drags that both leave the
     corner land in the same place. Unclamped, letting go outside would put the
     camera somewhere off the map, further the further the hand went. */
  const draggedTo = async (x: number) => {
    await page.mouse.move((mini.left + mini.right) / 2, mini.y);
    await page.mouse.down();
    await page.mouse.move(x, mini.y, { steps: 5 });
    await page.mouse.up();
    return camera(page);
  };
  expect(await draggedTo(mini.right + 600)).toEqual(await draggedTo(mini.right + 1400));
});

test("a press in the corner brings that part of the map to the middle",
  async ({ page }) => {
  /* Zoomed in first, or the whole map is already on screen and there is nowhere
     to jump to. */
  await page.mouse.move(600, 500);
  await page.mouse.wheel(0, -900);

  /* The dots are drawn in the order of the nodes, which is the correspondence
     this whole thing rests on: a dot is a node, and pressing it goes there. */
  const target = await page.evaluate(() => {
    const dots = [...document.querySelectorAll("#minidots circle")];
    const nodes = window.__kbdd.NODES;
    const mid = document.querySelector("#mini")!.getBoundingClientRect();
    let best = 0;
    let far = -1;
    dots.forEach((d, i) => {
      const r = d.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const d2 = Math.hypot(at.x - (mid.left + mid.right) / 2,
                            at.y - (mid.top + mid.bottom) / 2);
      if (d2 > far){ far = d2; best = i; }
    });
    const r = dots[best].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2,
             id: nodes[best].id };
  });

  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  await page.mouse.up();

  const landed = await page.evaluate((id) => {
    const nd = window.__kbdd.NODES.find((n) => n.id === id)!;
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    const { view } = window.__kbdd;
    return { dx: Math.abs(nd.x * view.k + view.x - svg.width / 2),
             dy: Math.abs(nd.y * view.k + view.y - svg.height / 2) };
  }, target.id);
  /* Within the width of a dot's worth of map: the press names a point on a
     190px picture of the whole base, so it cannot be more exact than that. */
  expect(landed.dx).toBeLessThan(80);
  expect(landed.dy).toBeLessThan(80);
});

test("and it does nothing else: no note opens, nothing is selected, nothing moves",
  async ({ page }) => {
  const before = await page.evaluate(() =>
    window.__kbdd.NODES.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`).join("|"));

  const spot = await page.evaluate(() => {
    const r = document.querySelector("#mini")!.getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  });
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x + 30, spot.y + 20, { steps: 5 });
  await page.mouse.up();

  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  expect(await page.evaluate(() => window.__kbdd.SEL.size)).toBe(0);
  /* Dragging across it is not dragging a node: the map's arrangement is what
     the map's own gestures say it is. */
  expect(await page.evaluate(() =>
    window.__kbdd.NODES.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`).join("|")))
    .toBe(before);
});

test("the corner steps aside for the reader rather than sitting under it",
  async ({ page }) => {
  const alone = (await page.locator("#mini").boundingBox())!;
  await page.locator("#nodes .node circle").first().click();
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.waitForTimeout(400);
  const beside = (await page.locator("#mini").boundingBox())!;
  expect(beside!.x).toBeLessThan(alone!.x);
  const panel = (await page.locator("#reader").boundingBox())!;
  expect(beside!.x + beside!.width).toBeLessThanOrEqual(panel!.x + 1);
});

/* A map with nothing on it has no picture of itself to show, and the corner
   keeps no empty frame there. `hidden` set on an SVG element is an expando
   and hides nothing. */
test("a base with no notes shows no empty corner", async ({ page }) => {
  const dir = scratch();
  makeBase(dir, { notes: {}, name: "blank" });
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", dir], { stdio: "ignore" });
  const errors = await openArtefact(page, path.relative(ROOT, path.join(dir, ".kbdd/kb.html")));
  expect(await page.evaluate(() => window.__kbdd.NODES.length)).toBe(0);
  expect(await page.locator("#mini").count()).toBe(1);
  expect(await page.locator("#mini").boundingBox()).toBeNull();
  expect(errors).toEqual([]);
});
