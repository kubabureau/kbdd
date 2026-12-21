/*
 * Label crowding, measured rather than looked at.
 *
 * This is the reason the suite runs a real browser at all: the placement in
 * render.ts asks the text for its own width through getComputedTextLength, and
 * jsdom has no such thing — under jsdom every label is a guess and the test
 * would pass whatever the code did.
 *
 * The numbers below are a ceiling, not a target. They record what the
 * placement achieves on a map that was looked at and accepted, at this
 * viewport, so that a change which quietly makes the map harder to read has to
 * argue for itself. Raising them is allowed; raising them without saying why
 * is the thing being prevented.
 *
 * The budget is weighted the way the placer weighs. placeLabels prices an
 * overlap with another label at three and an overlap with a node at one,
 * because the halo keeps text readable over a circle and not over text. Given
 * the choice it takes two node overlaps rather than one label overlap, on
 * purpose. Two separate caps would fail the placer for making the trade it is
 * built to make, so the two counts are summed with the placer's own weights.
 *
 * The hard cap stays only on the overlap that costs legibility: a label over
 * a label. A budget that is raised must not all go to that overlap, so
 * MAX_LABEL_ON_LABEL holds whatever the budget becomes.
 *
 * Measured on a frozen map, not on the base. A base grows one note at a time,
 * and notes nobody has arranged by hand yet land wherever the algorithm puts
 * them, among the arranged ones, and their labels land on their neighbours. A
 * test of the placer that any new note can turn red is a test of the corpus.
 * So the fixture is a map of 61 notes that was looked at and accepted: its
 * types, links and positions, with neutral titles and each note's prose
 * replaced by its links, which is all that placement reads. Unarranged notes
 * in one cluster measure the corpus again, not the placer, so every note of
 * the fixture has its place in `layout.json`. It measures 0 and 0, and
 * CROWDING_BUDGET is that: 0. A placer that takes only the first slot turns it
 * red. The other tests here read the real base, where what they ask does not
 * grow with it.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact } from "./helpers.ts";

const FROZEN = "tests-e2e/labels-fixture/.kbdd/kb.html";
const MAX_LABEL_ON_LABEL = 3;
const LABEL_WEIGHT = 3, NODE_WEIGHT = 1;
const CROWDING_BUDGET = 0 * LABEL_WEIGHT + 0 * NODE_WEIGHT;

const measure = async (page: Page) =>
  page.evaluate(() => {
    const nodes = [...document.querySelectorAll<SVGGElement>("#nodes .node")];
    const labels = nodes.map((g) => g.querySelector("text")!.getBoundingClientRect());
    const circles = nodes.map((g) => g.querySelector("circle")!.getBoundingClientRect());
    const hits = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

    let labelOnLabel = 0;
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++)
        if (hits(labels[i], labels[j])) labelOnLabel++;

    /* A label over its own node is by design — the halo keeps it readable.
       A label over someone else's node is the defect. */
    let labelOnNode = 0;
    for (let i = 0; i < labels.length; i++)
      for (let j = 0; j < circles.length; j++)
        if (i !== j && hits(labels[i], circles[j])) labelOnNode++;

    return { labelOnLabel, labelOnNode, total: nodes.length };
  });

test("labels do not pile up on each other or on other nodes", async ({ page }) => {
  const errors = await openArtefact(page, FROZEN);
  expect(errors).toEqual([]);

  const seen = await measure(page);
  test.info().annotations.push({ type: "crowding", description: JSON.stringify(seen) });

  expect(seen.total).toBeGreaterThan(30);
  expect(seen.labelOnLabel).toBeLessThanOrEqual(MAX_LABEL_ON_LABEL);
  expect(seen.labelOnLabel * LABEL_WEIGHT + seen.labelOnNode * NODE_WEIGHT)
    .toBeLessThanOrEqual(CROWDING_BUDGET);
});

test("every label is truncated to something that fits a node", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  /* Placement can only do so much: an untruncated 65-character title is wider
     than any slot, so the cap is what makes placement solvable at all. */
  const widest = await page.evaluate(() =>
    Math.max(...[...document.querySelectorAll<SVGGElement>("#nodes .node text")].map((t) => t.textContent.length)));
  expect(widest).toBeLessThanOrEqual(30);
});

test("the full title survives where truncation would lose it", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const clipped = await page.evaluate(() => {
    const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")]
      .find((n) => n.querySelector("text")!.textContent.endsWith("…"));
    if (!g) return null;
    return { shown: g.querySelector("text")!.textContent, full: g.querySelector("title")!.textContent };
  });
  /* If nothing is clipped the guarantee is vacuous, not satisfied. */
  expect(clipped).not.toBeNull();
  expect(clipped!.full!.length).toBeGreaterThan(clipped!.shown!.length);
  expect(clipped!.full!.startsWith(clipped!.shown!.slice(0, -1).trimEnd())).toBe(true);
});

test("placement is recomputed after a node is dragged", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const before = await measure(page);

  /* Drag the busiest node a long way and let the placement settle again.
     Without the recompute the labels it used to avoid stay avoided forever. */
  const box = await page.evaluate(() => {
    const { NODES } = window.__kbdd;
    const busiest = NODES.reduce((a, b) => (a.deg >= b.deg ? a : b));
    const el = document.querySelector(`#nodes .node[data-id="${CSS.escape(busiest.id)}"] circle`);
    const r = el!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 140, { steps: 12 });
  await page.mouse.up();

  const after = await measure(page);
  expect(after.labelOnLabel).toBeLessThanOrEqual(MAX_LABEL_ON_LABEL + 1);
  expect(after.total).toBe(before.total);
});
