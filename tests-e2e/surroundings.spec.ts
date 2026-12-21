/* The surroundings plane in a browser: what it shows around a note, and how it
   hands the reader and the map to each other. */
import type { ChildProcess } from "node:child_process";
import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { scripts } from "../shell/assemble.ts";
import { PORT, ROOT, dragged, errorsOf, makeBase, scratch, serve } from "./helpers.ts";

/* The surroundings of a note, the second plane. Over a base made for
   it, so who links to whom is written here rather than read off this
   repository's knowledge, which changes. */
const NOTES = {
  "README.md": "# Корень\n\n[Альфа](notes/a.md)\n",
  "notes/a.md": "---\ntype: note\n---\n\n# Альфа\n\n[Бета](b.md) и [Гамма](c.md)\n",
  "notes/b.md": "---\ntype: note\n---\n\n# Бета\n\n[Альфа](a.md)\n",
  "notes/c.md": "---\ntype: index\n---\n\n# Гамма\n",
  "notes/d.md": "---\ntype: note\n---\n\n# Дельта\n\n[Альфа](a.md)\n",
};

let FILE: string;
test.beforeAll(() => {
  const dir = scratch();
  makeBase(dir, { notes: NOTES, name: "near" });
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", dir], { stdio: "ignore" });
  FILE = "file://" + path.join(dir, ".kbdd/kb.html");
});

const open = async (page: Page, query = "") => {
  const errors = errorsOf(page);
  await page.goto(FILE + query);
  await page.waitForFunction(() => window.__kbdd !== undefined);
  return errors;
};
/* One field of what the page lends, typed as the field. */
const kb = <K extends keyof Window["__kbdd"]>(page: Page, key: K) =>
  page.evaluate((k) => window.__kbdd[k], key) as Promise<Window["__kbdd"][K]>;
const toPlane = (page: Page, label: string) => page.locator("#planes button", { hasText: label }).click();
const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);
/* Read in the page: a Set handed back by evaluate arrives without its size. */
const selected = (page: Page) => page.evaluate(() => window.__kbdd.SEL.size);

test("the switch stands in the bar, and the surroundings come up by it", async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator("#planes button")).toHaveText([word("plane.map"), word("plane.surroundings")]);
  await toPlane(page, word("plane.surroundings"));
  expect(await kb(page, "plane")).toBe("surroundings");
  expect(param(page, "plane")).toBe("surroundings");
  await expect(page.locator("#plane #stage")).toHaveCount(0);
  await expect(page.locator("#plane-tools > *")).toHaveCount(0);
  await expect(page.locator("#corner #mini")).toHaveCount(0);
  await expect(page.locator(".surroundings-start")).toBeVisible();
  expect((await kb(page, "START"))[0]).toBe("a");
  await expect(page.locator("#hint")).toContainText(word("plane.surroundings_hint").slice(0, 20));
  expect(errors).toEqual([]);
});

