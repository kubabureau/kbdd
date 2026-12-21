/* The map's filter in a browser: the search field and the type chips, and what
   each dims or shows. */
import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { narrowingQuery, openArtefact, payload } from "./helpers.ts";

const TOTAL = payload(".kbdd/kb.html").notes.length;
const TYPES = Object.keys(payload(".kbdd/kb.html").groups);

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(errors).toEqual([]);
});

const shown = (page: Page) => page.evaluate(() => window.__kbdd.SHOWN.size);
const dimmed = (page: Page) => page.locator("#nodes .node.dim").count();
const counter = (page: Page) => page.locator("#count").innerText();

test("nothing is dimmed before anything is typed", async ({ page }) => {
  expect(await dimmed(page)).toBe(0);
  expect(await counter(page)).toBe(`${TOTAL} / ${TOTAL}`);
});

test("search narrows the graph and clearing it restores everything", async ({ page }) => {
  await narrowingQuery(page, TOTAL);
  const narrowed = await shown(page);
  expect(narrowed).toBeGreaterThan(0);
  expect(narrowed).toBeLessThan(TOTAL);
  expect(await counter(page)).toBe(`${narrowed} / ${TOTAL}`);

  await page.fill("#q", "");
  expect(await shown(page)).toBe(TOTAL);
  expect(await dimmed(page)).toBe(0);
});

test("a query nothing matches dims the whole graph", async ({ page }) => {
  await page.fill("#q", "zzzzz-нет-такого-слова");
  expect(await shown(page)).toBe(0);
  expect(await dimmed(page)).toBe(TOTAL);
  expect(await counter(page)).toBe(`0 / ${TOTAL}`);
});

test("search reaches the body of a note, not only its title", async ({ page }) => {
  /* A word that appears in some note's prose and in no title anywhere. If search
     only looked at titles, this query would come back empty.

     It also has to be absent from at least one body, or the query narrows
     nothing and the assertion below is unsatisfiable. A word such as
     `updated`, which every note carries in its frontmatter, will not do: search
     would work and the test could not say so. */
  const { notes } = payload(".kbdd/kb.html");
  const titles = notes.map((n) => n.title.toLowerCase()).join(" ");
  const bodies = notes.map((n) => n.body.toLowerCase());
  const word = bodies
    .flatMap((body) => body.match(/[\p{L}]{7,}/gu) ?? [])
    .find((w) => !titles.includes(w) && bodies.some((b) => !b.includes(w)));

  expect(word, "no body word is absent from every title").toBeTruthy();
  await page.fill("#q", word!);
  expect(await shown(page)).toBeGreaterThan(0);
  expect(await shown(page)).toBeLessThan(TOTAL);
});

test.describe("type chips", () => {
  const chips = (page: Page) => page.locator("#chips .chip");
  const on = (page: Page) => page.locator("#chips .chip.on").count();

  test("one chip per group, all lit at the start", async ({ page }) => {
    expect(await chips(page).count()).toBe(TYPES.length);
    expect(await on(page)).toBe(TYPES.length);
    expect(await shown(page)).toBe(TOTAL);
  });

  test("a plain click switches exactly one type", async ({ page }) => {
    await chips(page).first().click();
    expect(await on(page)).toBe(TYPES.length - 1);
    const withoutOne = await shown(page);
    expect(withoutOne).toBeLessThan(TOTAL);

    await chips(page).first().click();
    expect(await on(page)).toBe(TYPES.length);
    expect(await shown(page)).toBe(TOTAL);
  });

  /* A chip is a toggle button: what the class shows, aria-pressed says. */
  test("a chip says whether it is pressed", async ({ page }) => {
    await expect(chips(page).first()).toHaveAttribute("aria-pressed", "true");
    await chips(page).first().click();
    await expect(chips(page).first()).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#chips .chip[aria-pressed=true]")).toHaveCount(TYPES.length - 1);
  });

  /* The shortcut this exists for: clear everything, then light the one type you
     want, and get the whole map back in a single movement. */
  test("shift-click on a lit chip clears them all", async ({ page }) => {
    await chips(page).first().click({ modifiers: ["Shift"] });
    expect(await on(page)).toBe(0);
    expect(await shown(page)).toBe(0);
    expect(await counter(page)).toBe(`0 / ${TOTAL}`);
  });

  test("shift-click on a dark chip lights them all", async ({ page }) => {
    await chips(page).first().click({ modifiers: ["Shift"] });
    await chips(page).first().click({ modifiers: ["Shift"] });
    expect(await on(page)).toBe(TYPES.length);
    expect(await shown(page)).toBe(TOTAL);
    expect(await counter(page)).toBe(`${TOTAL} / ${TOTAL}`);
  });

  test("clear all, then light one type, and only that type is shown", async ({ page }) => {
    await chips(page).first().click({ modifiers: ["Shift"] });
    await chips(page).nth(1).click();
    expect(await on(page)).toBe(1);
    const only = TYPES[1];
    const expected = payload(".kbdd/kb.html").notes.filter((n) => n.type === only).length;
    expect(await shown(page)).toBe(expected);
  });

  test("the chip says which shortcut it offers", async ({ page }) => {
    const lit = await chips(page).first().getAttribute("title");
    await chips(page).first().click({ modifiers: ["Shift"] });
    const dark = await chips(page).first().getAttribute("title");
    expect(lit).not.toBe(dark);
  });

  test("type and text narrow together, not one instead of the other", async ({ page }) => {
    await narrowingQuery(page, TOTAL);
    const byText = await shown(page);
    await chips(page).first().click();
    expect(await shown(page)).toBeLessThanOrEqual(byText);
  });
});
