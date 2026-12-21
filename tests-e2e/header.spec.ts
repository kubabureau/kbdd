/* The bar in a browser at the width of a phone: every control reachable, and
   the chips on one line that scrolls. */
import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import { PORT, hand, openAt, servedAtlas } from "./helpers.ts";

/* The atlas the tests read: a fixture in the repository rather than the
   machine's own connections base, which holds whatever happens to be
   connected on this machine and is not there at all on a fresh clone.
   Served, because the atlas is a screen and nothing else (ADR-0006). */
let fixture: Awaited<ReturnType<typeof servedAtlas>>;
test.beforeAll(async () => { fixture = await servedAtlas(PORT.phone + test.info().workerIndex); });
test.afterAll(() => fixture?.server.kill());

/* The bar at the width of a phone.
 *
 * The size is part of every assertion here and so it is declared rather than
 * inherited: at 1440 none of this is true — the bar has room, the chips wrap
 * into a line of their own accord and nothing scrolls. 390x844 is a phone held
 * upright, and the numbers below were read at exactly that.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const box = (page: Page, sel: string) => page.evaluate((s) => {
  const el = document.querySelector(s)!;
  const r = el.getBoundingClientRect();
  const css = getComputedStyle(el);
  return { right: r.right, scroll: el.scrollWidth, client: el.clientWidth,
           display: css.display, wrap: css.flexWrap, touch: css.touchAction };
}, sel);

test.describe("the bar at the width of a phone", () => {
  test.beforeEach(async ({ page }) => { await openAt(page, fixture.atlas); });

  test("every control of the bar is inside the screen", async ({ page }) => {
    /* The bar is fixed, so what runs past the right edge is not scrolled to —
       it is clipped. Fit (`map.fit`), Layout (`map.layout`) and the theme
       would sit there, drawn and unreachable, and nothing on the page would say
       so. */
    const width = await page.evaluate(() => window.innerWidth);
    for (const sel of ["#brand", "#q", "#chips", "#tools"]){
      const seen = await box(page, sel);
      expect([sel, seen.right <= width]).toEqual([sel, true]);
    }
    const bar = await box(page, "#bar");
    expect(bar.scroll).toBeLessThanOrEqual(bar.client);
  });

  /* The query and the theme are laid out by the bar itself — `flex:1` and
     `min-width` on #q are rules about a flex item. React puts each in a
     wrapper, and the wrapper must take no box of its own: with one, the field
     stands at its own width whatever room the bar has. */
  test("the query and the theme stand in the bar, not in boxes of their own", async ({ page }) => {
    const boxes = await page.evaluate(() => ["#search", "#theme"]
      .map((s) => [s, document.querySelector(s)!.getClientRects().length]));
    expect(boxes).toEqual([["#search", 0], ["#theme", 0]]);
  });

  test("the chips are here, on one line that does not fit", async ({ page }) => {
    const chips = await box(page, "#chips");
    /* Not `none`: the filter exists on a phone too. */
    expect(chips.display).toBe("flex");
    expect(chips.wrap).toBe("nowrap");
    /* The strip takes a horizontal drag and nothing else. Without this the
       browser is free to read a diagonal one as its own gesture. */
    expect(chips.touch).toBe("pan-x");
    expect(chips.scroll).toBeGreaterThan(chips.client);
  });

  test("a long name is cut instead of pushing the bar apart", async ({ page }) => {
    /* The condition is made rather than waited for: no base is called this
       today, and the rule exists for the one that will be. */
    await page.evaluate(() => {
      document.querySelector("#brand")!.firstChild!.textContent =
        "\u0411\u0430\u0437\u0430 \u0441 \u043e\u0447\u0435\u043d\u044c \u0434\u043b\u0438\u043d\u043d\u044b\u043c \u0438\u043c\u0435\u043d\u0435\u043c, "
        + "\u043a\u043e\u0442\u043e\u0440\u043e\u0435 \u043d\u0438\u043a\u0442\u043e \u043d\u0435 \u0441\u043e\u0431\u0438\u0440\u0430\u043b\u0441\u044f \u0441\u043e\u043a\u0440\u0430\u0449\u0430\u0442\u044c";
    });
    const width = await page.evaluate(() => window.innerWidth);
    for (const sel of ["#brand", "#q", "#chips", "#tools"]){
      const seen = await box(page, sel);
      expect([sel, seen.right <= width]).toEqual([sel, true]);
    }
  });

  test("a finger drags the chips sideways and leaves the map where it was", async ({ page }) => {
    const touch = await hand(page);
    const strip = await page.evaluate(() => {
      const r = document.querySelector("#chips")!.getBoundingClientRect();
      return { x: r.x + r.width - 20, y: r.y + r.height / 2 };
    });
    const camera = () => page.evaluate(() => ({ ...window.__kbdd.view }));
    const before = await camera();

    await touch.down(strip);
    for (let i = 1; i <= 8; i++) await touch.move({ x: strip.x - i * 18, y: strip.y });
    await touch.up();

    /* Polled: the scroll is the compositor's answer, not a handler's, and it
       lands after the last touch rather than with it. */
    await expect.poll(() => page.evaluate(() => document.querySelector("#chips")!.scrollLeft))
      .toBeGreaterThan(0);
    expect(await camera()).toEqual(before);
  });
});
