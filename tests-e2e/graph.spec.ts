/* The graph is built in the browser from the payload. These checks say that what
   the page draws matches what the build put in, so a note that stops appearing
   fails here rather than being noticed months later by eye. */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { errorsOf, openArtefact, payload } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(errors).toEqual([]);
});

test("one node per note", async ({ page }) => {
  const nodes = await page.evaluate(() => window.__kbdd.NODES.length);
  expect(nodes).toBe(payload(".kbdd/kb.html").notes.length);
});

/* Asked of the neighbour fixture rather than of this corpus, and the reason is
   worth knowing: this corpus declares no relations at all, so it has prose edges
   and nothing else. Run against somebody else's base, the test would read as a
   fact about the tool while being a fact about somebody's knowledge. The
   fixture carries both kinds on purpose. */
test("edges are built from both sources", async ({ page }) => {
  const at = "tests-e2e/atlas-neighbour/.kbdd/kb.html";
  expect(await openArtefact(page, at)).toEqual([]);
  const edges = await page.evaluate(() => window.__kbdd.EDGES.map((e) => e.sem));
  expect(edges.length).toBeGreaterThan(6);
  /* Declared relations from .kbdd/data/entities, and links written in the prose. */
  expect(edges.some((sem) => sem === true)).toBe(true);
  expect(edges.some((sem) => sem === false)).toBe(true);
});

test("no self-loops and no dangling ends", async ({ page }) => {
  const bad = await page.evaluate(() => {
    const { NODES, EDGES } = window.__kbdd;
    const ids = new Set(NODES.map((n) => n.id));
    return {
      loops: EDGES.filter((e) => e.s === e.t).length,
      dangling: EDGES.filter((e) => !ids.has(e.s) || !ids.has(e.t)).length,
    };
  });
  expect(bad).toEqual({ loops: 0, dangling: 0 });
});

test("every node and edge reaches the svg", async ({ page }) => {
  const counts = await page.evaluate(() => ({
    nodes: document.querySelectorAll<SVGGElement>("#nodes .node").length,
    edges: document.querySelectorAll("#edges .edge").length,
    modelNodes: window.__kbdd.NODES.length,
    modelEdges: window.__kbdd.EDGES.length,
  }));
  expect(counts.nodes).toBe(counts.modelNodes);
  expect(counts.edges).toBe(counts.modelEdges);
});

test("layout produces distinct finite positions", async ({ page }) => {
  const state = await page.evaluate(() => {
    const { NODES } = window.__kbdd;
    return {
      finite: NODES.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)),
      distinct: new Set(NODES.map((n) => Math.round(n.x) + "," + Math.round(n.y))).size,
      total: NODES.length,
    };
  });
  expect(state.finite).toBe(true);
  expect(state.distinct).toBe(state.total);
});

test("the graph is fitted into the viewport, not left off screen", async ({ page }) => {
  const seen = await page.evaluate(() => {
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    return [...document.querySelectorAll<SVGGElement>("#nodes .node circle")].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.right > svg.left && r.left < svg.right && r.bottom > svg.top && r.top < svg.bottom;
    }).length;
  });
  expect(seen).toBe(payload(".kbdd/kb.html").notes.length);
});

/* The stage runs under the reader, so «the window» is not what a person sees
   of the map while a note is open at the edge. Fit is the answer to «show me
   all of it», and a third of it under the panel is not all of it. */
test("with the reader open, Fit puts the map beside the reader and not under it", async ({ page }) => {
  const box = () => page.evaluate(() => {
    const circles = [...document.querySelectorAll("#nodes .node circle")].map((c) => c.getBoundingClientRect());
    return { left: Math.min(...circles.map((r) => r.left)), right: Math.max(...circles.map(r => r.right)),
             edge: document.querySelector("#reader")!.getBoundingClientRect().left, width: innerWidth };
  });
  await page.locator("#btn-fit").click();
  const alone = await box();
  /* Without the reader the map has the whole window, and stands in its middle. */
  expect(Math.abs((alone.left + alone.right) / 2 - alone.width / 2)).toBeLessThan(20);

  await page.evaluate(() => window.__kbdd.open(window.__kbdd.NODES[0].id, false));
  await expect(page.locator("#reader")).toHaveClass(/open/);
  /* The panel slides in; where it stands is asked once it has stopped. */
  await page.locator("#reader").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await page.locator("#btn-fit").click();
  const beside = await box();
  expect(beside.edge).toBeLessThan(beside.width - 100);
  expect(beside.right).toBeLessThanOrEqual(beside.edge);
  expect(beside.left).toBeGreaterThanOrEqual(0);
  /* In the middle of what is left, not pushed against the panel. */
  expect(Math.abs((beside.left + beside.right) / 2 - beside.edge / 2)).toBeLessThan(20);
});

