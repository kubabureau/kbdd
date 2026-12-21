/* The map under a finger.
 *
 * All of this needs a real browser and a real touch: what the page gets from a
 * finger is decided by the browser before any handler runs — `touch-action`
 * says whether the gesture belongs to the page or to the map, and a touch that
 * the browser claims arrives as `pointercancel` rather than as movement. None of
 * that exists outside a browser, and none of it is visible to a mouse.
 *
 * The touches are dispatched through the browser's own input pipeline rather
 * than synthesised as DOM events. A synthetic `pointermove` bypasses exactly the
 * decision under test.
 */

import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { PORT, hand, openAt, servedAtlas } from "./helpers.ts";

/* The atlas the tests read: a fixture in the repository rather than the
   machine's own connections base, which holds whatever happens to be
   connected on this machine and is not there at all on a fresh clone.
   Served, because the atlas is a screen and nothing else (ADR-0006). */
let fixture: Awaited<ReturnType<typeof servedAtlas>>;
test.beforeAll(async () => { fixture = await servedAtlas(PORT.touch + test.info().workerIndex); });
test.afterAll(() => fixture?.server.kill());

test.use({ hasTouch: true });

const camera = (page: Page) => page.evaluate(() => ({ ...window.__kbdd.view }));

/* Screen and world, converted by the same arithmetic the page uses. What a
   scaling gesture promises is said in world terms — this piece of the map stays
   under this finger — and that cannot be read off the camera alone. */
interface Spot { x: number; y: number }
interface Camera { x: number; y: number; k: number }

const worldAt = (page: Page, p: Spot, v: Camera) => page.evaluate(({ p, v }) => {
  const r = document.querySelector("#svg")!.getBoundingClientRect();
  return { x: (p.x - r.left - v.x) / v.k, y: (p.y - r.top - v.y) / v.k };
}, { p, v });

const screenAt = (page: Page, p: Spot, v: Camera) => page.evaluate(({ p, v }) => {
  const r = document.querySelector("#svg")!.getBoundingClientRect();
  return { x: p.x * v.k + v.x + r.left, y: p.y * v.k + v.y + r.top };
}, { p, v });

/* A place on the map the browser will treat as empty space, asked of the page
   rather than written here: the arrangement is edited by hand and a literal
   point would land on a node the first time somebody moved one.
 *
 * Clearance, not just absence. Chrome adjusts a touch towards a nearby target,
 * so a point with no node exactly under it is not the same as a point that lands
 * on the background: with a node a couple of dozen pixels away the press arrives
 * at the node's `circle` and the map is dragged instead of panned. That is a
 * real property of a finger, not of this test — it just has to be honoured to
 * ask the question the test means to ask. */
const CLEAR = 44;   // px of empty ground a press needs to stay on the background

const empty = (page: Page, away: Spot | null = null, gap = 0) => page.evaluate(({ away, gap, clear }) => {
  /* Measured against the nodes' own boxes rather than sampled: a node whose
     centre is fifteen pixels away sits inside any ring of probe points and is
     missed by every one of them. */
  const boxes = [...document.querySelectorAll<SVGGElement>("#nodes .node")].map((g) => g.getBoundingClientRect());
  const far = (x: number, y: number) => boxes.every((r) =>
    Math.hypot(Math.max(r.left - x, 0, x - r.right),
               Math.max(r.top - y, 0, y - r.bottom)) >= clear);
  for (let y = 200; y < window.innerHeight - 100; y += 40)
    for (let x = 60; x < window.innerWidth - 260; x += 40){
      if (away && Math.hypot(x - away.x, y - away.y) < gap) continue;
      if (far(x, y)) return { x, y };
    }
  throw new Error("the map has no empty place to press");
}, { away, gap, clear: CLEAR });

/* The middle of a node — and, when asked, of a collapsed base, which is what the
   base menu is offered on.
 *
 * A collapsed base is a node of type `base`, and that is the only thing that
 * makes it one. `note.base` is which base a note came from, and on the atlas
 * every node has one — so asking by that field asks «any node at all» and gets a
 * base by the luck of the drawing order.
 *
 * Clearance, for the same reason `empty()` below needs it: Chrome adjusts a
 * touch towards a nearby target, so the middle of a node with another one drawn
 * close by is not where the finger lands. A tap meant for a note arrives on the
 * big circle of a collapsed base beside it and goes into that base instead of
 * opening the reader — which looks exactly like a tap that did nothing. */
