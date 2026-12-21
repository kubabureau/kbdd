/* The map's selection in a browser: Shift+click, the rubber band, select-all,
   clearing, and dragging what is selected. */
import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { narrowingQuery, openArtefact, payload } from "./helpers.ts";

const TOTAL = payload(".kbdd/kb.html").notes.length;

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(errors).toEqual([]);
});

const selection = (page: Page) => page.evaluate(() => [...window.__kbdd.SEL]);
const shownIds = (page: Page) => page.evaluate(() => [...window.__kbdd.SHOWN]);

/** Screen centre of a node's circle — the only part of a node that takes a hit. */
const nodeAt = (page: Page, index: number) =>
  page.evaluate((i) => {
    const c = document.querySelectorAll<SVGGElement>("#nodes .node circle")[i];
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, index);

/**
 * The two corners of a rectangle that encloses every node centre while starting
 * and ending on bare canvas.
 *
 * It is computed rather than hard-coded because the toolbar overlays the top of
 * the svg and the hint strip the bottom left: a press on either starts nothing
 * at all, and the test would report an empty selection as a defect in the band.
 */
const bandCorners = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    const bar = document.querySelector("#bar")!.getBoundingClientRect();
    const rects = [...document.querySelectorAll<SVGGElement>("#nodes .node circle")].map((c) => c.getBoundingClientRect());
    const from = {
      x: Math.max(svg.left + 2, Math.min(...rects.map((r) => r.left)) - 40),
      y: Math.max(bar.bottom + 3, Math.min(...rects.map((r) => r.top)) - 40),
    };
    const to = {
      x: Math.min(svg.right - 2, Math.max(...rects.map((r) => r.right)) + 40),
      y: Math.min(svg.bottom - 2, Math.max(...rects.map((r) => r.bottom)) + 40),
    };
    for (const p of [from, to]) {
      const el = document.elementFromPoint(p.x, p.y);
      if (!el || !el.closest("#svg") || el.closest(".node"))
        throw new Error(`nothing to press at ${p.x},${p.y}: ${el && el.id}`);
    }
    return { from, to };
  });

const band = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.keyboard.down("Shift");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
};

test("shift-click selects a node and shift-click again lets it go", async ({ page }) => {
  const p = await nodeAt(page, 0);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");

  expect(await selection(page)).toHaveLength(1);
  await expect(page.locator("#btn-sel")).toBeVisible();
  await expect(page.locator("#btn-sel")).toContainText("1");

  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");
  expect(await selection(page)).toHaveLength(0);
  await expect(page.locator("#btn-sel")).toBeHidden();
});

test("a band over the whole canvas takes everything that is shown", async ({ page }) => {
  const { from, to } = await bandCorners(page);
  await band(page, from, to);
  expect(await selection(page)).toHaveLength(TOTAL);
});

/*
 * The point of the band restriction. Dragging a rectangle across nodes the
 * filter has just dimmed would select what the person deliberately put out of
 * sight, and the extra ids would show up later with no explanation.
 */
test("a band never picks up what the filter has hidden", async ({ page }) => {
  await narrowingQuery(page, TOTAL);
  const visible = await shownIds(page);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible.length).toBeLessThan(TOTAL);

  const { from, to } = await bandCorners(page);
  await band(page, from, to);

  const picked = await selection(page);
  expect(picked.length).toBeGreaterThan(0);
  expect(picked.sort()).toEqual([...visible].sort());
});

/* Deliberate aim is not the same as sweeping a rectangle: if a finger lands on a
   dimmed node, that node is the one that was wanted. */