test("the stage fills the window and the reader sits above it", async ({ page }) => {
  const layers = await page.evaluate(() => {
    const z = (sel: string) => getComputedStyle(document.querySelector(sel)!).zIndex;
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    return { w: Math.round(svg.width), h: Math.round(svg.height), reader: z("#reader"), bar: z("#bar") };
  });
  expect(layers.w).toBe(1440);
  expect(layers.h).toBe(900);
  expect(Number(layers.reader)).toBeGreaterThan(0);
  expect(Number(layers.bar)).toBeGreaterThan(0);
});

/* The map holds still because every part of it is `position:fixed`, and that is
 * the whole of why — there is no `overflow:hidden` underneath it.
 *
 * Written on the body in the reset, that rule would propagate to the viewport
 * and take the scroll away from every page the tool makes, the connection
 * screen included. Leaving it off is safe only while this holds, so this is the test
 * that holds it: put anything on the map into the document's flow and the page
 * grows a scroll under a canvas that is already panned by the same gesture. */
test("nothing on the map is in the document's flow, so the map cannot scroll",
  async ({ page }) => {
  const said = await page.evaluate(() => ({
    flowing: [...document.body.children]
      .filter((el) => el.tagName !== "SCRIPT"
        && !["fixed", "absolute"].includes(getComputedStyle(el).position))
      .map((el) => el.id || el.tagName),
    content: document.scrollingElement!.scrollHeight,
    window: document.scrollingElement!.clientHeight,
  }));
  expect(said.flowing).toEqual([]);
  expect(said.content).toBe(said.window);
});

/* The wheel belongs to the map, and the map is under everything else on this
   screen. The bar is translucent and the map shows through it; the corner is a
   picture of the map. Over either, a person is looking at the map and turning
   the wheel at it. The reader is the one exception — there the wheel scrolls the
   note, which is the note's own business. */
