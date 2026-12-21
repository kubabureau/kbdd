/**
 * What the page tells the person, and whether they can see it.
 *
 * The reason this file exists: the reader is translated off-screen until it is
 * opened, so a #status inside #reader would put every message written while
 * the panel is closed where nobody can read it — at x=1288 of a 1280-wide
 * window, with the button that caused it looking simply dead.
 *
 * A test that asserts the text was written passes all the same. These assert
 * that it can be READ: toBeInViewport, not
 * toBeVisible, because an element pushed sideways by a transform is visible in
 * every sense CSS cares about.
 */

import { test, expect, word } from "./words.ts";
import { openArtefact } from "./helpers.ts";

test("that message is readable without opening anything", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  expect(await page.evaluate(() => document.querySelector("#reader")!.classList.contains("open")))
    .toBe(false);
  await expect(page.locator("#status")).toBeInViewport();
});

/*
 * The other half of being readable: not printing on top of something else.
 *
 * With #foot above #reader in the stacking order, on a window narrow enough for
 * the reader to go full width, the status line and the hint print straight onto
 * the note's prose, with nothing behind them — both texts illegible. Visible
 * and legible are not the same property.
 */
test("the status strip never paints over the reader", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const z = await page.evaluate(() => ({
    foot: Number(getComputedStyle(document.querySelector("#foot")!).zIndex),
    reader: Number(getComputedStyle(document.querySelector("#reader")!).zIndex),
    stage: Number(getComputedStyle(document.querySelector("#stage")!).zIndex),
  }));
  expect(z.foot).toBeLessThan(z.reader);
  // …and still above the map, or the strip would be lost behind the graph.
  expect(z.foot).toBeGreaterThan(z.stage);
});

test("on a phone-width window the open reader covers the strip rather than sharing it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await openArtefact(page, ".kbdd/kb.html");
  await page.locator("#nodes .node circle").first().click();
  await expect(page.locator("#reader")).toHaveClass(/open/);

  // Polled, because the panel slides in: measured on the first frame after the
  // class lands, the reader is still off to the right and nothing overlaps yet.
  // They do overlap once it has arrived — which is exactly why the stacking
  // order is the thing under test and not an implementation detail.
  await expect.poll(() => page.evaluate(() => {
    const f = document.querySelector("#foot")!.getBoundingClientRect();
    const r = document.querySelector("#reader")!.getBoundingClientRect();
    return f.left < r.right && r.left < f.right && f.top < r.bottom && r.top < f.bottom;
  })).toBe(true);
  const z = await page.evaluate(() => ({
    foot: Number(getComputedStyle(document.querySelector("#foot")!).zIndex),
    reader: Number(getComputedStyle(document.querySelector("#reader")!).zIndex),
  }));
  expect(z.foot).toBeLessThan(z.reader);
});

// A page opened from a file cannot write, and says which it is before anyone tries.
test("a page opened from a file names its mode where the person is looking", async ({ page }) => {
  expect(await openArtefact(page, ".kbdd/kb.html")).toEqual([]);
  await expect(page.locator("#status")).toContainText(word("server.from_file_readonly"));
  /* And how to get out of it, in the words a project can type: the tool is a
     command there, and there is no package.json for an `npm run` to read. */
  await expect(page.locator("#status")).toContainText("kbdd serve");
  await expect(page.locator("#status")).toBeInViewport();
});

// The save button is the one control that can fail with the reader open.
test("a save that cannot happen is answered, not ignored", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  await page.locator("#nodes .node circle").first().click({ force: true });
  await page.click("#btn-edit");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(word("server.from_file_readonly"));
  await expect(page.locator("#status")).toBeInViewport();
});