test("shift-click still selects a node the filter has dimmed", async ({ page }) => {
  await narrowingQuery(page, TOTAL);
  const target = await page.evaluate(() => {
    const { SHOWN } = window.__kbdd;
    const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")].find((n) => !SHOWN.has(n.dataset.id!))!;
    const r = g.querySelector("circle")!.getBoundingClientRect();
    return { id: g.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

  await page.mouse.move(target.x, target.y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");

  expect(await selection(page)).toEqual([target.id]);
});

test("a band that never moved is a click, and a click clears the selection", async ({ page }) => {
  const { from, to } = await bandCorners(page);
  await band(page, from, to);
  expect((await selection(page)).length).toBeGreaterThan(0);

/* The corners are measured again after the band, and that is the point of the
   test as much as the clearing is. Selecting nodes reveals the "N selected ·
   clear" button (`map.selected`), the toolbar grows a line taller, and a
   corner computed against the toolbar as it was can sit underneath it as it
   is. Pressing there presses the toolbar, and nothing clears — which is a fact
   about the chrome, not about the selection. */
  const bare = (await bandCorners(page)).from;
  await band(page, bare, { x: bare.x + 1, y: bare.y + 1 });
  expect(await selection(page)).toHaveLength(0);
});

test("a plain click on empty canvas clears the selection too", async ({ page }) => {
  const { from, to } = await bandCorners(page);
  await band(page, from, to);
  expect((await selection(page)).length).toBeGreaterThan(0);

/* The corners are measured again after the band, and that is the point of the
   test as much as the clearing is. Selecting nodes reveals the "N selected ·
   clear" button (`map.selected`), the toolbar grows a line taller, and a
   corner computed against the toolbar as it was can sit underneath it as it
   is. Pressing there presses the toolbar, and nothing clears — which is a fact
   about the chrome, not about the selection. */
  const bare = (await bandCorners(page)).from;
  await page.mouse.move(bare.x, bare.y);
  await page.mouse.down();
  await page.mouse.up();
  expect(await selection(page)).toHaveLength(0);
});

test("the counter button clears the selection, and so does Escape", async ({ page }) => {
  const { from, to } = await bandCorners(page);

  await band(page, from, to);
  await page.click("#btn-sel");
  expect(await selection(page)).toHaveLength(0);

  await band(page, from, to);
  await page.keyboard.press("Escape");
  expect(await selection(page)).toHaveLength(0);
});

test("dragging a selected node moves the whole selection by the same delta", async ({ page }) => {
  const { from, to } = await bandCorners(page);
  await band(page, from, to);

  const before = await page.evaluate(() =>
    Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [n.x, n.y]])));

  const p = await nodeAt(page, 0);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 90, p.y + 60, { steps: 10 });
  await page.mouse.up();

  const after = await page.evaluate(() =>
    Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [n.x, n.y]])));

  const deltas = Object.keys(before).map((id) =>
    [after[id][0] - before[id][0], after[id][1] - before[id][1]].map((d) => Math.round(d)).join(","));
  expect(new Set(deltas).size).toBe(1);
  expect(deltas[0]).not.toBe("0,0");
  expect(Object.values(after).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
});

test("the screen delta is converted to world coordinates by the zoom", async ({ page }) => {
  const k = await page.evaluate(() => window.__kbdd.view.k);
  const p = await nodeAt(page, 0);
  const id = await page.evaluate(() => document.querySelectorAll<SVGGElement>("#nodes .node")[0].dataset.id);
  const before = await page.evaluate((i) => window.__kbdd.NODES.find((n) => n.id === i)!.x, id);

  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 100, p.y, { steps: 10 });
  await page.mouse.up();

  const after = await page.evaluate((i) => window.__kbdd.NODES.find((n) => n.id === i)!.x, id);
  expect(after - before).toBeCloseTo(100 / k, 0);
});

test("dragging a node outside the selection moves only that node", async ({ page }) => {
  const first = await nodeAt(page, 0);
  await page.mouse.move(first.x, first.y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");
  expect(await selection(page)).toHaveLength(1);

  const before = await page.evaluate(() =>
    Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [n.x, n.y]])));

  const other = await nodeAt(page, 5);
  await page.mouse.move(other.x, other.y);
  await page.mouse.down();
  await page.mouse.move(other.x + 80, other.y + 50, { steps: 10 });
  await page.mouse.up();

  const after = await page.evaluate(() =>
    Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [n.x, n.y]])));
  const moved = Object.keys(before).filter((id) =>
    before[id][0] !== after[id][0] || before[id][1] !== after[id][1]);
  expect(moved).toHaveLength(1);
});

test("panning the canvas keeps the selection", async ({ page }) => {
  const { from, to } = await bandCorners(page);
  await band(page, from, to);
  const before = await selection(page);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y + 80, { steps: 10 });
  await page.mouse.up();

  expect((await selection(page)).sort()).toEqual(before.sort());
});

/* ---------- select-all ---------- */

