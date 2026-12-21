/* The page's keys in a browser: the order Esc puts things away in, and the map
   walked from the keyboard. */
import { test, expect } from "./words.ts";
import { narrowingQuery, openArtefact } from "./helpers.ts";

/* One Esc drops one thing, in order: the map's selection, then the reader.
   Split between the page and the map, the order is the rule. */
test("Esc clears the selection before it closes the reader", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const [a, b] = await page.evaluate(() => window.__kbdd.NODES.slice(0, 2).map((n) => n.id));
  await page.evaluate((id) => window.__kbdd.open(id), a);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.evaluate((ids) => { for (const id of ids) window.__kbdd.SEL.add(id); window.__kbdd.applyFilter(); }, [a, b]);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.__kbdd.SEL.size)).toBe(0);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

/* An open menu takes the first Esc. Asked as «not hidden», a page with no menu
   at all would answer yes, and Esc would go to hiding a menu that is not there —
   for ever, never reaching the plane or the reader. Every page with a map has a
   menu, so nothing else shows it. */
test("with no menu on the page, Esc still reaches the reader", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const id = await page.evaluate(() => window.__kbdd.NODES[0].id);
  await page.evaluate((id) => window.__kbdd.open(id), id);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.evaluate(() => { document.getElementById("menu")?.remove(); (document.activeElement as HTMLElement | null)?.blur(); });
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

/* The map from the keyboard: the least that makes the page usable
   without a pointer. The nodes are one stop in the Tab order — a base of
   hundreds of notes would otherwise be hundreds of presses to get past — and
   the arrows walk them in the map's own order, the nodes the filter shows and
   no others. Enter opens the note, Space selects it. Moving a node stays a
   gesture of the hand. */
test.describe("the map from the keyboard", () => {
  const focused = (page: import("@playwright/test").Page) =>
    page.evaluate(() => (document.activeElement as SVGGElement | null)?.dataset?.id ?? null);

  test("the nodes are one stop in the Tab order", async ({ page }) => {
    await openArtefact(page, ".kbdd/kb.html");
    expect(await page.locator('#nodes .node[tabindex="0"]').count()).toBe(1);
    let reached: string | null = null;
    for (let k = 0; k < 80 && !reached; k++){ await page.keyboard.press("Tab"); reached = await focused(page); }
    const first = await page.evaluate(() => window.__kbdd.NODES[0].id);
    expect(reached).toBe(first);
    await page.keyboard.press("Tab");
    expect(await focused(page)).toBeNull();
  });

  test("the arrows walk the shown nodes, and the stop goes with them", async ({ page }) => {
    await openArtefact(page, ".kbdd/kb.html");
    const total = await page.evaluate(() => window.__kbdd.NODES.length);
    await narrowingQuery(page, total);
    const shown = await page.evaluate(() =>
      window.__kbdd.NODES.map((n) => n.id).filter((id) => window.__kbdd.SHOWN.has(id)));
    await page.locator('#nodes .node[tabindex="0"]').focus();
    expect(await focused(page)).toBe(shown[0]);
    await page.keyboard.press("ArrowUp");
    expect(await focused(page)).toBe(shown[shown.length - 1]);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    expect(await focused(page)).toBe(shown[1 % shown.length]);
    await expect(page.locator('#nodes .node[tabindex="0"]')).toHaveAttribute("data-id", shown[1 % shown.length]);
    await page.keyboard.press("End");
    expect(await focused(page)).toBe(shown[shown.length - 1]);
    await page.keyboard.press("Home");
    expect(await focused(page)).toBe(shown[0]);
  });

  test("a node reached off the screen is brought into view", async ({ page }) => {
    await openArtefact(page, ".kbdd/kb.html");
    /* Drawn again with the view kept: the nodes now stand far off the screen. */
    await page.evaluate(() => { window.__kbdd.view.x = -100000; window.__kbdd.remount(); });
    expect(await page.evaluate(() => {
      const c = document.querySelector("#nodes .node circle")!.getBoundingClientRect();
      return c.right < 0;
    })).toBe(true);
    await page.locator('#nodes .node[tabindex="0"]').focus();
    await page.keyboard.press("ArrowDown");
    const inside = await page.evaluate(() => {
      const r = document.querySelector("#svg")!.getBoundingClientRect();
      const c = (document.activeElement as SVGGElement).querySelector("circle")!.getBoundingClientRect();
      return c.left >= r.left && c.right <= r.right && c.top >= r.top && c.bottom <= r.bottom;
    });
    expect(inside).toBe(true);
  });

  test("Enter opens the note, Space selects it and lets it go", async ({ page }) => {
    await openArtefact(page, ".kbdd/kb.html");
    const node = page.locator('#nodes .node[tabindex="0"]');
    const id = (await node.getAttribute("data-id"))!;
    await node.focus();
    await page.keyboard.press(" ");
    expect(await page.evaluate((id) => window.__kbdd.SEL.has(id), id)).toBe(true);
    await expect(node).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press(" ");
    expect(await page.evaluate(() => window.__kbdd.SEL.size)).toBe(0);
    await page.keyboard.press("Enter");
    await expect(page.locator("#reader")).toHaveClass(/open/);
    expect(await page.evaluate(() => window.__kbdd.READING)).toBe(id);
  });
});