test("the address alone brings the surroundings of a note", async ({ page }) => {
  const errors = await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await expect.poll(() => kb(page, "CENTRE")).toBe("a");
  expect(await kb(page, "INCOMING")).toEqual(["b", "d", "README"]);
  expect(await kb(page, "OUTGOING")).toEqual(["b", "c"]);
  await expect(page.locator(".surroundings-centre h1")).toHaveText("Альфа");
  await expect(page.locator('.surroundings-col[data-side="incoming"] .surroundings-card')).toHaveCount(3);
  await expect(page.locator('.surroundings-col[data-side="outgoing"] .surroundings-card')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("a click on a neighbour makes it the centre and opens it, and Back walks back", async ({ page }) => {
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await page.locator('.surroundings-col[data-side="outgoing"] .surroundings-card[data-id="c"]').click();
  await expect.poll(() => kb(page, "CENTRE")).toBe("c");
  await expect(page.locator("#rpath")).toHaveText("notes/c.md");
  expect(param(page, "note")).toBe("notes/c.md");
  expect(param(page, "plane")).toBe("surroundings");
  await page.goBack();
  await expect.poll(() => kb(page, "CENTRE")).toBe("a");
  expect(await kb(page, "plane")).toBe("surroundings");
});

test("Back walks out of the surroundings onto the map, Forward back in, a reload stays", async ({ page }) => {
  const errors = await open(page);
  await toPlane(page, word("plane.surroundings"));
  await page.goBack();
  expect(await kb(page, "plane")).toBe("map");
  expect((await kb(page, "NODES")).length).toBe(5);
  await expect(page.locator(".surroundings")).toHaveCount(0);
  await page.goForward();
  expect(await kb(page, "plane")).toBe("surroundings");
  expect(await kb(page, "NODES")).toBe(undefined);
  await page.reload();
  await page.waitForFunction(() => window.__kbdd !== undefined);
  expect(await kb(page, "plane")).toBe("surroundings");
  expect(errors).toEqual([]);
});

test("the filter keeps neighbours out and says how many, and keeps the centre", async ({ page }) => {
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await expect.poll(() => kb(page, "CENTRE")).toBe("a");
  /* The reader covers the chips at the right of the bar; Esc puts it away and
     keeps the note, as a person would do. */
  await page.keyboard.press("Escape");
  await page.locator("#chips .chip", { hasText: "Указатели" }).click();
  await expect.poll(() => kb(page, "INCOMING")).toEqual(["b", "d"]);
  expect(await kb(page, "OUTGOING")).toEqual(["b"]);
  await expect(page.locator(".surroundings-hidden")).toHaveText([word("surroundings.hidden", { n: 1 }), word("surroundings.hidden", { n: 1 })]);
  await page.locator("#chips .chip", { hasText: "Заметки" }).click();
  await expect(page.locator(".surroundings-centre")).toBeVisible();
  expect(await kb(page, "CENTRE")).toBe("a");
});

test("the columns stand clear of the reader at its edge, and Esc gives them the room", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await expect(page.locator("#reader")).toHaveClass(/open/);
  const right = () => page.locator('.surroundings-col[data-side="outgoing"]').evaluate((el) => el.getBoundingClientRect().right);
  /* The reader slides in by a transition after it takes the class `open`, and a
     busy machine slows the slide: its edge is read once the slide is over, or
     both measures below compare with a panel still off the screen. */
  const reader = await page.locator("#reader").evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
    return el.getBoundingClientRect().left;
  });
  await expect.poll(right).toBeLessThanOrEqual(reader + 1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  await expect.poll(right).toBeGreaterThan(reader + 100);
  expect(await kb(page, "CENTRE")).toBe("a");
});

/* Three columns or one is decided by the room the reader leaves, not by the
   window. By the window, at 1024 with the reader open the side columns would
   have about a hundred pixels and break their titles word by word. */
test("beside the reader on a middling screen, no column is squeezed", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await expect(page.locator(".surroundings-centre")).toHaveCount(1);
  /* Measured once the reader has slid in and the columns have stepped aside:
     both move, and mid-way the columns have room they will not keep. */
  const room = () => page.evaluate(() => {
    const reader = document.getElementById("reader")!.getBoundingClientRect();
    const box = document.querySelector(".surroundings-box")!;
    const boxes = [...document.querySelectorAll(".surroundings-col, .surroundings-centre")]
      .map((el) => el.getBoundingClientRect());
    return {
      settled: Math.abs(reader.right - innerWidth) < 1
        && Math.abs(box.clientWidth - parseFloat(getComputedStyle(box).paddingRight) - reader.left) < 1,
      narrowest: Math.min(...boxes.map((r) => r.width)),
      clear: boxes.every((r) => r.right <= reader.left + 1),
    };
  });
  await expect.poll(async () => (await room()).settled).toBe(true);
  const now = await room();
  expect(now.narrowest).toBeGreaterThanOrEqual(200);
  expect(now.clear).toBe(true);
  /* And with the room back, three side by side. */
  await page.keyboard.press("Escape");
  await expect.poll(async () => new Set(await page.locator(".surroundings-col, .surroundings-centre").evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)))).size).toBe(1);
});

/* The page refuses a selection outside its panels, because over the map a held
   press is a gesture. The surroundings have none, and their words — the title and
   the path of the note — are there to be copied. */