const nodeAt = (page: Page, onlyBase: boolean) => page.evaluate(({ needsBase, clear }) => {
  const by = new Map(window.__kbdd.NODES.map((n) => [n.id, n.note]));
  const all = [...document.querySelectorAll<SVGGElement>("#nodes .node")];
  const boxes = new Map(all.map((g) => [g, g.getBoundingClientRect()]));
  for (const g of all){
    const note = by.get(g.dataset.id!)!;
    if (needsBase && note.type !== "base") continue;
    /* The circle, not the group's box. A node is a circle with its label beside
       it, so the middle of the box sits in the whitespace next to the text —
       inside `.node` and not on anything a finger is adjusted towards. A big
       collapsed base survives that; a small note does not, and the tap arrives
       on the background as a pan that moves nowhere. */
    const c = g.querySelector("circle") ?? g;
    const r = c.getBoundingClientRect();
    /* Coordinates only. A touch point carries what the protocol means by
       one, and `id` there is which finger — a note's identity riding along
       under that name would be read as a finger number and refused. */
    const p = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    if (document.elementFromPoint(p.x, p.y)?.closest(".node") !== g) continue;
    /* Only a note needs room. The clearance is there because Chrome adjusts a
       touch towards a nearby target, and a collapsed base *is* the larger
       target — asking one to stand clear of the boundary notes drawn around it
       is asking for a thing the atlas never draws. */
    if (needsBase) return p;
    const crowded = all.some((o) => {
      if (o === g) return false;
      const b = boxes.get(o)!;
      return Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right),
                        Math.max(b.top - p.y, 0, p.y - b.bottom)) < clear;
    });
    if (!crowded) return p;
  }
  throw new Error("no node is reachable with room around it");
}, { needsBase: onlyBase, clear: 44 });

