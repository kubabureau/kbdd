/**
 * Where the reader's panel stands.
 *
 * Two named states rather than free geometry. With free geometry the minimap
 * would be pushed aside by a second copy of the reader's own width, such as
 * `min(680px, 52vw)`. Named states let both read one
 * variable; dragged corners would need code to keep them agreeing, and that code
 * is what breaks.
 *
 * Two, because the choice is «at the edge or in the middle», and a choice
 * between two is a toggle. Neither «wide» nor «full screen» is offered: a wider
 * column at the edge is the same idea as the column at the edge, and full width
 * is the map hidden behind the reader, which is a different application.
 *
 * The choice is a person's comfort and not the base's meaning, so it lives in
 * `localStorage` and not in `.kbdd/data/` — a node's position is where everybody
 * should see it (ADR-0005), a panel's width is where one person likes it
 * (ADR-0001).
 */

import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact, payload } from "./helpers.ts";

const A = payload(".kbdd/kb.html").notes[0].path;

/* The panel slides in, and a box measured while it is still sliding is the box
   it was leaving. Waited for rather than slept through: only `transform` is
   animated, so once it has landed every width below is immediate. */
const open = async (page: Page) => {
  await page.evaluate((p) => window.__kbdd.open(p), A);
  await page.waitForFunction(() => {
    const t = getComputedStyle(document.getElementById("reader")!).transform;
    return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)";
  });
};

/* The toggle, pressed until the reader is where the test wants it. With two
   states that is never more than one press — written as a loop anyway, because
   a test that knows the press count knows one thing too many. */
const pick = async (page: Page, want: string) => {
  for (let i = 0; i < 3; i++){
    if (await page.evaluate((w) => document.body.classList.contains(`place-${w}`), want)) return;
    await page.locator("#btn-place").click();
  }
  throw new Error(`не удалось поставить ридер в «${want}»`);
};

/* Both shown in every test that asks, so both are boxes. */
const boxes = async (page: Page) => ({
  reader: (await page.locator("#reader").boundingBox())!,
  mini: (await page.locator("#mini").boundingBox())!,
  vw: await page.evaluate(() => document.documentElement.clientWidth),
});

test.beforeEach(async ({ page }) => {
  expect(await openArtefact(page, ".kbdd/kb.html")).toEqual([]);
});

test("it starts at the right edge, which is where it always was", async ({ page }) => {
  await open(page);
  const { reader, vw } = await boxes(page);
  expect(Math.round(reader.x + reader.width)).toBe(vw);
  expect(reader.width).toBeLessThan(vw * 0.6);
});

/* A toggle labelled with its own state and no pressed look says nothing about
   what pressing it does. Labelled with the target, it is an offer; the state
   goes on `aria-pressed` for whoever is not reading the label. */
test("the toggle offers the other place, and says which it is on", async ({ page }) => {
  await open(page);
  await expect(page.locator("#btn-place")).toHaveText(word("place.centre"));
  await expect(page.locator("#btn-place")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#btn-place").click();
  await expect(page.locator("#btn-place")).toHaveText(word("place.right"));
  await expect(page.locator("#btn-place")).toHaveAttribute("aria-pressed", "true");

  /* And back, asked of the pixels rather than of the class. A state that is
     added and never taken off looks like a working toggle from the outside and
     is a one-way door: everything reads the same, and the reader never returns
     to the edge. */
  const centred = await boxes(page);
  expect(centred.reader.x).toBeGreaterThan(4);
  await page.locator("#btn-place").click();
  /* Touching the right edge is the whole of «not centred»: centred, the panel
     leaves a gap on that side by construction. A second clause about how far
     left it starts says nothing extra and depends on the window's width, which
     is how such a predicate comes to be false at 1440 and true at 1280. */
  await expect.poll(async () => {
    const { reader, vw } = await boxes(page);
    return Math.round(reader.x + reader.width) === vw;
  }, { message: "ридер не вернулся к правому краю", timeout: 10000 }).toBe(true);
});

test("centred means centred: the gaps are the same on both sides", async ({ page }) => {
  await open(page);
  await pick(page, "centre");
  const { reader, vw } = await boxes(page);
  const left = reader.x;
  const right = vw - (reader.x + reader.width);
  expect(Math.abs(left - right)).toBeLessThan(2);
  expect(left).toBeGreaterThan(4);
});

/* The rule this holds: one width, read twice, rather than one width written
   twice. Asked of the pixels rather than of the stylesheet — a grep would pass
   the day somebody writes the same number differently.

   «Out of the way» and not «to the left»: centred, the panel leaves a gap on the
   right, and the corner is a perfectly good place to be out of the way in. The
   minimap slides too, so this is «eventually» rather than «in the frame the
   click returned in». */
type Box = { x: number; y: number; width: number; height: number };
const clear = ({ reader, mini }: { reader: Box; mini: Box }) =>
  mini.x + mini.width <= reader.x + 1 || mini.x >= reader.x + reader.width - 1;

/* Centring is for room, and the line has to take it. Capped at the same measure
   as at the edge, a wider panel only buys empty paper: a hand's width of blank
   to the right of every paragraph, which reads as a mode that does not work. */
test("centred, the text takes the room the panel gained", async ({ page }) => {
  await open(page);
  const width = () => page.evaluate(() => {
    const body = document.getElementById("body")!;
    const p = [...body.children].find((el) => el.tagName === "P")!;
    return { panel: body.clientWidth, text: p.getBoundingClientRect().width };
  });

  await pick(page, "right");
  const edge = await width();
  await pick(page, "centre");
  const centre = await width();

  expect(centre.panel).toBeGreaterThan(edge.panel);
  expect(centre.text).toBeGreaterThan(edge.text);
  /* And it fills it. What is left over is the padding and nothing else — at the
     edge there is a second margin on top of it, which is the measure doing its
     work where the panel is narrow. */
  const pad = await page.evaluate(() => {
    const st = getComputedStyle(document.getElementById("body")!);
    return parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
  });
  expect(centre.panel - centre.text).toBeCloseTo(pad, 0);
  expect(edge.panel - edge.text).toBeGreaterThan(pad);
});

test("the minimap never sits under the reader, in either place", async ({ page }) => {
  for (const width of [1400, 1000]){
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    for (const want of ["right", "centre"]){
      await pick(page, want);
      await expect.poll(async () => clear(await boxes(page)),
                        { message: `при ${width}px в состоянии «${want}» мини-карта под ридером` })
        .toBe(true);
    }
  }
});

/* Where it is out of the way matters as much as that it is. Given room beside a
   centred panel, the minimap stays in its own corner rather than travelling
   across the screen for no reason. */
test("centred and given room, the minimap stays in its corner", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page);
  await pick(page, "centre");
  await expect.poll(async () => {
    const { mini, vw } = await boxes(page);
    return vw - (mini.x + mini.width) < 20;
  }, { message: "мини-карта уехала из угла, хотя место было" }).toBe(true);
});