test("the surroundings' words can be selected, by the mouse and by Cmd+A", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  /* Still: the columns step aside for the reader in a transition, and a drag
     made while they move starts on whatever slid under the pointer. */
  await page.addStyleTag({ content: "*{transition:none!important}" });
  await page.keyboard.press("Escape");
  const said = () => page.evaluate(() => getSelection()!.toString());
  const title = (await page.locator(".surroundings-centre h1").boundingBox())!;
  await page.mouse.move(title.x + 1, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + title.width - 1, title.y + title.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(await said()).toContain("Альфа");

  await page.mouse.click(5, 880);
  await page.keyboard.press("ControlOrMeta+a");
  const all = await said();
  expect(all).toContain("Альфа");
  expect(all).toContain("notes/a.md");
  /* The plane's words, not the page's: the bar is not taken along, and a
     selection started on it is still refused. */
  expect(all).not.toContain(word("plane.surroundings"));
  expect(all).not.toContain("Бета и Гамма");
  expect(await page.evaluate(() => {
    const ev = new Event("selectstart", { bubbles: true, cancelable: true });
    document.querySelector("#brand")!.firstChild!.dispatchEvent(ev);
    return ev.defaultPrevented;
  })).toBe(true);
});

test("the map still refuses a selection started over it", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page);
  const refused = await page.evaluate(() => {
    const label = document.querySelector("#svg text")!;
    const ev = new Event("selectstart", { bubbles: true, cancelable: true });
    label.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(refused).toBe(true);
});

test("the ✕ of the reader takes the centre away", async ({ page }) => {
  await open(page, "?note=notes%2Fa.md&plane=surroundings");
  await page.locator("#btn-close").click();
  await expect(page.locator(".surroundings-start")).toBeVisible();
  expect(await kb(page, "CENTRE")).toBe(null);
});

test("Esc reaches the plane that stands, not the one the page booted with", async ({ page }) => {
  await open(page, "?note=notes%2Fa.md");
  await page.keyboard.press("Escape");                      // the reader goes
  await page.keyboard.press("ControlOrMeta+a");             // the map selects all
  expect(await selected(page)).toBeGreaterThan(0);
  await page.evaluate(() => window.__kbdd.open("a"));        // the reader is back
  await toPlane(page, word("plane.surroundings"));
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

test("the map comes back as it was left, looking at what was read meanwhile", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md");
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+a");
  const sel = await selected(page);
  expect(sel).toBeGreaterThan(0);
  const view = await page.evaluate(() => ({ ...window.__kbdd.view }));
  await toPlane(page, word("plane.surroundings"));
  await toPlane(page, word("plane.map"));
  expect(await page.evaluate(() => ({ ...window.__kbdd.view }))).toEqual(view);
  expect(await selected(page)).toBe(sel);
  await toPlane(page, word("plane.surroundings"));
  await page.locator('.surroundings-col[data-side="outgoing"] .surroundings-card[data-id="c"]').click();
  await expect.poll(() => kb(page, "CENTRE")).toBe("c");
  await toPlane(page, word("plane.map"));
  const placed = await page.evaluate(() => {
    const n = window.__kbdd.NODES.find((m) => m.id === "c")!;
    const v = window.__kbdd.view;
    const r = document.querySelector("#svg")!.getBoundingClientRect();
    return { x: n.x * v.k + v.x, want: r.width * 0.24 };
  });
  expect(Math.abs(placed.x - placed.want)).toBeLessThan(1);
});

/* Where the camera put the note `id`, against where focusOn puts one. */
const lookingAt = (page: Page, id: string) => page.evaluate((id) => {
  const n = window.__kbdd.NODES.find((m) => m.id === id)!;
  const v = window.__kbdd.view;
  const r = document.querySelector("#svg")!.getBoundingClientRect();
  return Math.abs(n.x * v.k + v.x - r.width * 0.24) < 1;
}, id);

/* A walk is the reader's and the plane's, and their order is the rule: the note
   first, so a map that stands looks at what is read. One listener holds it:
   two would hold it by the order the modules happen to load in. */
test("the page listens to the browser's walk once", async ({ page }) => {
  await page.addInitScript(() => {
    const add = window.addEventListener;
    window.__popstate = 0;
    /* Counted at the door: every listener added for `popstate`, whoever adds it. */
    window.addEventListener = function (this: Window, type: string, ...rest: unknown[]){
      if (type === "popstate") window.__popstate++;
      return (add as (...args: unknown[]) => void).call(this, type, ...rest);
    } as typeof window.addEventListener;
  });
  await open(page);
  expect(await page.evaluate(() => window.__popstate)).toBe(1);
});

test("a walk of several entries back onto the map looks at the note it lands on", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md");                  // {a, map}
  await toPlane(page, word("plane.surroundings"));                      // {a, surroundings}
  await page.locator('.surroundings-col[data-side="outgoing"] .surroundings-card[data-id="c"]').click();
  await expect.poll(() => kb(page, "CENTRE")).toBe("c");   // {c, surroundings}
  await toPlane(page, word("plane.map"));                            // {c, map}
  expect(await lookingAt(page, "c")).toBe(true);
  await toPlane(page, word("plane.surroundings"));                      // {c, surroundings}
  await page.evaluate(() => history.go(-4));
  await expect.poll(() => kb(page, "plane")).toBe("map");
  expect(await kb(page, "READING")).toBe("a");
  expect(await lookingAt(page, "a")).toBe(true);
});