test.describe("the map under a finger", () => {
  test.beforeEach(async ({ page }) => { await openAt(page, fixture.atlas); });

  test("one finger carries the map with it", async ({ page }) => {
    const touch = await hand(page);
    const from = await empty(page);
    const was = await camera(page);

    await touch.down(from);
    /* In steps, the way a hand moves. One jump from press to release is a
       gesture no finger makes, and it hides a handler that only ever reads the
       first move. */
    for (const step of [30, 60, 90, 120])
      await touch.move({ x: from.x + step, y: from.y + step / 2 });
    await touch.up();

    const now = await camera(page);
    expect(now.x - was.x).toBeCloseTo(120, 0);
    expect(now.y - was.y).toBeCloseTo(60, 0);
    expect(now.k).toBeCloseTo(was.k, 5);   // carrying is not scaling
  });

  test("two fingers scale the map and carry it under the hand", async ({ page }) => {
    const touch = await hand(page);
    const mid = await empty(page);
    const was = await camera(page);
    /* The world under the middle of the two fingers. Two fingers do both things
       at once — spreading scales, sliding carries — so the promise is that this
       piece of the world stays between them: it starts under the middle and ends
       under wherever the middle went. */
    const held = await worldAt(page, mid, was);

    await touch.down({ x: mid.x - 50, y: mid.y }, { x: mid.x + 50, y: mid.y });
    // Apart and along at once: no hand spreads two fingers about a fixed point.
    const walk = [[70, 15], [90, 30], [110, 45], [130, 60]];
    for (const [gap, slid] of walk)
      await touch.move({ x: mid.x - gap + slid, y: mid.y + slid },
                       { x: mid.x + gap + slid, y: mid.y + slid });
    await touch.up();
    const [gap, slid] = walk[walk.length - 1];

    const now = await camera(page);
    expect(now.k).toBeCloseTo(was.k * (gap / 50), 5);
    const under = await screenAt(page, held, now);
    expect(under.x).toBeCloseTo(mid.x + slid, 0);
    expect(under.y).toBeCloseTo(mid.y + slid, 0);
  });

  /* What the module promises about the one-handed zoom, written here on purpose:
     the numbers are the gesture, and a change to them is a change a person
     feels. */
  const AGAIN = 300, REACH = 30, RATE = 0.008;

  test("tapped again and slid down, one finger brings the map closer", async ({ page }) => {
    const touch = await hand(page);
    const spot = await empty(page);
    const was = await camera(page);
    const held = await worldAt(page, spot, was);

    await touch.down(spot);
    await touch.up();                     // a tap,
    await touch.down(spot);               // and the press that continues it
    for (const step of [25, 50, 75, 100])
      await touch.move({ x: spot.x, y: spot.y + step });
    await touch.up();

    const now = await camera(page);
    expect(now.k).toBeCloseTo(Math.min(4, was.k * Math.exp(100 * RATE)), 4);
    /* Anchored at the press and nowhere else: the map grows around the finger
       rather than sliding out from under it. */
    const under = await screenAt(page, held, now);
    expect(under.x).toBeCloseTo(spot.x, 0);
    expect(under.y).toBeCloseTo(spot.y, 0);
  });

  test("a press long after the tap carries the map instead of scaling it", async ({ page }) => {
    const touch = await hand(page);
    const spot = await empty(page);

    await touch.down(spot);
    await touch.up();
    await page.waitForTimeout(AGAIN + 200);
    const was = await camera(page);

    await touch.down(spot);
    for (const step of [30, 60, 90])
      await touch.move({ x: spot.x, y: spot.y + step });
    await touch.up();

    const now = await camera(page);
    expect(now.k).toBeCloseTo(was.k, 5);
    expect(now.y - was.y).toBeCloseTo(90, 0);
  });

  test("a press away from the tap carries the map instead of scaling it", async ({ page }) => {
    const touch = await hand(page);
    const spot = await empty(page);
    const was = await camera(page);

    await touch.down(spot);
    await touch.up();
    /* The same moment, well past the reach of the tap. Two presses that far
       apart are two gestures, and the second is a pan — otherwise every quick
       pan that follows a tap scales the map instead. */
    const far = await empty(page, spot, REACH * 3);
    await touch.down(far);
    for (const step of [30, 60, 90])
      await touch.move({ x: far.x, y: far.y + step });
    await touch.up();

    const now = await camera(page);
    expect(now.k).toBeCloseTo(was.k, 5);
    expect(now.y - was.y).toBeCloseTo(90, 0);
  });

  test("the zoom ends with the finger that made it", async ({ page }) => {
    const touch = await hand(page);
    const spot = await empty(page);

    await touch.down(spot);
    await touch.up();
    await touch.down(spot);
    for (const step of [30, 60])
      await touch.move({ x: spot.x, y: spot.y + step });
    await touch.up();

    /* A new finger, and the map has grown since — so where it is empty is asked
       again rather than assumed. */
    const then = await empty(page);
    const was = await camera(page);
    await touch.down(then);
    for (const step of [30, 60, 90])
      await touch.move({ x: then.x + step, y: then.y });
    await touch.up();

    const now = await camera(page);
    expect(now.k).toBeCloseTo(was.k, 5);   // the press that follows a zoom carries
    expect(now.x - was.x).toBeCloseTo(90, 0);
  });

  test("a gesture between the two presses spends the tap", async ({ page }) => {
    const touch = await hand(page);
    const spot = await empty(page);
    /* Elsewhere on purpose: a flick at the tap would be the zoom itself, and the
       test would pass without ever asking the question. */
    const away = await empty(page, spot, REACH * 3);
    const began = Date.now();

    await touch.down(spot);
    await touch.up();                                  // the tap
    /* A flick and back, all of it inside the window: the press that follows is
       the third of three, not the second of two, and a tap that survives a
       gesture turns every quick pan after a tap into a zoom. Back, so that what
       was empty a moment ago is still empty for the press below. */
    await touch.down(away);
    await touch.move({ x: away.x + 40, y: away.y });
    await touch.move(away);
    await touch.up();

    await touch.down(spot);
    /* Measured at the press and not at the end of the test: what has to fall
       inside the window is this press, and said out loud because past the window
       the test proves nothing and passes anyway. */
    const inside = Date.now() - began;
    const was = await camera(page);
    for (const step of [30, 60, 90])
      await touch.move({ x: spot.x, y: spot.y + step });
    await touch.up();

    expect(inside).toBeLessThan(AGAIN);
    const now = await camera(page);
    expect(now.k).toBeCloseTo(was.k, 5);
    expect(now.y - was.y).toBeCloseTo(90, 0);
  });

  test("a second finger takes the gesture away from the first", async ({ page }) => {
    /* Two fingers arriving mid-zoom is a pinch, and when one of them leaves the
       glass the other is not the zoom it used to be: the map would go on
       scaling under a finger that is now only resting there. */
    const touch = await hand(page);
    const spot = await empty(page);

    await touch.down(spot);
    await touch.up();
    await touch.down(spot);
    await touch.move({ x: spot.x, y: spot.y + 20 });          // the zoom is under way

    /* The first finger is named again where it already is: a hand that grows a
       second finger does not move the first one, and naming it anywhere else
       would zoom before the pinch even starts. */
    const one = { x: spot.x, y: spot.y + 20, id: 1 };
    const second = { x: spot.x + 100, y: spot.y, id: 2 };
    await touch.down(one, second);
    await touch.move(one, { ...second, x: second.x + 20 });
    await touch.up(second);                                // the second finger leaves
    const was = await camera(page);

    for (const step of [30, 60, 90])
      await touch.move({ x: spot.x, y: spot.y + step, id: 1 });
    await touch.up();

    expect((await camera(page)).k).toBeCloseTo(was.k, 5);
  });

  test("the map refuses the touch's own default, and the reader does not", async ({ page }) => {
    /* The third thing iOS decides from one finger, after the gesture and the
       words: whether to offer Copy and Look Up. It is reachable only here, at
       the touch's default — and only over the map, because a note is scrolled
       and read with the same finger. */
    const refused = (sel: string) => page.evaluate((s) =>
      !document.querySelector(s)!.dispatchEvent(
        new Event("touchstart", { bubbles: true, cancelable: true })), sel);

    expect(await refused("#svg")).toBe(true);
    expect(await refused("#body")).toBe(false);
  });

  test("a tap opens the note it landed on, tremor and all", async ({ page }) => {
    const touch = await hand(page);
    const node = await nodeAt(page, false);

    await touch.down(node);
    // No finger holds still. A tap that the tremor turns into a drag opens nothing.
    await touch.move({ x: node.x + 1, y: node.y - 1 });
    await touch.move({ x: node.x + 2, y: node.y });
    await touch.up();

    await expect(page.locator("#reader")).toHaveClass(/open/);
  });

  test("a gesture the system takes away leaves nothing behind", async ({ page }) => {
    /* A call arrives, the shade comes down, the finger slides off the glass: the
       browser takes the gesture and says so once, with a cancel. A press left
       standing is not merely stale — the next finger down makes two, and one
       finger starts zooming with a hand that is no longer there. */
    const touch = await hand(page);
    const from = await empty(page);

    await touch.down(from);
    await touch.move({ x: from.x + 40, y: from.y });
    await touch.cancel();

    const was = await camera(page);
    await touch.down(from);
    for (const step of [30, 60, 90])
      await touch.move({ x: from.x + step, y: from.y });
    await touch.up();

    const now = await camera(page);
    expect(now.x - was.x).toBeCloseTo(90, 0);
    expect(now.k).toBeCloseTo(was.k, 5);
  });

  test("held on a base, a finger asks what can be done to it", async ({ page }) => {
    const touch = await hand(page);
    const node = await nodeAt(page, true);

    await touch.down(node);
    /* Held, not moved. The menu is the right button's, and a finger has none —
       so the press has to say which of the two it is by standing still. */
    await expect(page.locator("#menu .mitem").first()).toBeVisible({ timeout: 3000 });
    await touch.up();

    await expect(page.locator("#menu .mitem").first()).toContainText(word("menu.open_base", { base: "" }).trim().slice(0, 6));
    // The press was spent on the menu: it must not also have opened the note.
    await expect(page.locator("#reader")).not.toHaveClass(/open/);
  });

  /* A press is armed for half a second before it becomes the base's menu. The
     map taken down in that half second leaves nothing armed: or the timer would
     fire afterwards and open a menu over whatever stands there next.
     Dispatched rather than touched, so that the press and the take-down fall in
     one task — under load, a real touch and a separate call can be half a
     second apart and the menu opens before the map comes down. */
  const pressHeld = (page: Page, thenRemount: boolean) => page.evaluate((again) => {
    const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")]
      .find((n) => window.__kbdd.NODES.find((m) => m.id === n.dataset.id)?.note.type === "base")!;
    const c = (g.querySelector("circle") ?? g).getBoundingClientRect();
    const at = { clientX: c.x + c.width / 2, clientY: c.y + c.height / 2 };
    (g.querySelector("circle") ?? g).dispatchEvent(new PointerEvent("pointerdown",
      { ...at, pointerType: "touch", pointerId: 7, button: 0, isPrimary: true, bubbles: true }));
    if (again) window.__kbdd.remount();
  }, thenRemount);

  test("held on a base, the press arms the menu even when dispatched", async ({ page }) => {
    await pressHeld(page, false);
    await expect(page.locator("#menu .mitem").first()).toBeVisible({ timeout: 3000 });
  });

  test("a map taken down while a finger is held opens no menu afterwards", async ({ page }) => {
    await pressHeld(page, true);
    await page.waitForTimeout(900);
    await expect(page.locator("#menu")).toBeHidden();
  });
});