test("the wheel zooms the map through what sits over it, and not through the reader",
  async ({ page }) => {
  const k = () => page.evaluate(() => window.__kbdd.view.k);
  const corner = await page.evaluate(() => {
    const r = document.querySelector("#mini")!.getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  });
  const over = { "the bar": { x: 700, y: 25 }, "the corner": corner,
                 "empty stage": { x: 1380, y: 420 } };

  const zoomed: Record<string, boolean> = {};
  for (const [what, at] of Object.entries(over)){
    const before = await k();
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -240);
    zoomed[what] = (await k()) !== before;
  }
  expect(zoomed).toEqual({ "the bar": true, "the corner": true, "empty stage": true });

  /* And the panel, where it is the note that moves. The longest note, so there
     is something to scroll. */
  const longest = await page.evaluate(() => window.__kbdd.DATA.notes
    .reduce((a, b) => (a.body.length > b.body.length ? a : b)).id);
  await page.evaluate((id) => window.__kbdd.open(id, false), longest);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  /* There has to be something below the fold, or the wheel has nothing to do
     and the assertion at the end would be about the note's length. */
  await expect.poll(() => page.locator("#body").evaluate(
    (el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  const held = await k();
  await page.locator("#body").hover();
  await page.mouse.wheel(0, 400);
  expect(await k()).toBe(held);
  /* Polled, because the panel scrolls smoothly: `scroll-behavior: smooth` in
     frame.css means the wheel starts an animation and `scrollTop` read in the
     next breath is still zero. Unpolled, it passes only while the note under it
     is long enough that the first frame already moves. */
  await expect.poll(() => page.locator("#body").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
});

/* A trackpad pinch is not a gesture the page hears as one: the browser sends a
   wheel with `ctrlKey` and deltas about a tenth the size of a notch. Zoomed at
   the wheel's rate it moves by one percent per pinch and reads as ignored.
   Dispatched rather than performed — two fingers on a trackpad is not something
   a headless browser has — and what is under test is the page's answer to the
   event, which is the whole of what it ever sees. */
test("a trackpad pinch zooms, and faster than the same delta scrolled",
  async ({ page }) => {
    const k = () => page.evaluate(() => window.__kbdd.view.k);
    const send = (opts: Record<string, number | boolean>) => page.evaluate((o) => window.dispatchEvent(
      new WheelEvent("wheel", { ...o, clientX: 700, clientY: 450,
                                bubbles: true, cancelable: true })), opts);

    const start = await k();
    await send({ deltaY: -12 });
    const scrolled = await k();
    await send({ deltaY: -12, ctrlKey: true });
    const pinched = await k();

    expect(scrolled).toBeGreaterThan(start);
    /* The point is not that it zooms but that it zooms enough to be seen. Five
       times the scroll's answer to the same number. */
    expect((pinched / scrolled - 1) / (scrolled / start - 1)).toBeGreaterThan(5);
  });

/* Safari does not send the ctrl-wheel above. Two fingers spreading there produce
   `gesture*` and nothing else, and a page that only refuses them does
   worse than leaving them alone: the browser's own zoom is taken away
   and none is put back, so the pinch does nothing at all. That is the fault this
   test exists for, and no test can catch it while the only pinch anybody
   dispatches is Chrome's.

   Dispatched, because these events do not exist in this browser. What is under
   test is the page's answer to them, which is all it ever sees of a trackpad. */
test.describe("Safari's pinch, which is not a wheel", () => {
  const send = (page: Page, kind: string, opts: Record<string, number> = {}) => page.evaluate(([k, o]: [string, Record<string, number>]) => {
    const ev = new Event(k, { bubbles: true, cancelable: true });
    Object.assign(ev, { clientX: 700, clientY: 450, ...o });
    return !window.dispatchEvent(ev);
  }, [kind, opts] as [string, Record<string, number>]);

  test("spreading two fingers zooms the map in", async ({ page }) => {
    const k = () => page.evaluate(() => window.__kbdd.view.k);
    const start = await k();
    await send(page, "gesturestart", { scale: 1 });
    await send(page, "gesturechange", { scale: 1.4 });
    await send(page, "gestureend", { scale: 1.4 });
    expect(await k()).toBeCloseTo(start * 1.4, 4);
  });

  /* Gently: the map has a floor, and halving from where it opens lands under it.
     A test that hit the clamp would be measuring the clamp. */
  test("and pinching them together zooms it out", async ({ page }) => {
    const k = () => page.evaluate(() => window.__kbdd.view.k);
    const start = await k();
    await send(page, "gesturestart", { scale: 1 });
    await send(page, "gesturechange", { scale: 0.8 });
    await send(page, "gestureend", { scale: 0.8 });
    expect(await k()).toBeCloseTo(start * 0.8, 4);
  });

  /* Refused as well as answered: unrefused it scales the whole application, bar
     and reader and map together, which is the browser answering a question that
     was asked of the map. */
  test("the browser's own zoom is refused over the map", async ({ page }) => {
    expect(await send(page, "gesturestart", { scale: 1 })).toBe(true);
    expect(await send(page, "gesturechange", { scale: 1.2 })).toBe(true);
  });

  /* `scale` counts from the start of the gesture, not from the previous event.
     Read as a step it compounds: two changes reporting 1.25 and 1.5625 are one
     gesture that ended half again as large, not one that grew twice. A single
     change cannot tell the two readings apart, which is why there are two. */
  test("scale is a total since the start, not a step since the last event",
    async ({ page }) => {
      const k = () => page.evaluate(() => window.__kbdd.view.k);
      const start = await k();
      await send(page, "gesturestart", { scale: 1 });
      await send(page, "gesturechange", { scale: 1.25 });
      await send(page, "gesturechange", { scale: 1.5625 });
      await send(page, "gestureend", { scale: 1.5625 });
      expect(await k()).toBeCloseTo(start * 1.5625, 4);
    });

  /* The anchor is where the fingers landed and stays there for the whole
     gesture. Following them would carry the map out from under a hand that asked
     only for scale — so the world point under the start stays under it. */
  test("the anchor is where the gesture began, not where it is now",
    async ({ page }) => {
      const under = () => page.evaluate(() => {
        const { x, y, k } = window.__kbdd.view;
        return { x: (700 - x) / k, y: (450 - y) / k };
      });
      const before = await under();
      await send(page, "gesturestart", { scale: 1, clientX: 700, clientY: 450 });
      await send(page, "gesturechange", { scale: 1.4, clientX: 200, clientY: 180 });
      await send(page, "gestureend", { scale: 1.4, clientX: 200, clientY: 180 });
      const after = await under();
      expect(after.x).toBeCloseTo(before.x, 1);
      expect(after.y).toBeCloseTo(before.y, 1);
    });

  /* A change with no start is what arrives after a gesture the system took
     away. Nothing to measure from, so nothing moves — and nothing throws either:
     a handler reaching into state it does not have would leave the map still and
     the console red, which is not the same answer. */
  test("a change with no start of its own moves nothing, and says nothing",
    async ({ page }) => {
      const errors = errorsOf(page);
      const k = () => page.evaluate(() => window.__kbdd.view.k);
      const start = await k();
      await send(page, "gesturechange", { scale: 3 });
      expect(await k()).toBe(start);
      expect(errors).toEqual([]);
    });
});

test("the page is titled from the README, not from the folder name", async ({ page }) => {
  const title = await page.title();
  expect(title.length).toBeGreaterThan(0);
  expect(title).not.toContain("/");
});
