/**
 * How big the note's text is.
 *
 * One factor over the prose, chosen by whoever is reading, in steps. Only the
 * note's text: the bar, the tabs and the map are the browser's own zoom to
 * scale, and that zoom takes the whole application with it — which is the one
 * thing this control exists not to do.
 *
 * The diagrams inside a note stay as they are. Their boxes are fixed geometry
 * (`diagram.tsx`), and text grown past them is clipped rather than read.
 *
 * Remembered once for the browser rather than per base: text size is a fact
 * about somebody's eyes and screen, not about a project. Two keys, one per base,
 * would read as a setting that did not stick — grown in one
 * base, still small in the next one opened.
 */

import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact, payload } from "./helpers.ts";

const OWN = ".kbdd/kb.html";
const OTHER = "tests-e2e/atlas-fixture/.kbdd/kb.html";
const A = payload(OWN).notes[0].path;

/* The key is a promise to everybody who already chose: renamed, it forgets
   them all. So a test that knows it knows the thing worth keeping, not one
   thing too many. */
const KEY = "kbdd:text-size";

const larger = (page: Page) => page.getByRole("button", { name: word("reader.larger") });
const smaller = (page: Page) => page.getByRole("button", { name: word("reader.smaller") });

/* The panel slides in, and a box measured while it is still sliding is the box
   it was leaving. */
const open = async (page: Page, path: string) => {
  await page.evaluate((p) => window.__kbdd.open(p), path);
  await page.waitForFunction(() => {
    const t = getComputedStyle(document.getElementById("reader")!).transform;
    return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)";
  });
};

/* Every construct the markdown parser turns out, in one note. Written here
   rather than found in the base: a base's notes are rewritten, and a check that
   covers «whatever the first note happens to contain» covers less every time
   somebody shortens it. The diagram is named by asking the payload which graph
   the base holds, for the same reason. */
const GRAPH = Object.keys(payload(OWN).graphs)[0];
const FIXTURE = [
  "# Первый уровень",
  "",
  `Абзац с \`кодом\`, **жирным**, *курсивом*, [живой ссылкой](${A}) и [мёртвой](nowhere.md).`,
  "",
  "## Второй уровень",
  "",
  "### Третий уровень",
  "",
  "- пункт списка",
  "- [ ] задача",
  "",
  "1. нумерованный",
  "",
  "> цитата",
  "",
  "| Столбец | Ещё |",
  "|---|---|",
  "| ячейка | `код` |",
  "",
  "```",
  "блок кода",
  "```",
  "",
  "```mermaid",
  "graph TD; a-->b",
  "```",
  "",
  `<!-- kbdd:begin id=${GRAPH} -->`,
  "```mermaid",
  "graph TD; a-->b",
  "```",
  "<!-- kbdd:end -->",
].join("\n");

/* The fixture put where a note goes, by the same two calls the reader makes:
   the parser into #body, then a diagram drawn into each placeholder. */
const lay = (page: Page) => page.evaluate((fixture) => {
  const k = window.__kbdd;
  const body = document.getElementById("body")!;
  body.innerHTML = k.md(fixture, "fixture.md");
  body.querySelectorAll<HTMLElement>(".diagram").forEach((d) => k.drawDiagram(d, d.dataset.graph!));
}, FIXTURE);

/* Size of every element that carries text of its own, in document order, split
   by whether it sits in a diagram. An element with only children in it has no
   size anybody reads. */
const sizes = (page: Page) => page.evaluate(() => {
  const prose: { tag: string; px: number }[] = [];
  const drawn: { tag: string; px: number }[] = [];
  for (const el of document.querySelectorAll("#body *")){
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (!own) continue;
    const at = { tag: el.tagName.toLowerCase(), px: parseFloat(getComputedStyle(el).fontSize) };
    (el.closest(".diagram") ? drawn : prose).push(at);
  }
  return { prose, drawn };
});

const px = (page: Page, selector: string) =>
  page.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize), selector);

const token = (page: Page, name: string) =>
  page.evaluate((n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)), name);

test.beforeEach(async ({ page }) => {
  expect(await openArtefact(page, OWN)).toEqual([]);
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
});

/* The rule the whole control rests on: one factor, applied to everything that
   is prose. A size left in pixels anywhere in typography.css is text that stays
   small while the rest grows, and a check per selector would not know about the
   selector added next month. So every piece of text is asked, and the ratios
   have to agree. */