/**
 * Presses a key and says whether the page kept the browser from acting on it.
 *
 * Asked because in Chromium it is the only trace. The page's own `selectstart`
 * guard already refuses the browser's select-all everywhere outside the reader,
 * so here a handler that forgot to refuse it looks exactly like one that did;
 * an engine that does not ask the guard would show the difference, and this
 * suite runs none. Recorded by a listener
 * added after the page's, so it reads the verdict rather than racing it; and
 * only for the letter, because `Meta+a` is two keydowns and the first is Meta.
 */
const taken = async (page: Page, key: string) => {
  await page.evaluate(() => {
    window.__taken = null;
    addEventListener("keydown", (e) => { if (e.code === "KeyA") window.__taken = e.defaultPrevented; });
  });
  await page.keyboard.press(key);
  return page.evaluate(() => window.__taken);
};

/** Shift-click: selects one node without opening anything. */
const shiftClick = async (page: Page, at: { x: number; y: number }) => {
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");
};

/** A dimmed node: its id and where to press it. */
const dimmed = (page: Page) =>
  page.evaluate(() => {
    const { SHOWN } = window.__kbdd;
    const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")].find((n) => !SHOWN.has(n.dataset.id!))!;
    const r = g.querySelector("circle")!.getBoundingClientRect();
    return { id: g.dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

/** A note to read that is not the one selected, short so a failing diff is too. */
const anotherNote = (page: Page, selected: string) =>
  page.evaluate((not) => window.__kbdd.DATA.notes
    .filter((n) => n.id !== not && n.body.trim())
    .sort((a, b) => a.body.length - b.body.length)[0].id, selected);

const fieldSelection = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(s)!;
    return { focused: document.activeElement === el,
             from: el.selectionStart, to: el.selectionEnd, length: el.value.length };
  }, sel);

/* Both keys on every machine: the handler does not ask which platform it is on,
   so the test does not either, and a machine running it proves both. */
for (const key of ["Meta+a", "Control+a"])
  test(`${key} on the map selects every node that is shown`, async ({ page }) => {
    expect(await taken(page, key)).toBe(true);
    const shown = await shownIds(page);
    expect(shown).toHaveLength(TOTAL);
    expect((await selection(page)).sort()).toEqual(shown.sort());
    await expect(page.locator("#btn-sel")).toHaveText(word("map.selected", { n: TOTAL }));

    await page.keyboard.press("Escape");
    expect(await selection(page)).toHaveLength(0);
    await expect(page.locator("#btn-sel")).toBeHidden();
  });

/* The selection leaves the machine in a snapshot (ADR-0018). A node the filter
   put out of sight and select-all put back in would carry a note out that the
   person never saw go. A node shift-clicked on purpose before is let go as well:
   «all» is what is on screen, not what is on screen plus what was there before —
   otherwise the counter would read a number the map does not show. */
test("with a filter on, select-all takes what is shown and nothing else", async ({ page }) => {
  await narrowingQuery(page, TOTAL);
  const hidden = await dimmed(page);
  await shiftClick(page, hidden);
  expect(await selection(page)).toEqual([hidden.id]);

  expect(await taken(page, "ControlOrMeta+a")).toBe(true);
  const shown = await shownIds(page);
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.length).toBeLessThan(TOTAL);
  expect((await selection(page)).sort()).toEqual(shown.sort());
  await expect(page.locator("#btn-sel")).toHaveText(word("map.selected", { n: shown.length }));
});

/* Search, then the map: the one flow select-all with a filter is for. The map
   refuses its presses their default — Shift+drag would select text — and moving
   focus out of the field is part of that default. Left there, the next Cmd+A
   is the field's, and selects the query instead of the nodes it found. */
test("a press on the map takes the keyboard away from the search field", async ({ page }) => {
  await narrowingQuery(page, TOTAL);
  expect((await fieldSelection(page, "#q")).focused).toBe(true);

  /* But not a press inside the field: that one is the field's own, and not even
     a blur the browser takes back at once — on a phone that is the keyboard
     dropping and returning under a finger that only moved the caret. */
  await page.evaluate(() => {
    window.__blurs = 0;
    document.querySelector("#q")!.addEventListener("blur", () => { window.__blurs++; });
  });
  const box = (await page.locator("#q").boundingBox())!;
  await page.mouse.click(box!.x + 8, box!.y + box!.height / 2);
  expect(await page.evaluate(() => window.__blurs)).toBe(0);
  expect((await fieldSelection(page, "#q")).focused).toBe(true);

  const bare = (await bandCorners(page)).from;
  await page.mouse.click(bare.x, bare.y);
  expect((await fieldSelection(page, "#q")).focused).toBe(false);

  await page.keyboard.press("ControlOrMeta+a");
  expect((await selection(page)).sort()).toEqual((await shownIds(page)).sort());
});

