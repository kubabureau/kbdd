/* The atlas: one base with the bases it declares drawn around it. Everything
 * here needs a real browser — the boundary between bases is drawn from where the
 * nodes actually landed, and going into a base is a link the page has to follow.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, lang, word } from "./words.ts";
import { sayer } from "../core/words/index.ts";
import type { Page } from "@playwright/test";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync }
  from "node:fs";
import path from "node:path";
import { ATLAS_MAP_LAYOUT, MAP_LAYOUT } from "../shell/paths.ts";
import { PORT, makeBase, openArtefact, openAt, scratch, serve, servedAtlas } from "./helpers.ts";

/* The atlas of a fixture in the repository rather than of the machine's own
   connections base, which holds whatever happens to be connected on this
   machine and is not there at all on a fresh clone. Served, because the atlas
   is a screen and nothing else (ADR-0006). */
test.describe("the fixture's atlas", () => {
  let fixture: Awaited<ReturnType<typeof servedAtlas>>;
  test.beforeAll(async () => {
    fixture = await servedAtlas(PORT.fixtureAtlas + test.info().workerIndex);
  });
  test.afterAll(() => fixture?.server.kill());
  test.beforeEach(async ({ page }) => { expect(await openAt(page, fixture.atlas)).toEqual([]); });

  test("each base is drawn as an area with its name on it", async ({ page }) => {
    /* A map that blends two bases is worse than two separate maps, so the
       boundary is drawn rather than left to be inferred.

       The names are asked of the payload rather than written here. They are the
       registry's, and the registry is edited from the connection screen — a
       literal would be a second place to keep in step. */
    const drawn = await page.locator("#hulls .hull-name").allTextContents();
    const expected = [...new Set(await page.evaluate(() => window.__kbdd.DATA.notes
      .map((n) => n.base).filter(Boolean)))];
    expect(expected.length).toBeGreaterThan(1);
    expect(drawn.sort()).toEqual(expected.sort());
    await expect(page.locator("#hulls .hull")).toHaveCount(expected.length);
  });

  /* A base's area is drawn to the very padding the fit takes around the
     nodes, so fitted to the window's edge its border lies on that edge and is
     cut. Fit leaves each area whole: clear of the edges, of the bar above, and
     of the reader when a note is open beside the map. */
  test("Fit leaves every base's area whole, clear of the window's edges and of the reader", async ({ page }) => {
    const seen = () => page.evaluate(() => ({
      hulls: [...document.querySelectorAll("#hulls .hull")].map((h) => {
        const r = h.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
      bar: document.querySelector("#bar")!.getBoundingClientRect().bottom,
      edge: document.querySelector("#reader")!.getBoundingClientRect().left,
      width: innerWidth, height: innerHeight,
    }));
    await page.locator("#btn-fit").click();
    const whole = await seen();
    expect(whole.hulls.length).toBeGreaterThan(1);
    for (const hull of whole.hulls){
      expect(hull.left).toBeGreaterThanOrEqual(12);
      expect(hull.right).toBeLessThanOrEqual(whole.width - 12);
      expect(hull.top).toBeGreaterThanOrEqual(whole.bar + 12);
      expect(hull.bottom).toBeLessThanOrEqual(whole.height - 12);
    }
    /* In a low window the height is what binds, and the same room is kept
       above and below. */
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.locator("#btn-fit").click();
    const low = await seen();
    expect(Math.max(...low.hulls.map((h) => h.right)) - Math.min(...low.hulls.map((h) => h.left))).toBeLessThan(low.width - 200);
    for (const hull of low.hulls){
      expect(hull.top).toBeGreaterThanOrEqual(low.bar + 12);
      expect(hull.bottom).toBeLessThanOrEqual(low.height - 12);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.evaluate(() => window.__kbdd.open(window.__kbdd.NODES[0].id, false));
    await expect(page.locator("#reader")).toHaveClass(/open/);
    await page.locator("#reader").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await page.locator("#btn-fit").click();
    const beside = await seen();
    expect(beside.edge).toBeLessThan(beside.width - 100);
    for (const hull of beside.hulls){
      expect(hull.left).toBeGreaterThanOrEqual(12);
      expect(hull.right).toBeLessThanOrEqual(beside.edge - 12);
    }
  });

  /* No test here that the areas may not overlap. That is true of the
     arrangement the composer derives and false of the one a person makes: the
     atlas is arranged by hand, and such a test would forbid it. The property is
     checked where it is a property — over the derived arrangement, in
     compose.test.ts. */

  /* The way in is the served block's to show, below: a collapsed base opens
     its own screen. */
  test("a collapsed base says how much it is hiding", async ({ page }) => {
    const shown = await page.evaluate(() => {
      const { DATA } = window.__kbdd;
      const base = DATA.notes.find((n) => n.type === "base")!;
      return { collapsed: base.collapsed, id: base.id };
    });
    expect(shown.collapsed!.hidden).toBeGreaterThan(0);
    await page.evaluate((s) => window.__kbdd.open(s, false), shown.id);
    await expect(page.locator("#body")).toContainText(word("atlas.base_notes", { n: shown.collapsed!.notes }));
  });

  test("links across the boundary are edges here, and only here", async ({ page }) => {
    const crossing = await page.evaluate(() => {
      const { EDGES, NODES } = window.__kbdd;
      const by = new Map(NODES.map((n) => [n.id, n.note]));
      const baseOf = (id: string) => by.get(id)!.base ?? by.get(id)!.id;
      return EDGES.filter((e) => baseOf(e.s) !== baseOf(e.t)
        && by.get(e.s)!.type !== "base" && by.get(e.t)!.type !== "base").length;
    });
    expect(crossing).toBeGreaterThan(0);
  });

  /* An area moves with its nodes and is not made again on every frame of a
     drag: the element that stood before the drag is the one that stands
     after it, moved. */
  test("dragging a node moves its base's area without making it again", async ({ page }) => {
    const target = await page.evaluate(() => {
      const nd = window.__kbdd.NODES.find((n) => n.note.base && !n.note.collapsed)!;
      const c = document.querySelector(`#nodes .node[data-id="${CSS.escape(nd.id)}"] circle`)!;
      const r = c.getBoundingClientRect();
      for (const rect of document.querySelectorAll("#hulls .hull")) (rect as unknown as { kept: boolean }).kept = true;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const before = await page.locator("#hulls .hull").evaluateAll((all) => all.map((r) => r.getAttribute("x") + " " + r.getAttribute("width")));
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(target.x + i * 40, target.y + i * 30);
    await page.mouse.up();
    const after = await page.locator("#hulls .hull").evaluateAll((all) =>
      all.map((r) => ({ kept: !!(r as unknown as { kept?: boolean }).kept, at: r.getAttribute("x") + " " + r.getAttribute("width") })));
    expect(after.every((r) => r.kept)).toBe(true);
    expect(after.map((r) => r.at)).not.toEqual(before);
  });

  /* The collapsed bases have a chip of their own, not a type's: it
     takes them off the map and nothing else. */
  test("the bases' chip hides the collapsed bases and only them", async ({ page }) => {
    const chip = page.locator("#chips .chip", { hasText: word("atlas.bases") });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    const before = await page.evaluate(() => window.__kbdd.SHOWN.size);
    const folded = await page.evaluate(() => window.__kbdd.DATA.notes.filter((n) => n.collapsed).map((n) => n.id));
    expect(folded.length).toBeGreaterThan(0);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    const after = await page.evaluate(() => [...window.__kbdd.SHOWN]);
    expect(after.length).toBe(before - folded.length);
    expect(after.filter((id) => folded.includes(id))).toEqual([]);
  });

  /* The build sends a collapsed base's counts and the page words them, so an
     English base's atlas read in Russian is Russian throughout — the body, the
     chip and the tooltip — and English again on the way back. */
  test("an English base's atlas switched to Russian shows Russian counts", async ({ page }) => {
    expect(await page.evaluate(() => window.__kbdd.DATA.language)).toBe("en");
    const ru = sayer("ru"), en = sayer("en");
    if (lang() === "en") await page.locator("#btn-lang").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    const base = await page.evaluate(() => {
      const n = window.__kbdd.DATA.notes.find((n) => n.type === "base")!;
      return { id: n.id, title: n.title, n: n.collapsed!.notes };
    });
    const tooltip = page.locator(`#nodes .node.hole[data-id="${base.id}"] > title`);
    await expect(page.locator(".chip", { hasText: ru("atlas.bases") })).toHaveCount(1);
    expect(await tooltip.textContent()).toBe(ru("map.base_title", { title: base.title, n: base.n }));
    await page.evaluate((id) => window.__kbdd.open(id, false), base.id);
    await expect(page.locator("#body")).toContainText(ru("atlas.base_notes", { n: base.n }));

    /* The open reader covers the bar's tools, so the switch is pressed by script. */
    await page.locator("#btn-lang").dispatchEvent("click");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#body")).toContainText(en("atlas.base_notes", { n: base.n }));
    await expect(page.locator("#body")).not.toContainText(ru("atlas.base_notes", { n: base.n }));
    await expect(page.locator(".chip", { hasText: en("atlas.bases") })).toHaveCount(1);
    expect(await tooltip.textContent()).toBe(en("map.base_title", { title: base.title, n: base.n }));
  });
});

test("a single base draws no areas at all", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  await expect(page.locator("#hulls .hull")).toHaveCount(0);
});

/* The atlas as a screen: served, editable where it is your own base, and holding
 * an arrangement of its own (ADR-0005, ADR-0006).
 *
 * On bases made for the run, because these tests drag nodes and save notes, and
 * an arrangement written into the repository by a test is an arrangement
 * somebody has to undo.
 */
test.describe("served as a screen", () => {
  let origin: string;
  let server: ChildProcess;
  let dir: string;

  const at = (base: string, rel: string) => path.join(dir, base, rel);
  const ATLAS = "/atlas";

  test.beforeAll(async () => {
    dir = scratch();
    makeBase(path.join(dir, "registry"), {
      bases: { left: "../left", right: "../right" },
      notes: {
        "README.md": "# Реестр\n\nСвоя [заметка](inner.md) и чужая [та](left:out.md).\n",
        "inner.md": "---\ntype: note\n---\n\n# Внутренняя\n\n[Назад](README.md)\n",
        /* A note of this base that reaches nobody. On a neighbour it would be
           folded away; here it must not be. */
        "quiet-here.md": "---\ntype: note\n---\n\n# Тихая своя\n",
      },
    });
    /* Names, not paths: a project names its neighbour and the registry
       answers (ADR-0007). The registry above holds paths, because it is the
       one file that is about this machine. */
    makeBase(path.join(dir, "left"), {
      bases: { right: "right" },
      notes: { "README.md": "# Левая\n",
               "out.md": "---\ntype: note\n---\n\n# Наружу\n\n[туда](right:far.md)\n",
               "quiet.md": "---\ntype: note\n---\n\n# Тихая слева\n" },
    });
    makeBase(path.join(dir, "right"), {
      bases: { left: "left" },
      notes: { "README.md": "# Правая\n",
               "far.md": "---\ntype: note\n---\n\n# Далёкая\n\n[обратно](left:out.md)\n",
               "hidden.md": "---\ntype: note\n---\n\n# Скрытая\n" },
    });
    /* A stand-in for the platform's file manager: it writes down what it was
       asked to show instead of showing it. */
    writeFileSync(path.join(dir, "opener"),
                  `#!/bin/sh\necho "$1" >> "${path.join(dir, "revealed")}"\n`, "utf8");
    chmodSync(path.join(dir, "opener"), 0o755);
    /* Started without live reload. Nothing in this file is about a page reloading
       when a file changes — that lives in `bases.spec.ts`, on a server of its
       own — and this file writes files, so with reload on every read here is a
       question about timing. */
    ({ server, origin } = await serve("registry", PORT.atlas + test.info().workerIndex, dir,
                                    { KBDD_OPENER: path.join(dir, "opener"),
                                      KBDD_NO_RELOAD: "1" }));
  });

  test.afterAll(() => {
    server?.kill();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const spotOf = (page: Page, id: string) => page.evaluate((id) => {
    const nd = window.__kbdd.NODES.find((n) => n.id === id);
    return nd ? [Math.round(nd.x), Math.round(nd.y)] : null;
  }, id);

  /* Where a node is on screen, having first brought it into view. */
  const bring = async (page: Page, id: string) => {
    await page.evaluate((id) => window.__kbdd.open(id, true), id);
    await page.keyboard.press("Escape");
    return page.evaluate((id) => {
      const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")].find((n) => n.dataset.id === id)!;
      const r = g.querySelector("circle")!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, id);
  };

  /* A gesture in raw screen coordinates, retried.
   *
   * This page is subscribed to changes in all three bases, and the tests around
   * it write files into them. A reload landing between measuring a node and
   * pressing on it puts the press somewhere else — rare alone, ordinary when the
   * machine is loaded. Retrying the whole gesture is the honest answer: the
   * reload is real behaviour, and the test should not depend on it not
   * happening.
   */
  const gesture = (page: Page, run: () => Promise<unknown>) => expect(async () => { await run(); })
    .toPass({ timeout: 15000 });

  /* A read, retried for the same reason a gesture is. A read that lands while
     the page is reloading sees one that has not laid out yet, and fails in a
     hundred milliseconds — which reads as a wrong answer and is a question asked
     at the wrong moment. */
  const steady = (page: Page, run: () => Promise<unknown>) => expect(async () => { await run(); }).toPass({ timeout: 10000 });

  const drag = async (page: Page, from: { x: number; y: number }, dx: number, dy: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
    await page.mouse.up();
  };

  test("the base you stand in is all there, and only the neighbours collapse",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const seen = await page.evaluate(() => {
      const { DATA } = window.__kbdd;
      return {
        mine: DATA.notes.filter((n) => n.base === "registry").map((n) => n.file).sort(),
        collapsed: DATA.notes.filter((n) => n.type === "base")
          .map((n) => [n.id, n.collapsed!.hidden]).sort(),
        near: DATA.notes.filter((n) => n.foreign && n.type !== "base").map((n) => n.id).sort(),
      };
    });
    /* Every note of this base, the one that reaches nobody included: the rule
       that folds a base away is about neighbours (ADR-0006). */
    expect(seen.mine).toEqual(["README.md", "inner.md", "quiet-here.md"]);
    expect(seen.collapsed).toEqual([["left", 2], ["right", 2]]);
    expect(seen.near).toEqual(["left:out", "right:far"]);
    await expect(page.locator("#hulls .hull")).toHaveCount(3);
  });

  test("a collapsed base offers the way in, as a screen and not as a file",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await page.evaluate(() => window.__kbdd.open("left", false));
    await expect(page.locator("#body a[href='/left']")).toHaveCount(1);
  });

  test("its own notes are edited where they are", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await page.evaluate(() => window.__kbdd.open("registry:inner", false));
    /* The path shown is the note's own, inside its base — the qualification is
       an id for the map, not a place on disk. */
    await expect(page.locator("#rpath")).toHaveText("inner.md");
    const was = await spotOf(page, "registry:inner");
    await page.click("#btn-edit");
    /* The link is written back with the rest. Without it this test leaves the
       fixture without the one link a later test looks for, and that test fails
       by the order the file happens to be in rather than by anything it does. */
    await page.fill("#edit",
                    "---\ntype: note\n---\n\n# Внутренняя\n\nПравлено на атласе.\n\n[Назад](README.md)\n");
    await page.click("#btn-save");
    await expect(page.locator("#status")).toContainText(word("reader.saved", { path: "" }).trim());
    expect(readFileSync(at("registry", "inner.md"), "utf8")).toContain("Правлено на атласе");
    /* The node keeps the id it was drawn under. Re-deriving it from the path
       would rename it, and the position, the selection and every edge into it
       are held by that id — the map would jump on a save. */
    expect(await spotOf(page, "registry:inner")).toEqual(was);
    await expect(page.locator("#rpath")).toHaveText("inner.md");
  });

  /* A link into a neighbour is landed by the build, which knows the neighbour; the
     page rereading a saved note knows only its text. An edge that the save did
     not touch must not go with it until a reload. */
  test("a saved note keeps its edges into the neighbours", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const across = () => page.evaluate(() => window.__kbdd.EDGES
      .filter((e) => e.s === "registry:README" || e.t === "registry:README")
      .map((e) => (e.s === "registry:README" ? e.t : e.s)).sort());
    const before = await across();
    expect(before).toContain("left:out");
    await page.evaluate(() => window.__kbdd.open("registry:README", false));
    await page.click("#btn-edit");
    await page.click("#btn-save");
    await expect(page.locator("#status")).toContainText(word("reader.saved", { path: "" }).trim());
    expect(await across()).toEqual(before);
  });

  /* The atlas holds the edge of a neighbour, not the neighbour. Editing one of
     its notes from here would change a base past its own map (ADR-0006). */
  test("a note of a neighbour is read here and not written", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await page.evaluate(() => window.__kbdd.open("left:out", false));
    /* Saving is not offered at all, and the control says why on hover rather
       than on a press that goes nowhere. Editing is offered — as a way into the
       base that owns the note, which is a different test. */
    await expect(page.locator("#btn-save")).toBeDisabled();
    await expect(page.locator("#btn-save")).toHaveAttribute("title", word("reader.save_far_title"));
    const before = readFileSync(at("left", "out.md"), "utf8");
    await expect(page.click("#btn-save", { timeout: 1500 })).rejects.toThrow();
    await expect(page.locator("#edit")).toBeHidden();
    expect(readFileSync(at("left", "out.md"), "utf8")).toBe(before);

    /* And your own note in the same panel is not caught by it. */
    await page.evaluate(() => window.__kbdd.open("registry:inner", false));
    await expect(page.locator("#btn-save")).toBeEnabled();
    await expect(page.locator("#btn-edit")).toHaveText(word("reader.edit"));
  });

  test("a link between two of its own notes still opens", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await page.evaluate(() => window.__kbdd.open("registry:inner", false));
    await page.locator("#body a.wl").first().click();
    await expect(page.locator("#rpath")).toHaveText("README.md");
  });

  test("the arrangement goes to the atlas's own file and survives a reload",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const before = await spotOf(page, "registry:quiet-here");
    await drag(page, await bring(page, "registry:quiet-here"), 90, 70);
    const moved = await spotOf(page, "registry:quiet-here");
    expect(moved).not.toEqual(before);

    await expect.poll(() => existsSync(at("registry", ATLAS_MAP_LAYOUT)),
                      { timeout: 5000 }).toBe(true);
    /* Not the base's own file. The build drops positions of nodes the base does
       not have, so one write from here would take every neighbour with it. */
    expect(existsSync(at("registry", MAP_LAYOUT))).toBe(false);
    expect(Object.keys(JSON.parse(readFileSync(at("registry", ATLAS_MAP_LAYOUT), "utf8")).nodes))
      .toContain("left:out");

    await page.goto(`${origin}${ATLAS}`);
    expect(await spotOf(page, "registry:quiet-here")).toEqual(moved);
  });

  /* The half of the switch that is off. `bases.spec.ts` holds the other, on a
     server of its own: nothing here is about reloading, and a page that reloads
     under a read turns every assertion into a question about timing. */
  test("this server does not tell its pages to reload", async ({ page }) => {
    const html = await (await page.request.get(`${origin}${ATLAS}`)).text();
    expect(html).not.toContain("EventSource");
  });

  test("a position inherited from a base stops depending on it", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await drag(page, await bring(page, "left:out"), 60, 40);
    const moved = await spotOf(page, "left:out");
    await expect.poll(() => existsSync(at("registry", ATLAS_MAP_LAYOUT)),
                      { timeout: 5000 }).toBe(true);

    /* The owning base rearranges its own map. On the atlas it is the atlas's
       arrangement that moves, not the note, so nothing here follows.
     *
     * Loaded on purpose rather than waited for. The watcher reloads this page
     * too, and it does not promise to do so exactly once: waiting for one load
     * and reading straight after leaves the read racing a second one, which
     * destroys the context it is running in.
     *
     * The test's own navigation makes the watcher's reloads irrelevant noise,
     * and the claim gets sharper for it: read from a page that has just been
     * built from the files as they now are, `moved` is the answer only if the
     * atlas keeps its own arrangement. A base that followed the neighbour's
     * file would say 9000, -9000. */
    mkdirSync(path.dirname(at("left", MAP_LAYOUT)), { recursive: true });
    writeFileSync(at("left", MAP_LAYOUT),
                  JSON.stringify({ nodes: { out: [9000, -9000] } }, null, 2) + "\n", "utf8");
    await page.goto(`${origin}${ATLAS}`);
    /* Polled, because a reload the watcher started before this one can still
       land on top of it. Asking again is the whole answer: the page it lands on
       is built from the same files. */
    await expect.poll(async () => {
      try { return await spotOf(page, "left:out"); }
      catch { return "перезагрузка"; }
    }, { timeout: 10000 }).toEqual(moved);
  });

  /* The collapsed base stops being a node like the others: it is the way into
     that base, and the gesture that opens it is the same press that drags it
     (ADR-0006). */
  test("a collapsed base is a big circle with its count beside it", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const seen = await page.evaluate(() => {
      const hole = document.querySelector('#nodes .node.hole[data-id="left"]')!;
      const note = document.querySelector('#nodes .node[data-id="left:out"]')!;
      return {
        r: +hole.querySelector("circle")!.getAttribute("r")!,
        noteR: +note.querySelector("circle")!.getAttribute("r")!,
        count: hole.querySelector(".count")!.textContent,
        title: window.__kbdd.DATA.notes.find((n) => n.id === "left")!.title,
        said: hole.querySelector("title")!.textContent,
        cursor: getComputedStyle(hole).cursor,
      };
    });
    /* Three notes in the left base, one of them shown: the number beside the
       circle is how much base there is, not how much of it is drawn. */
    expect(seen.count).toBe("3");
    expect(seen.r).toBeGreaterThan(seen.noteR * 2);
    expect(seen.said).toBe(word("map.base_title", { title: seen.title, n: 3 }));
    // The cursor has to say a click here means something else, before the click.
    expect(seen.cursor).toBe("zoom-in");
  });

  /* The left base has exactly one boundary note, which is the case that gets
     this wrong: the middle of a box of one point is that point. */
  test("no note of a collapsed base is left under its circle", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await steady(page, async () => {
      const apart = await page.evaluate(() => {
        const by = new Map(window.__kbdd.NODES.map((n) => [n.id, n]));
        const hole = by.get("left")!;
        return window.__kbdd.NODES.filter((n) => n.note.base === "left" && n !== hole)
          .map((n) => Math.hypot(n.x - hole.x, n.y - hole.y));
      });
      expect(apart.length).toBeGreaterThan(0);
      for (const d of apart) expect(d).toBeGreaterThan(46);
    });
  });

  test("a press on it goes into the base, and a drag moves the base whole",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const ids = await page.evaluate(() => window.__kbdd.NODES
      .filter((n) => n.note.base === "left").map((n) => n.id));
    const before = Object.fromEntries(await Promise.all(
      ids.map(async (id) => [id, await spotOf(page, id)])));

    /* Moved: the whole cluster travels and nothing is opened. */
    await drag(page, await bring(page, "left"), 120, 90);
    const after = Object.fromEntries(await Promise.all(
      ids.map(async (id) => [id, await spotOf(page, id)])));
    const shifts = ids.map((id) => `${after[id][0] - before[id][0]},${after[id][1] - before[id][1]}`);
    expect(new Set(shifts).size).toBe(1);
    expect(shifts[0]).not.toBe("0,0");
    expect(page.url()).toContain("/atlas");

    /* Not moved: the same press is the way in. */
    await gesture(page, async () => {
      const spot = await bring(page, "left");
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down();
      await page.mouse.up();
      /* Same reason as below: the press and what it was for are one gesture, and
         a reload can swallow the press. */
      await page.waitForURL(`${origin}/left`, { timeout: 4000 });
    });
  });

  /* One node of the atlas, one meaning: in the surroundings the card of a
     collapsed base goes into the base, as the circle on the map does. It does
     not open the base's stand-in note and stand it in the centre. */
  test("in the surroundings, a collapsed base's card goes into the base", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}?plane=surroundings`);
    await page.waitForFunction(() => window.__kbdd?.plane === "surroundings");
    await page.evaluate(() => window.__kbdd.open("left:out", false));
    const card = page.locator('.surroundings-col[data-side="outgoing"] .surroundings-card[data-id="left"]');
    await expect(card).toHaveCount(1);
    await gesture(page, async () => {
      await card.click();
      await page.waitForURL(`${origin}/left`, { timeout: 4000 });
    });
  });

  test("and from where to begin, with nothing read", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}?plane=surroundings`);
    await page.waitForFunction(() => window.__kbdd?.plane === "surroundings");
    const card = page.locator('.surroundings-start .surroundings-card[data-id="left"]');
    await expect(card).toHaveCount(1);
    await gesture(page, async () => {
      await card.click();
      await page.waitForURL(`${origin}/left`, { timeout: 4000 });
    });
  });

  test("the right button offers what can be done to the base", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    /* Opening and using, both inside the retry. A reload landing after the menu
       is open finds it and empties it, and picking up halfway through leaves
       nothing to press. */
    await gesture(page, async () => {
      const spot = await bring(page, "left");
      await page.mouse.click(spot.x, spot.y, { button: "right" });
      await expect(page.locator("#menu")).toBeVisible({ timeout: 2000 });
      /* Everything that can be done to a base, and nothing that cannot: an item
         that explains why it is greyed out is an item about the tool. */
      expect(await page.locator("#menu .mitem").allTextContents())
        .toEqual([word("menu.open_base", { base: "left" }), word("menu.open_folder"), word("menu.close"), word("menu.disconnect")]);
      /* And the right button does not also do what the left one does. */
      expect(page.url()).toContain("/atlas");
      await page.locator("#menu .mitem").first().click({ timeout: 2000 });
      /* Inside the retry, not after it. A reload landing on the click leaves it
         pressed against a menu being redrawn: the press is swallowed, nothing
         navigates, and a wait sitting outside waits for the whole test's
         timeout. What is retried has to include what the gesture was for. */
      await page.waitForURL(`${origin}/left`, { timeout: 4000 });
    });
  });

  /* Closed means gone. `hidden` is the whole of how this menu is put away, and
     an id selector giving it a display beats the attribute — leaving an empty
     bordered strip sitting on the map with nothing in it. */
  test("and it closes completely, leaving nothing on the map", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await gesture(page, async () => {
      const spot = await bring(page, "left");
      await page.mouse.click(spot.x, spot.y, { button: "right" });
      await expect(page.locator("#menu")).toBeVisible({ timeout: 2000 });
    });

    /* Away from the menu: the next press anywhere puts it away. */
    await page.mouse.click(40, 400);
    await expect(page.locator("#menu")).toBeHidden();
    expect(await page.evaluate(() => {
      const el = document.querySelector("#menu")!;
      const r = el.getBoundingClientRect();
      return { display: getComputedStyle(el).display, w: r.width, h: r.height };
    })).toEqual({ display: "none", w: 0, h: 0 });
  });

  /* Showing a base's folder is the one thing the page cannot do for itself.
     What it must never become is a way to name a path: which base is in the
     address, and where that base is was settled when it was opened. */
  test("«Открыть папку» shows the base's own root, and nothing else can be named",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const shown = await page.request.post(`${origin}/right/reveal`);
    expect(shown.status()).toBe(204);
    await expect.poll(() => existsSync(at("", "revealed")), { timeout: 5000 }).toBe(true);
    await expect.poll(() => readFileSync(at("", "revealed"), "utf8").trim().split("\n").pop())
      .toBe(path.join(dir, "right"));

    const nobody = await page.request.post(`${origin}/stranger/reveal`);
    expect(nobody.status()).toBe(404);
  });

  test("“Edit” on a neighbour's note goes to the base and opens it there",
    async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    await page.evaluate(() => window.__kbdd.open("left:out", false));
    await expect(page.locator("#btn-edit")).toHaveText(word("reader.edit_in_base"));
    await page.click("#btn-edit");
    await page.waitForURL(/\/left\?note=out\.md&edit=1/);
    /* Arrived on the note, already in editing: the point of the offer is that
       the edit happens, not that a base opens somewhere near it. */
    await expect(page.locator("#rpath")).toHaveText("out.md");
    await expect(page.locator("#edit")).toBeVisible();
    expect(await page.inputValue("#edit")).toContain("Наружу");
  });

  /* The area is recomputed from the nodes on every move, which is what makes it
     follow one dragged to the edge. Nothing else here would notice that
     stopping — an area drawn once at load looks right until somebody drags. */
  test("the area of a base grows with a node pulled to its edge", async ({ page }) => {
    await page.goto(`${origin}${ATLAS}`);
    const box = () => page.evaluate(() => {
      const names = [...document.querySelectorAll("#hulls .hull-name")];
      const i = names.findIndex((t) => t.textContent === "registry");
      const rect = document.querySelectorAll("#hulls .hull")[i];
      return { x: +rect.getAttribute("x")!, w: +rect.getAttribute("width")! };
    });
    /* The node already furthest right: any other one would first have to cross
       the base before it started widening anything. */
    const edge = await page.evaluate(() => window.__kbdd.NODES
      .filter((n) => n.note.base === "registry")
      .reduce((a, b) => (a.x > b.x ? a : b)).id);
    const before = await box();
    await drag(page, await bring(page, edge), 300, 0);
    const after = await box();
    expect(after.x + after.w).toBeGreaterThan(before.x + before.w);
  });
});

