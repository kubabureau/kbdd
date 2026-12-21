/*
 * The theme toggle has two positions and reads what is actually on screen. A
 * cycle through "no attribute → dark → light" would, on a machine already set
 * to dark, set dark on the first click and change nothing visible, so the
 * button would look broken until the second press. Reading the screen only
 * means something in a real browser, because the fallback it reads is
 * prefers-color-scheme.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact } from "./helpers.ts";

const SAMPLE = ["#bar", "#reader", ".tbtn", ".chip", "#hint"];

const paint = (page: Page) =>
  page.evaluate((sel) => {
    const of = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderColor].join(" | ");
    };
    const out: Record<string, string> = { body: of(document.body) };
    for (const q of sel) {
      const el = document.querySelector(q);
      if (el) out[q] = of(el);
    }
    return out;
  }, SAMPLE);

for (const [name, file, button] of [
  ["the base page", ".kbdd/kb.html", "#btn-theme"],
]) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      const errors = await openArtefact(page, file);
      expect(errors).toEqual([]);
    });

    test("one click always sets an explicit theme, whatever the system says", async ({ page }) => {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
        await page.click(button);
        const set = await page.getAttribute("html", "data-theme");
        expect(["light", "dark"]).toContain(set);
        /* And it must be the opposite of what was on screen, or the click did nothing. */
        expect(set).not.toBe(scheme);
      }
    });

    test("the next click flips it and never falls back to unset", async ({ page }) => {
      await page.click(button);
      const first = await page.getAttribute("html", "data-theme");
      await page.click(button);
      const second = await page.getAttribute("html", "data-theme");
      expect(second).not.toBe(first);
      expect(["light", "dark"]).toContain(second);

      await page.click(button);
      expect(await page.getAttribute("html", "data-theme")).toBe(first);
    });

    test("switching the theme actually repaints — nothing keeps its old colour", async ({ page }) => {
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
      const light = await paint(page);
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      const dark = await paint(page);

      expect(Object.keys(light).length).toBeGreaterThan(1);
      const unchanged = Object.keys(light).filter((k) => light[k] === dark[k]);
      expect(unchanged).toEqual([]);
    });
  });
}

/* The choice is kept in this browser and set before anything is drawn:
   a theme that resets to the system's on every reload, while the text size and
   the reader's place are kept, reads as a fault. */
test("the theme chosen is the theme after a reload", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const before = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  await page.click("#btn-theme");
  const chosen = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  expect(chosen).not.toBe(before);
  await page.reload();
  /* Read as the document parses, before the bundle runs. */
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe(chosen);
});