/* Off the map in one walk to another note: the reader moves first, while the
   map still stands, and the map does not follow a note the reader shows. What
   the map remembers is what it looked at, not what was read when it went — or
   on return it would take the new note for one already seen. */
test("a walk past the map to another note is looked at when the map comes back", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md");                  // {a, map}
  await toPlane(page, word("plane.surroundings"));                      // {a, surroundings}
  await page.locator('.surroundings-col[data-side="incoming"] .surroundings-card[data-id="d"]').click();
  await expect.poll(() => kb(page, "CENTRE")).toBe("d");   // {d, surroundings}
  await page.evaluate(() => history.go(-2));
  await expect.poll(() => kb(page, "plane")).toBe("map");  // {a, map}
  expect(await lookingAt(page, "a")).toBe(true);
  await page.evaluate(() => history.go(2));
  await expect.poll(() => kb(page, "CENTRE")).toBe("d");   // {d, surroundings}
  await toPlane(page, word("plane.map"));
  expect(await lookingAt(page, "d")).toBe(true);
});

/* Shown for the first time, the map asks the host what is read, as the contract
   says a plane does when it draws. Waiting for the `focus` boot sends after
   mounting it, the map first shown after the surroundings, with a note read
   all along, would look at the whole base instead. */
test("shown for the first time after the surroundings, the map looks at the note read", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?plane=surroundings&note=notes%2Fa.md");
  await expect.poll(() => kb(page, "CENTRE")).toBe("a");
  await toPlane(page, word("plane.map"));
  expect(await lookingAt(page, "a")).toBe(true);
  /* And it counts as looked at: a camera moved since stays where it was moved. */
  await page.keyboard.press("Escape");
  const view = () => page.evaluate(() => ({ ...window.__kbdd.view }));
  const was = await view();
  await page.mouse.move(300, 450);
  await page.mouse.wheel(0, 240);
  await expect.poll(view).not.toEqual(was);
  const at = await view();
  await toPlane(page, word("plane.surroundings"));
  await toPlane(page, word("plane.map"));
  expect(await view()).toEqual(at);
});

/* The other side of the same memory: a note the map has looked at is not looked
   at again on return, so a camera moved since stays where it was moved —
   whether the map looked by the reader's asking, by its own press, or on the
   return before. */
test("a note the map looked at is not looked at again, so a camera moved since stays", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await open(page, "?note=notes%2Fa.md");
  await page.keyboard.press("Escape");
  const view = () => page.evaluate(() => ({ ...window.__kbdd.view }));
  const moved = async () => {
    const was = await view();
    await page.mouse.move(300, 450);
    await page.mouse.wheel(0, 240);
    await expect.poll(view).not.toEqual(was);
    return view();
  };
  const away = async () => {
    const at = await moved();
    await toPlane(page, word("plane.surroundings"));
    await toPlane(page, word("plane.map"));
    expect(await view()).toEqual(at);
  };
  await away();                                            // looked at by the reader's asking
  await away();                                            // and on the return before
  const spot = await page.evaluate(() => {
    const n = window.__kbdd.NODES.find((m) => m.id === "c")!;
    const v = window.__kbdd.view;
    const r = document.querySelector("#svg")!.getBoundingClientRect();
    return { x: r.left + n.x * v.k + v.x, y: r.top + n.y * v.k + v.y };
  });
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(() => kb(page, "READING")).toBe("c");
  await page.keyboard.press("Escape");
  await away();                                            // by its own press
  await toPlane(page, word("plane.surroundings"));
  await page.locator('.surroundings-col[data-side="incoming"] .surroundings-card[data-id="a"]').click();
  await expect.poll(() => kb(page, "CENTRE")).toBe("a");
  await page.keyboard.press("Escape");
  await toPlane(page, word("plane.map"));
  expect(await lookingAt(page, "a")).toBe(true);
  await away();                                            // on a return that turned to it
});

