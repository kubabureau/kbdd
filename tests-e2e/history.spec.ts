/**
 * Back and forward through what was read.
 *
 * Opening a note is a visit, written to the address. Without that, Back leaves
 * the page with every tab on it, a reload loses the place, and an address
 * points at a base rather than at what is being read. The address carries
 * `?note=` for a cross-base link too (ADR-0007) — so the reader writes the same
 * key boot reads.
 *
 * One mechanism, not two. `pushState` on opening a note *is* the application's
 * history laid over the browser's: at the bottom of the notes, the next Back
 * leaves the page because there is nothing of the page's left, and no code says
 * so.
 *
 * Tabs and history are different things, deliberately, and the split is the one
 * every browser already taught: tabs are the documents that are open, history is
 * the order they were visited in.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact, payload, url } from "./helpers.ts";

const NOTES = payload(".kbdd/kb.html").notes.map((n) => n.path);
const [A, B, C] = NOTES;

const openIn = (page: Page, path: string) => page.evaluate((p) => window.__kbdd.open(p), path);
const shown = (page: Page) => page.locator("#rpath").textContent();
const noteIn = (page: Page) => page.evaluate(() => new URL(location.href).searchParams.get("note"));

test.beforeEach(async ({ page }) => {
  expect(await openArtefact(page, ".kbdd/kb.html")).toEqual([]);
});

test("opening a note says so in the address", async ({ page }) => {
  await openIn(page, A);
  expect(await noteIn(page)).toBe(A);
  expect(await shown(page)).toBe(A);
});

/* A node on the map is named by its id; a link and the address name a note by
   its path. Opening from the map and opening from a link have to leave the same
   address behind, or one key would mean two things (ADR-0007) — and the reader
   is opened by id far more often than by path. */
test("the address names the note the way a link does, not the way a node is",
  async ({ page }) => {
  const note = payload(".kbdd/kb.html").notes.find((n) => n.id !== n.path)!;
  await page.evaluate((id) => window.__kbdd.open(id), note.id);
  expect(await shown(page)).toBe(note.path);
  expect(await noteIn(page)).toBe(note.path);
});

test("back and forward walk the notes that were visited", async ({ page }) => {
  await openIn(page, A);
  await openIn(page, B);
  expect(await shown(page)).toBe(B);

  await page.goBack();
  expect(await shown(page)).toBe(A);
  expect(await noteIn(page)).toBe(A);

  await page.goForward();
  expect(await shown(page)).toBe(B);
});

/* The bottom of the stack, which is the whole reason no fallback is written:
   one more Back after this one is the browser's business, not the page's. */
test("back past the first note closes the reader rather than leaving the page",
  async ({ page }) => {
  const before = await page.evaluate(() => history.length);
  await openIn(page, A);
  expect(await page.evaluate(() => history.length)).toBe(before + 1);

  await page.goBack();
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  expect(await noteIn(page)).toBe(null);
});

test("a note opened twice is one visit, not two", async ({ page }) => {
  await openIn(page, A);
  const after = await page.evaluate(() => history.length);
  await openIn(page, A);
  expect(await page.evaluate(() => history.length)).toBe(after);
});

/* Tabs are documents, history is visits. Back returns to a note that is still
   open in its tab — it does not close anything. */
test("back returns to a tab that is still open", async ({ page }) => {
  await openIn(page, A);
  await openIn(page, B);
  expect(await page.locator("#tabs .tab").count()).toBe(2);

  await page.goBack();
  expect(await shown(page)).toBe(A);
  expect(await page.locator("#tabs .tab").count()).toBe(2);
  await expect(page.locator("#tabs .tab.on")).toHaveText(new RegExp("."));
});

test("switching tabs is a visit too", async ({ page }) => {
  await openIn(page, A);
  await openIn(page, B);
  await page.locator("#tabs .tab").first().locator("[role=tab]").click();
  expect(await shown(page)).toBe(A);
  await page.goBack();
  expect(await shown(page)).toBe(B);
});

/* Closing a tab is not navigating away from it: the entry stays, and going back
   to it opens the document again. */
test("closing a tab leaves its entry, and back opens the note again",
  async ({ page }) => {
  await openIn(page, A);
  await openIn(page, B);
  await page.locator("#tabs .tab").first().locator(".x").click();
  expect(await page.locator("#tabs .tab").count()).toBe(1);

  await page.goBack();
  expect(await shown(page)).toBe(A);
  expect(await page.locator("#tabs .tab").count()).toBe(2);
});

/* Arrived from an atlas or from a cross-base link, the page boots already
   showing a note. That first entry has to say so, or Back from the second note
   would close the reader on a page that never had it closed. */
test("back from a second note returns to the one the page arrived on",
  async ({ page }) => {
  await page.goto(`${url(".kbdd/kb.html")}?note=${encodeURIComponent(B)}`);
  await openIn(page, A);
  await page.goBack();
  await expect(page.locator("#reader")).toHaveClass(/open/);
  expect(await shown(page)).toBe(B);
});

test("a reload keeps the note that was open", async ({ page }) => {
  await openIn(page, C || B);
  await page.reload();
  expect(await shown(page)).toBe(C || B);
  await expect(page.locator("#reader")).toHaveClass(/open/);
});

test("the address alone opens the base on that note", async ({ page }) => {
  await page.goto(`${url(".kbdd/kb.html")}?note=${encodeURIComponent(B)}`);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  expect(await shown(page)).toBe(B);
});

/* Some browsers refuse to change the address of a page opened from a file, and
   the artefact is opened from a file by design (ADR-0017). Refused, the address
   stays put and the walk goes on: what must not happen is the reader breaking
   because opening a note threw. */
test("where the address cannot change, the walk still works", async ({ page }) => {
  await page.addInitScript(() => {
    const real = History.prototype.pushState;
    History.prototype.pushState = function (state, title, at){
      if (at !== undefined && at !== null) throw new DOMException("refused", "SecurityError");
      return real.call(this, state, title);
    };
  });
  const errors = await openArtefact(page, ".kbdd/kb.html");
  await openIn(page, A);
  await openIn(page, B);
  expect(await shown(page)).toBe(B);
  await page.goBack();
  expect(await shown(page)).toBe(A);
  expect(errors).toEqual([]);
});

const ID = Object.fromEntries(payload(".kbdd/kb.html").notes.map((n) => [n.path, n.id]));
const reading = (page: Page) => page.evaluate(() => window.__kbdd.READING);

/* The host knows what the reader shows, however it got there: the
   surroundings stand on it, and `focus` — which only moves the map's camera —
   is not sent on Back or on a tab. */
test("the page knows which note is read, however the reader got there", async ({ page }) => {
  expect(await reading(page)).toBe(null);
  await openIn(page, A);
  expect(await reading(page)).toBe(ID[A]);
  await openIn(page, B);
  expect(await reading(page)).toBe(ID[B]);
  await page.goBack();
  expect(await reading(page)).toBe(ID[A]);
  await page.locator("#tabs .tab").nth(1).locator("[role=tab]").click();
  expect(await reading(page)).toBe(ID[B]);
  await page.locator("#tabs .tab").nth(1).locator(".x").click();
  expect(await reading(page)).toBe(ID[A]);
  /* Esc hides the panel; the address keeps the note, and so does the page. */
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  expect(await reading(page)).toBe(ID[A]);
  await openIn(page, A);
  await page.locator("#btn-close").click();
  expect(await reading(page)).toBe(null);
});

test("back past the first note reads nothing", async ({ page }) => {
  await openIn(page, A);
  await page.goBack();
  expect(await reading(page)).toBe(null);
});
