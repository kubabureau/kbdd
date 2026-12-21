/**
 * The edges of a selected note are lit from it.
 *
 * The ring says which notes are selected and nothing about what they are
 * connected to — and on a dense map that is the next question, answered
 * otherwise by squinting along grey lines. Each edge of a selected note fades
 * from the ring's colour at that note into the plain line at the neighbour.
 *
 * Asked of the page's own drawing: the gradient's ends as numbers against the
 * nodes' positions, its colours as the browser computes them. A screenshot looked
 * at by eye passes with the ends swapped, and swapped ends are most of what a
 * gradient can get wrong.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact } from "./helpers.ts";

const SELF = ".kbdd/kb.html";
/* This corpus declares no relations, so every edge in it is a prose link. The
   neighbour fixture carries both kinds on purpose. */
const NEIGHBOUR = "tests-e2e/atlas-neighbour/.kbdd/kb.html";

/* Every edge as the page paints it right now: the notes it joins, its computed
   stroke and, when that stroke names a gradient, the gradient's ends and stops. */
const edges = (page: Page) => page.evaluate(() => {
  const nums = (el: Element, ...names: string[]) => names.map((a) => Number(el.getAttribute(a)));
  return [...document.querySelectorAll<SVGElement>("#edges .edge")].map((ln) => {
    const style = getComputedStyle(ln);
    const ref = style.stroke.match(/^url\("?#([^")]+)"?\)$/);
    const grad = ref && document.getElementById(ref[1]);
    return {
      s: ln.dataset.s!, t: ln.dataset.t!, sem: ln.classList.contains("sem"),
      stroke: style.stroke, opacity: style.strokeOpacity,
      grad: grad && {
        units: grad.getAttribute("gradientUnits"),
        ends: nums(grad, "x1", "y1", "x2", "y2"),
        stops: [...grad.querySelectorAll("stop")]
          .map((s) => [Number(s.getAttribute("offset")), getComputedStyle(s).stopColor]),
      },
    };
  });
});

const touches = (e: { s: string; t: string }, id: string) => e.s === id || e.t === id;

/* Nodes a press can reach: the point at the centre of the circle is that circle,
   not a neighbour drawn over it or the bar laid over the map. Nearest the middle
   first, so a drag has room on every side. */
const reachable = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector("#svg")!.getBoundingClientRect();
  const mid = { x: (svg.left + svg.right) / 2, y: (svg.top + svg.bottom) / 2 };
  const out: { id: string; x: number; y: number; d: number }[] = [];
  for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
    const c = g.querySelector("circle")!, r = c.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (document.elementFromPoint(x, y) !== c) continue;
    out.push({ id: g.dataset.id!, x, y, d: Math.hypot(x - mid.x, y - mid.y) });
  }
  return out.sort((a, b) => a.d - b.d);
});

const model = (page: Page) => page.evaluate(() =>
  window.__kbdd.EDGES.map(({ s, t, sem }) => ({ s, t, sem })));

const where = (page: Page, id: string) => page.evaluate((id) => {
  const nd = window.__kbdd.NODES.find((n) => n.id === id)!;
  return [nd.x, nd.y];
}, id);

/* The gesture a person uses, not a write into the selection: what is under test
   is what the map shows after it. */
const toggle = async (page: Page, at: { x: number; y: number }) => {
  await page.keyboard.down("Shift");
  await page.mouse.click(at.x, at.y);
  await page.keyboard.up("Shift");
};

/* The colour of a selected node's ring, and of an edge nobody selected — the two
   ends a lit edge runs between. */
const colours = (page: Page) => page.evaluate(() => {
  const sel = new Set(window.__kbdd.SEL);
  const plain = [...document.querySelectorAll<SVGElement>("#edges .edge:not(.sem)")]
    .find((ln) => !sel.has(ln.dataset.s!) && !sel.has(ln.dataset.t!))!;
  return {
    ring: getComputedStyle(document.querySelector("#nodes .node.sel circle")!).stroke,
    plain: getComputedStyle(plain).stroke,
  };
});

/* A note that is both ends of the links it has: the source of one and the target
   of another. The light means «connected to what you selected», so a link
   written towards the note has to fade from it exactly as one written away. */
const twoWay = async (page: Page) => {
  const all = await model(page);
  /* The bases these specs open have one; a spec that found none says so. */
  return (await reachable(page)).find(({ id }) =>
    all.some((e) => e.s === id) && all.some((e) => e.t === id))!;
};