test("a plane lends the page its own share, and takes it back", async ({ page }) => {
  await open(page);
  expect(await kb(page, "CENTRE")).toBe(undefined);
  await toPlane(page, word("plane.surroundings"));
  expect(await kb(page, "NODES")).toBe(undefined);
  expect(await kb(page, "CENTRE")).toBe(null);
});

test.describe("served", () => {
  let server: ChildProcess, origin: string;
  test.beforeAll(async () => {
    const dir = scratch();
    makeBase(path.join(dir, "registry"), { bases: { near: "../near" }, notes: { "README.md": "# Реестр\n" } });
    makeBase(path.join(dir, "near"), { notes: NOTES });
    ({ server, origin } = await serve("registry", PORT.planes + 50 + test.info().workerIndex, dir));
  });
  test.afterAll(() => server?.kill());

  /* A save in the surroundings redraws it, and the map shown afterwards has
     it too. The map stood before and was down when the note changed: its graph
     was built then, and a link written since is an edge only if the map builds
     its graph from the page's notes on the way back up. The title
     alone would not tell — a saved note is changed in place, and the map's
     nodes hold that very object. */
  test("a link saved in the surroundings is an edge on the map after it", async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto(`${origin}/near?note=notes%2Fb.md&edit=1`);
    await page.waitForFunction(() => window.__kbdd?.NODES?.length > 0);
    const joined = () => page.evaluate(() => window.__kbdd.EDGES
      .some((e) => [e.s, e.t].sort().join() === "b,d"));
    expect(await joined()).toBe(false);
    await toPlane(page, word("plane.surroundings"));
    await expect.poll(() => kb(page, "CENTRE")).toBe("b");
    await page.locator("#edit").fill("---\ntype: note\n---\n\n# Бета-2\n\n[Альфа](a.md) [Дельта](d.md)\n");
    await page.locator("#btn-save").click();
    await expect(page.locator(".surroundings-centre h1")).toHaveText("Бета-2");
    expect(await kb(page, "OUTGOING")).toEqual(["a", "d"]);
    /* With the note still open: the switch stays within reach of a person
       reading, which the right end of the bar, under the reader, is not. */
    await expect(page.locator("#reader")).toHaveClass(/open/);
    await toPlane(page, word("plane.map"));
    expect(await joined()).toBe(true);
    expect(errors).toEqual([]);
  });

  /* The positions on the map are the model's: a save rebuilds the graph, and
     what was dragged after it is still where it was left when the map comes
     back. */
  test("a node moved after a save is where it was left when the map comes back", async ({ page }) => {
    await page.goto(`${origin}/near?note=notes%2Fb.md&edit=1`);
    await page.waitForFunction(() => window.__kbdd?.NODES?.length > 0);
    await page.locator("#edit").fill("---\ntype: note\n---\n\n# Бета-2\n\n[Альфа](a.md)\n");
    await page.locator("#btn-save").click();
    await page.locator("#btn-close").click();
    const grab = await dragged(page);
    const where = () => page.evaluate((id) => {
      const n = window.__kbdd.NODES.find((m) => m.id === id)!; return [Math.round(n.x), Math.round(n.y)];
    }, grab.id);
    const moved = await where();
    await toPlane(page, word("plane.surroundings"));
    await toPlane(page, word("plane.map"));
    expect(await where()).toEqual(moved);
  });
});

/* The return to a large map is a mount on a kept model, not a fresh layout:
   timed and printed, not asserted — under load time flakes (ADR-0015). The
   positions are the structural part, asserted. */