/* The browser's own select-all is about the whole document — refused here by
   the page's guard, and where it is not, taking the bar and the map's labels
   along with the note — so the page sets the range itself, over the note and
   nothing around it: not the tabs, not the buttons. */
test("with the reader open, select-all takes the note's text and leaves the nodes be",
  async ({ page }) => {
    await shiftClick(page, await nodeAt(page, 0));
    const before = await selection(page);
    expect(before).toHaveLength(1);
    await page.evaluate((id) => window.__kbdd.open(id, false), await anotherNote(page, before[0]));

    expect(await taken(page, "ControlOrMeta+a")).toBe(true);
    const got = await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>("#body")!;
      const s = getSelection()!;
      const whole = document.createRange();
      whole.selectNodeContents(body);
      const r = s.rangeCount === 1 ? s.getRangeAt(0) : null;
      /* Whitespace aside: the selection and innerText walk the same layout but
         break lines around blocks a little differently. */
      const flat = (t: string) => t.replace(/\s+/g, " ").trim();
      return {
        text: flat(String(s)),
        note: flat(body.innerText),
        exact: !!r && r.compareBoundaryPoints(Range.START_TO_START, whole) === 0
                   && r.compareBoundaryPoints(Range.END_TO_END, whole) === 0,
      };
    });
    expect(got.note.length).toBeGreaterThan(0);
    expect(got.text).toBe(got.note);
    expect(got.exact).toBe(true);
    expect(await selection(page)).toEqual(before);
  });

/* Editing, the reader shows the source and not the note, and a range over the
   hidden note would be a selection nobody can see. “Edit” takes the focus
   when pressed, so this is the state the keys arrive in, not a corner of it. */
test("in edit mode, select-all takes the note's source", async ({ page }) => {
  await shiftClick(page, await nodeAt(page, 0));
  const before = await selection(page);
  await page.evaluate((id) => window.__kbdd.open(id, false), await anotherNote(page, before[0]));
  await page.click("#btn-edit");
  await expect(page.locator("#edit")).toBeVisible();

  expect(await taken(page, "ControlOrMeta+a")).toBe(true);
  const field = await fieldSelection(page, "#edit");
  expect(field.length).toBeGreaterThan(0);
  expect(field).toEqual({ focused: true, from: 0, to: field.length, length: field.length });
  expect(await selection(page)).toEqual(before);
});

/* In a field the keys are the field's. The guard that keeps selection inside
   the reader must not refuse the field's own select-all as well: the search
   field is not in the reader. */
test("in the search field, select-all is the field's own", async ({ page }) => {
  await shiftClick(page, await nodeAt(page, 0));
  const before = await selection(page);
  await page.fill("#q", "схема");

  expect(await taken(page, "ControlOrMeta+a")).toBe(false);
  const field = await fieldSelection(page, "#q");
  expect(field).toEqual({ focused: true, from: 0, to: field.length, length: field.length });
  expect(await selection(page)).toEqual(before);
});

/* The letter, not the key, wherever a layout has the letter; the key where it
   has none. On a Russian layout the key under A can report «ф», and a check on
   the letter alone would leave select-all to the browser there; on AZERTY the A
   is where QWERTY has Q, and a check on the key alone would take Ctrl+Q for it.
   Dispatched rather than pressed: what is under test is how the page reads the
   event, and a layout cannot be switched from here. */
test("select-all answers to the letter A, wherever the layout puts it", async ({ page }) => {
  const press = (init: Record<string, string | boolean>) => page.evaluate((i) =>
    !document.body.dispatchEvent(new KeyboardEvent("keydown",
      { bubbles: true, cancelable: true, ...i })), init);

  expect(await press({ key: "ф", code: "KeyA", metaKey: true })).toBe(true);
  expect(await selection(page)).toHaveLength(TOTAL);
  await page.keyboard.press("Escape");

  expect(await press({ key: "a", code: "KeyQ", ctrlKey: true })).toBe(true);
  expect(await selection(page)).toHaveLength(TOTAL);
  await page.keyboard.press("Escape");

  expect(await press({ key: "q", code: "KeyA", ctrlKey: true })).toBe(false);
  expect(await selection(page)).toHaveLength(0);
});