test.describe("the edges of the selection", () => {
  test.beforeEach(async ({ page }) => {
    expect(await openArtefact(page, SELF)).toEqual([]);
  });

  test("fade from the selected note to each neighbour, whichever way the link points",
    async ({ page }) => {
    const pick = await twoWay(page);
    expect(pick).toBeTruthy();
    expect((await edges(page)).filter((e) => e.grad)).toEqual([]);

    await toggle(page, pick);
    const painted = await edges(page);
    const mine = painted.filter((e) => touches(e, pick.id));
    expect(mine.some((e) => e.s === pick.id)).toBe(true);
    expect(mine.some((e) => e.t === pick.id)).toBe(true);

    const from = await where(page, pick.id);
    for (const e of mine){
      const to = await where(page, e.s === pick.id ? e.t : e.s);
      expect({ units: e.grad?.units, ends: e.grad?.ends }, `${e.s} — ${e.t}`)
        .toEqual({ units: "userSpaceOnUse", ends: [...from, ...to] });
    }

    /* Only these. A base of 1251 notes has thousands of edges, and a gradient on
       each is paid for on every frame of every drag. */
    expect(painted.filter((e) => e.grad && !touches(e, pick.id))).toEqual([]);
    expect(await page.locator("#svg linearGradient").count()).toBe(mine.length);
  });

  test("run from the ring's colour into the plain line's, in either theme",
    async ({ page }) => {
    const pick = await twoWay(page);
    await toggle(page, pick);

    const seen: Record<string, string> = {};
    for (const theme of ["light", "dark"]){
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const { ring, plain } = await colours(page);
      const lit = (await edges(page)).filter((e) => touches(e, pick.id));
      expect(lit.length).toBeGreaterThan(0);
      for (const e of lit)
        expect(e.grad?.stops, `${theme}: ${e.s} — ${e.t}`).toEqual([[0, ring], [1, plain]]);
      seen[theme] = ring;
    }
    /* Otherwise the loop above asked the same question twice. */
    expect(seen.light).not.toBe(seen.dark);
  });

  test("go back to the plain line when the selection is cleared", async ({ page }) => {
    const pick = await twoWay(page);
    await toggle(page, pick);
    expect((await edges(page)).filter((e) => e.grad).length).toBeGreaterThan(0);
    const { plain } = await colours(page);

    await page.keyboard.press("Escape");
    const painted = await edges(page);
    expect(painted.filter((e) => e.grad || e.stroke !== plain)).toEqual([]);
    expect(await page.locator("#svg linearGradient").count()).toBe(0);
  });

  /* Both ends are selected, so there is no near end to fade from: the edge reads
     as «these two are connected» and is lit whole. */
  test("between two selected notes is the accent all the way, with no fade",
    async ({ page }) => {
    const near = await reachable(page);
    const ids = new Set(near.map((n) => n.id));
    const pair = (await model(page)).find((e) => ids.has(e.s) && ids.has(e.t))!;
    expect(pair).toBeTruthy();
    const [a, b] = [pair.s, pair.t].map((id) => near.find((n) => n.id === id)!);

    await toggle(page, a);
    await toggle(page, b);
    const { ring } = await colours(page);
    const painted = await edges(page);

    const joint = painted.filter((e) => touches(e, a.id) && touches(e, b.id));
    expect(joint.length).toBeGreaterThan(0);
    for (const e of joint)
      expect({ stroke: e.stroke, opacity: e.opacity, grad: e.grad })
        .toEqual({ stroke: ring, opacity: "1", grad: null });

    /* And each keeps fading its other edges from itself. */
    for (const one of [a, b]){
      const from = await where(page, one.id);
      for (const e of painted.filter((e) => touches(e, one.id) && !joint.includes(e)))
        expect(e.grad?.ends.slice(0, 2), `${e.s} — ${e.t}`).toEqual(from);
    }
  });

  /* The ends are the line's ends in the scene's own units, so they are set
     wherever the lines are: on every move of a node, and when Layout
     (`map.layout`) throws the lines away and draws them again. */
  test("follow their note when it is dragged and when the layout is recomputed",
    async ({ page }) => {
    const pick = await twoWay(page);
    await toggle(page, pick);
    const before = await where(page, pick.id);
    const count = (await edges(page)).filter((e) => touches(e, pick.id)).length;

    const startsAt = async (xy: number[]) => {
      const lit = (await edges(page)).filter((e) => touches(e, pick.id));
      expect(lit.length).toBe(count);
      for (const e of lit) expect(e.grad?.ends.slice(0, 2), `${e.s} — ${e.t}`).toEqual(xy);
    };

    await page.mouse.move(pick.x, pick.y);
    await page.mouse.down();
    await page.mouse.move(pick.x + 60, pick.y + 45, { steps: 8 });
    await page.mouse.up();
    const after = await where(page, pick.id);
    expect(after).not.toEqual(before);
    await startsAt(after);

    await page.click("#btn-reset");
    await expect.poll(() => where(page, pick.id)).toEqual(before);
    await startsAt(before);
    /* Redrawn, not added to: the lines Layout threw away took their gradients
       with them. */
    expect(await page.locator("#svg linearGradient").count()).toBe(count);
  });
});

/* A declared relation is drawn in the accent at half strength. Lit at that
   strength it would start dimmer than a prose link, and lit whole it would look
   exactly as it does unselected — so both are drawn at full strength. */
test("a declared relation lights as fully as a prose link", async ({ page }) => {
  expect(await openArtefact(page, NEIGHBOUR)).toEqual([]);
  const near = await reachable(page);
  const ids = new Set(near.map((n) => n.id));
  const pair = (await model(page)).find((e) => e.sem && ids.has(e.s) && ids.has(e.t))!;
  expect(pair).toBeTruthy();
  const [a, b] = [pair.s, pair.t].map((id) => near.find((n) => n.id === id)!);
  const declared = async () => (await edges(page))
    .filter((e) => e.sem && touches(e, a.id) && touches(e, b.id));

  await toggle(page, a);
  for (const e of await declared())
    expect({ opacity: e.opacity, units: e.grad?.units })
      .toEqual({ opacity: "1", units: "userSpaceOnUse" });

  await toggle(page, b);
  const { ring } = await colours(page);
  for (const e of await declared())
    expect({ stroke: e.stroke, opacity: e.opacity }).toEqual({ stroke: ring, opacity: "1" });
});