/* A registry whose folder is `registry` and which calls itself something else.
 *
 * A note's name and the address its writes go to are two fields (ADR-0018). The
 * name qualifies the ids that positions in a versioned `atlas.json` are keyed
 * by, so it is what the base calls itself; the address is the word the server
 * holds the base under. With one field for both, the server would have to name
 * the registry by its folder: named by its own name, the atlas would send its
 * writes to a base the server does not have. The other describe cannot see any
 * of this — its registry's folder and name are one word. */
test.describe("served, with a registry that calls itself another name", () => {
  let origin: string;
  let server: ChildProcess;
  let dir: string;

  test.beforeAll(async () => {
    dir = scratch();
    makeBase(path.join(dir, "registry"), {
      name: "calls-itself-else",
      bases: { left: "../left" },
      notes: { "README.md": "# Реестр\n",
               "inner.md": "---\ntype: note\n---\n\n# Внутренняя\n" },
    });
    makeBase(path.join(dir, "left"), { notes: { "README.md": "# Левая\n" } });
    ({ server, origin } = await serve("registry", PORT.named + test.info().workerIndex, dir,
                                    { KBDD_NO_RELOAD: "1" }));
  });

  test.afterAll(() => { server?.kill(); });

  test("its notes are named by what it calls itself and written where the server holds it",
    async ({ page }) => {
    await page.goto(`${origin}/atlas`);
    const own = await page.evaluate(() => window.__kbdd.DATA.notes
      .filter((n) => !n.foreign).map((n) => [n.base, n.id]));
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter(([base, id]) => base !== "calls-itself-else"
                                      || !id!.startsWith("calls-itself-else:"))).toEqual([]);

    await page.evaluate(() => window.__kbdd.open("calls-itself-else:inner", false));
    await page.click("#btn-edit");
    await page.fill("#edit", "---\ntype: note\n---\n\n# Внутренняя\n\nПравлено на атласе.\n");
    await page.click("#btn-save");
    await expect(page.locator("#status")).toContainText(word("reader.saved", { path: "" }).trim());
    expect(readFileSync(path.join(dir, "registry", "inner.md"), "utf8"))
      .toContain("Правлено на атласе");
  });
});