test("a return to a map of 1300 notes does not lay it out again", async ({ page }) => {
  test.setTimeout(120_000);
  const dir = scratch();
  const notes: Record<string, string> = { "README.md": "# Большая база\n" };
  for (let i = 0; i < 1300; i++){
    const to = [(i * 7 + 1) % 1300, (i * 13 + 5) % 1300].map((j) => `[${j}](n${j}.md)`).join(" ");
    notes[`notes/n${i}.md`] = `---\ntype: note\n---\n\n# Заметка ${i}\n\n${to}\n`;
  }
  makeBase(dir, { notes, name: "big" });
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", dir], { stdio: "ignore" });
  await page.goto("file://" + path.join(dir, ".kbdd/kb.html"));
  await page.waitForFunction(() => window.__kbdd?.NODES?.length > 1300);
  const at = () => page.evaluate(() => window.__kbdd.NODES.slice(0, 50).map((n) => [n.x, n.y]));
  const was = await at();
  await toPlane(page, word("plane.surroundings"));
  const started = Date.now();
  await toPlane(page, word("plane.map"));
  await page.waitForFunction(() => window.__kbdd?.NODES?.length > 1300);
  console.log(`return to a map of 1301 nodes: ${Date.now() - started} ms`);
  expect(await at()).toEqual(was);
});

/* The surroundings draw in their own React root, after the page's mount has
   returned: an error there is not a throw the page's root can catch. Unsaid, it
   is an empty slot under a status describing the mode, the half-alive page
   again. Broken here by hand: a note whose links are not a list. */
test("surroundings that fail to draw say so, and the map still comes back", async ({ page }) => {
  await open(page, "?note=notes%2Fa.md");
  await page.evaluate(() => { (window.__kbdd.DATA.notes.find((n) => n.id === "b")! as { links: unknown }).links = null; });
  await toPlane(page, word("plane.surroundings"));
  const refused = word("plane.refused", { label: word("plane.surroundings"), why: "" }).trim();
  await expect(page.locator("#plane .plane-refused")).toContainText(refused);
  await expect(page.locator("#status")).toContainText(refused);
  await page.evaluate(() => { window.__kbdd.DATA.notes.find((n) => n.id === "b")!.links = []; });
  await toPlane(page, word("plane.map"));
  expect((await kb(page, "NODES")).length).toBe(5);
  await expect(page.locator("#status")).not.toContainText(refused);
});

/* The view follows the page through `useSyncExternalStore`, which subscribes
   after the first commit. A note the reader starts showing in between — as at
   boot, when `?note=` is opened right after the plane mounts — must not be
   lost: the snapshot is what the page says, not a count of what it was heard
   saying. The gap is made on purpose: the reader is set the
   moment React has put the view into the page, before it has subscribed. */
const HARNESS = (root: string) => `
import { createHost } from ${JSON.stringify(path.join(root, "templates/page/host.ts"))};
import { surroundingsPlane } from ${JSON.stringify(path.join(root, "templates/planes/surroundings/mount.tsx"))};
const el = (id) => document.getElementById(id);
const note = (id, title, links) => ({ id, path: id + ".md", title, type: "note", status: "", updated: "",
                                      body: "", links });
const payload = { version: 3, id: "h", title: "h", language: "en", generated: "-",
  groups: { note: { label: "Заметки" } },
  types: { known: ["note"], default: "note" }, bases: {}, semantic: [], graphs: {},
  layout: { path: "l.json", nodes: {} }, notes: [note("a", "Альфа", ["b"]), note("b", "Бета", [])] };
const host = createHost(payload, { toolbar: el("plane-tools"), corner: el("corner"), status: el("status"),
  bar: el("bar"), panels: [] });
const slot = el("plane");
surroundingsPlane.mount(slot, surroundingsPlane.project(payload), host);
new MutationObserver((_, seen) => { seen.disconnect(); host.setReading("a"); })
  .observe(slot.firstElementChild, { childList: true });
`;

test("a note read between the first draw and the subscription is not lost", async ({ page }) => {
  const dir = scratch();
  fs.writeFileSync(path.join(dir, "entry.ts"), HARNESS(ROOT));
  const js = await scripts("entry", dir);
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><meta charset=\"utf-8\">"
    + "<div id=\"bar\"><span id=\"plane-tools\"></span></div><div id=\"plane\"></div>"
    + "<div id=\"status\"></div><div id=\"corner\"></div>"
    + `<script>${js}</script>`);
  await page.goto("file://" + path.join(dir, "index.html"));
  await expect(page.locator(".surroundings-centre h1")).toHaveText("Альфа", { timeout: 3000 });
});