/* And given no room, it gets out of the way rather than staying put politely. */
test("centred without room, the minimap goes left of the panel", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await open(page);
  await pick(page, "centre");
  await expect.poll(async () => {
    const { reader, mini } = await boxes(page);
    return mini.x + mini.width <= reader.x + 1;
  }, { message: "мини-карта осталась под ридером, хотя места не было" }).toBe(true);
});

/* Closed, the panel leaves the screen. It slides out by its own width, which is
   the whole distance only while it stands at the right edge: moved inward, the
   gap it was given stays uncovered and half the panel sits there in view. */
test("closed, it leaves the screen from wherever it was standing", async ({ page }) => {
  for (const want of ["right", "centre"]){
    await open(page);
    await pick(page, want);
    await page.locator("#btn-close").click();
    await expect.poll(async () => {
      const box = (await page.locator("#reader").boundingBox())!;
      const vw = await page.evaluate(() => document.documentElement.clientWidth);
      return box.x >= vw - 1;
    }, { message: `в состоянии «${want}» ридер остался на экране` }).toBe(true);
  }
});

test("the choice survives a reload", async ({ page }) => {
  await open(page);
  await pick(page, "centre");
  const centred = (await boxes(page)).reader.width;
  await page.reload();
  await open(page);
  expect((await boxes(page)).reader.width).toBe(centred);
});

/* Chosen anywhere, it becomes the default everywhere; chosen here, it stays
   here. So a base opened for the first time looks the way the last one did, and
   a base that was told otherwise keeps being told. */
test("a base remembers its own choice over the one made elsewhere", async ({ page }) => {
  const id = payload(".kbdd/kb.html").id;
  await page.evaluate((base) => {
    localStorage.setItem("kbdd:place", "right");
    localStorage.setItem(`kbdd:place:${base}`, "centre");
  }, id);
  await page.reload();
  await open(page);
  const { reader, vw } = await boxes(page);
  /* Narrower than the screen first: two states both have equal gaps if one of
     them is the whole width, so «centred» on its own would be
     satisfied by the answer this test exists to rule out. */
  expect(reader.width).toBeLessThan(vw - 8);
  expect(Math.abs(reader.x - (vw - reader.x - reader.width))).toBeLessThan(2);
});

test("a base never told anything takes the choice made elsewhere", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("kbdd:place", "centre"));
  await page.reload();
  await open(page);
  const { reader, vw } = await boxes(page);
  expect(reader.width).toBeLessThan(vw - 8);
  expect(Math.abs(reader.x - (vw - reader.x - reader.width))).toBeLessThan(2);
});

/* A phone has one place for the panel and no choice to make. The control is not
   greyed out there, it is absent: a chooser with nothing to choose costs a row
   of a bar that already wraps to three. */
test("below 720px there is nothing to choose and nothing offering to", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await expect(page.locator("#btn-place")).toBeHidden();
  const { reader, vw } = await boxes(page);
  expect(Math.round(reader.width)).toBe(vw);
});

/* A private window, cleared site data, a browser told to keep none. The reader
   opens at its default and says nothing about it. */
test("no storage at all is the default state and not an error", async ({ page }) => {
  await page.addInitScript(() => {
    const no = () => { throw new DOMException("denied", "SecurityError"); };
    Object.defineProperty(window, "localStorage", { get: () => ({ getItem: no, setItem: no }) });
  });
  const errors = await openArtefact(page, ".kbdd/kb.html");
  await open(page);
  const { reader, vw } = await boxes(page);
  expect(Math.round(reader.x + reader.width)).toBe(vw);
  await pick(page, "centre");
  expect(errors).toEqual([]);
});
