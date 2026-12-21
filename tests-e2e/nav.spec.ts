/**
 * How to leave a base's screen.
 *
 * With one link in the bar, to the list of bases, there is no way from a base
 * to the atlas and no way into a neighbour except back through the list or a
 * link somebody wrote in prose.
 *
 * What is offered is this base's own declared neighbours and nothing further. A
 * neighbour's neighbour is not addressed from here and is not reachable from
 * here either, and each is named by the word this base writes in a
 * link rather than by the registry's word for the same folder (ADR-0007).
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, word } from "./words.ts";
import { rmSync } from "node:fs";
import path from "node:path";
import { PORT, makeBase, openArtefact, scratch, serve } from "./helpers.ts";

let origin: string;
let server: ChildProcess;
let dir: string;

const at = (...rest: string[]) => path.join(dir, ...rest);

test.beforeAll(async () => {
  dir = scratch();
  makeBase(at("registry"), { bases: { left: "../left", right: "../right", shut: "../shut" },
                             notes: { "README.md": "# Реестр\n" } });
  /* One that declares a neighbour it can reach, and one it cannot: `shut` is
     connected and closed, which is a real state of this process (ADR-0006). */
  /* Local names on the left, connection names on the right — and they differ
     on purpose: the registry calls them `right` and `shut` (ADR-0007). */
  makeBase(at("left"), { bases: { neighbour: "right", locked: "shut" },
                         notes: { "README.md": "# Левая\n" } });
  makeBase(at("right"), { notes: { "README.md": "# Правая\n" } });
  makeBase(at("shut"), { notes: { "README.md": "# Закрытая\n" } });
  /* Live reload off: none of these tests is about it, and a page reloading
     under an assertion is a failure that names something else
     (`shell/serve.ts` says the same from the other side). */
  ({ server, origin } = await serve("registry", PORT.nav + test.info().workerIndex, dir,
                                  { KBDD_CEILING: dir, HOME: dir, KBDD_NO_RELOAD: "1" }));
});

test.afterAll(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("a base offers the list and the atlas", async ({ page }) => {
  await page.goto(`${origin}/left`);
  await expect(page.locator("#nav a")).toHaveText([word("bar.bases"), word("bar.atlas")]);
  await page.locator("#nav a", { hasText: word("bar.atlas") }).click();
  await expect(page).toHaveURL(`${origin}/atlas`);
});

/* Standing on it, the atlas is not offered as somewhere to go. */
test("the atlas offers the list and does not offer itself", async ({ page }) => {
  await page.goto(`${origin}/atlas`);
  await expect(page.locator("#nav a")).toHaveText([word("bar.bases")]);
});

test("a neighbour is reached without going back through the list", async ({ page }) => {
  await page.goto(`${origin}/left`);
  await page.locator("#btn-near").click();
  /* By the name this base writes, not the registry's: the registry calls that
     folder `right`, and the prose here calls it `neighbour`. A base name is
     lowercase Latin by rule, so the two words can differ but neither can be
     Russian. */
  const offered = await page.locator("#menu .mitem").allTextContents();
  expect(new Set(offered)).toEqual(new Set(["neighbour", "locked"]));
  await page.locator("#menu .mitem", { hasText: "neighbour" }).click();
  await expect(page).toHaveURL(`${origin}/right`);
});

/* One Esc drops one thing, and an open menu is the first: the reader behind it
   stays until the next. */
test("Esc closes the menu first, and the reader only after", async ({ page }) => {
  await page.goto(`${origin}/left?note=README.md`);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.locator("#btn-near").click();
  await expect(page.locator("#menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#menu")).toBeHidden();
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

test("a neighbour that is closed is not offered as somewhere to go", async ({ page }) => {
  await page.request.post(`${origin}/bases`, { data: { do: "close", name: "shut" } });
  await page.goto(`${origin}/left`);
  await page.locator("#btn-near").click();
  await expect(page.locator("#menu .mitem")).toHaveText(["neighbour"]);
  /* Left open for whatever runs next: these tests share one server. */
  await page.request.post(`${origin}/bases`, { data: { do: "open", name: "shut" } });
});

test("a base with no reachable neighbour offers no button at all", async ({ page }) => {
  await page.goto(`${origin}/right`);
  await expect(page.locator("#nav a")).toHaveText([word("bar.bases"), word("bar.atlas")]);
  await expect(page.locator("#btn-near")).toHaveCount(0);
});

/* A file has no list behind it, and a link to `/` from a page somebody was
   given would lead into whatever happens to be at that address. */
test("an artefact opened from a file offers nothing", async ({ page }) => {
  expect(await openArtefact(page, ".kbdd/kb.html")).toEqual([]);
  await expect(page.locator("#nav a")).toHaveCount(0);
  await expect(page.locator("#btn-near")).toHaveCount(0);
});

/* The number is a guard against a regression, not a target: it may be raised,
   but not silently.

It is 181 with the switch between planes in the bar: one more thing in the
   bar, and at 390px the brand and the ways out already fill the first row and
   the search and the tools the second. Showing only the plane to go
   to instead of both still costs the row, so both stay and say which stands.
   Elsewhere in the bar would not help either: below 720px the reader covers
   the whole screen, bar included, so the switch is reached with the reader
   closed wherever it stands. */
test("the phone bar does not gain a row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/left`);
  await expect(page.locator("#btn-near")).toBeVisible();
  const bar = (await page.locator("#bar").boundingBox())!;
  expect(bar!.height).toBeLessThanOrEqual(181);
});