test("every piece of a note's text grows by one factor, and the diagrams do not", async ({ page }) => {
  await open(page, A);
  await lay(page);
  const before = await sizes(page);
  const tags = new Set(before.prose.map((s) => s.tag));
  /* The fixture is what makes «every» mean something, so it is held to it. */
  for (const tag of ["h1", "h2", "h3", "p", "li", "code", "strong", "em", "th", "td", "a"])
    expect(tags, `в заметке-образце нет <${tag}>`).toContain(tag);
  expect(before.drawn.length).toBeGreaterThan(0);

  await larger(page).click();
  const after = await sizes(page);

  expect(after.prose.map((s) => s.tag)).toEqual(before.prose.map((s) => s.tag));
  const ratios = after.prose.map((s, i) => s.px / before.prose[i].px);
  expect(ratios[0]).toBeGreaterThan(1.01);
  for (const [i, r] of ratios.entries())
    expect(r, `<${before.prose[i].tag}> вырос не так, как остальной текст`).toBeCloseTo(ratios[0], 3);
  expect(after.drawn).toEqual(before.drawn);
});

test("smaller is smaller, by the same rule", async ({ page }) => {
  await open(page, A);
  const before = await px(page, "#body p");
  await smaller(page).click();
  expect(await px(page, "#body p")).toBeLessThan(before);
});

/* Leaving to edit is not leaving the size. Without this the note is read at a
   comfortable size and then written at 13.5px — the moment one needs to see it
   best. */
test("the editing field grows with the prose", async ({ page }) => {
  await open(page, A);
  const prose = await px(page, "#body p");
  const field = await px(page, "#edit");
  await larger(page).click();
  const grew = (await px(page, "#body p")) / prose;
  expect((await px(page, "#edit")) / field).toBeCloseTo(grew, 3);
});

/* The scale ends, and the button says so by refusing rather than by doing
   nothing when pressed. Walked to each end rather than counted: a test that
   knows how many steps there are knows one thing too many. */
test("both ends of the scale refuse the press rather than ignore it", async ({ page }) => {
  await open(page, A);
  const normal = await px(page, "#body p");
  for (const [button, other] of [[larger, smaller], [smaller, larger]]){
    for (let i = 0; i < 20 && await button(page).isEnabled(); i++) await button(page).click();
    await expect(button(page)).toBeDisabled();
    await expect(other(page)).toBeEnabled();
  }
  expect(await px(page, "#body p")).toBeLessThan(normal);
});

test("the choice survives a reload", async ({ page }) => {
  await open(page, A);
  await larger(page).click();
  await larger(page).click();
  const chosen = await px(page, "#body p");
  await page.reload();
  await open(page, A);
  expect(await px(page, "#body p")).toBe(chosen);
});

/* One choice for the browser. The other base was told something else first,
   which is the case that tells one key from two: with a key per base, it would
   go on answering with its own. */
test("chosen in one base, it is the size in every base", async ({ page }) => {
  expect(await openArtefact(page, OTHER)).toEqual([]);
  await open(page, payload(OTHER).notes[0].path);
  await larger(page).click();

  expect(await openArtefact(page, OWN)).toEqual([]);
  await open(page, A);
  await smaller(page).click();
  await smaller(page).click();
  const chosen = await px(page, "#body p");

  expect(await openArtefact(page, OTHER)).toEqual([]);
  await open(page, payload(OTHER).notes[0].path);
  expect(await px(page, "#body p")).toBe(chosen);
});

/* Whatever sits under the key is somebody else's writing until proven a step:
   an old format, a hand in the console, a number from another version's scale.
   Not a step means the default, and the default is the design's own size. */
test("a stored value that is not a step is the default size", async ({ page }) => {
  for (const junk of ["3", "banana", "", "1.0000001"]){
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, junk]);
    await page.reload();
    await open(page, A);
    expect(await px(page, "#body p"), `«${junk}» дал не тот размер`)
      .toBe(await token(page, "--text-body"));
  }
});

/* A private window, cleared site data, a browser told to keep none. The size
   still changes for as long as the page is open, and nothing complains. With no
   storage the `ru` project cannot make the page Russian (words.ts), so the button
   is found by its id, not by its word. */
test("no storage at all changes nothing but the memory", async ({ page }) => {
  await page.addInitScript(() => {
    const no = () => { throw new DOMException("denied", "SecurityError"); };
    Object.defineProperty(window, "localStorage",
                          { get: () => ({ getItem: no, setItem: no, removeItem: no }) });
  });
  const errors = await openArtefact(page, OWN);
  await open(page, A);
  const before = await px(page, "#body p");
  await page.click("#btn-larger");
  expect(await px(page, "#body p")).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

/* A phone is where a size is asked for most, so the control stays — unlike the
   place chooser, which has nothing to choose there. And it must not cost the
   head its last button: the close cross is what gets pushed off first. */
test("on a phone the control is there, and the head still fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, A);
  await expect(larger(page)).toBeVisible();
  await expect(smaller(page)).toBeVisible();
  const outside = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#rhead button")]
    .filter((b) => b.offsetParent)
    .filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; })
    .map((b) => b.id));
  expect(outside).toEqual([]);
});
