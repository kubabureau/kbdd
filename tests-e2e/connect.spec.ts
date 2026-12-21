/**
 * The way in: what is connected, and how to connect more.
 *
 * Two lifetimes on one screen, and the tests are mostly about telling them apart
 * (ADR-0006). Which bases exist is a fact in the registry file and outlives the
 * process; which are up is state of the process and dies with it. Close
 * (`connection_screen.close`) changes the second and no file; Disconnect (`connection_screen.disconnect`)
 * changes the first and no base.
 */

import type { ChildProcess } from "node:child_process";
import { request } from "@playwright/test";
import { test, expect, lang, word } from "./words.ts";
import { sayer } from "../core/words/index.ts";
import type { Locator, Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync }
  from "node:fs";
import path from "node:path";
import type { Folders, Roster } from "../core/connection-screen.ts";
import type { AtlasNote } from "../core/payload.ts";
import { BASE_FILE, DATA, KBDD } from "../shell/paths.ts";
import { tilde } from "../templates/connection-screen/names.ts";
import { PORT, ROOT, errorsOf, makeBase, scratch, serve } from "./helpers.ts";

let origin: string;
let server: ChildProcess;
let dir: string;

const at = (...rest: string[]) => path.join(dir, ...rest);
const registry = () => readFileSync(at("registry", ".kbdd/data/base.yaml"), "utf8");

test.beforeAll(async () => {
  dir = scratch();
  makeBase(at("registry"), {
    bases: { left: "../left" },
    notes: { "README.md": "# Реестр\n" },
  });
  makeBase(at("left"), { notes: { "README.md": "# Левая\n" } });
  /* A base nobody has connected yet, and a folder that is not one. */
  makeBase(at("aside"), { notes: { "README.md": "# Сбоку\n" } });
  mkdirSync(at("plain"), { recursive: true });
  /* And enough below it to overflow the walk's ceiling, for the one test that is
     about the ceiling. Below `plain` rather than beside it: what this scratch
     holds at its top is a list another test spells out by name. */
  for (let i = 0; i < 24; i++)
    mkdirSync(at("plain", `sub-${String(i).padStart(2, "0")}`), { recursive: true });
  /* A base a tool would ship, for the one test that connects read-only. Below
     `plain` for the same reason as the folders above it. */
  makeBase(at("plain", "shipped"), { notes: { "README.md": "# Shipped\n" } });
  mkdirSync(at("blank"), { recursive: true });
  /* And a file, which the walk has no business offering: a base is a folder. */
  writeFileSync(at("not-a-folder.txt"), "x", "utf8");
  /* The walk's ceiling is the home directory, and this run's home is the folder
     it made for itself: the tests need somewhere they own to walk around in. */
  /* Live reload off: none of these tests is about it, and a page reloading
     under an assertion is a failure that names something else
     (`shell/serve.ts` says the same from the other side). */
  ({ server, origin } = await serve("registry", PORT.connect + test.info().workerIndex, dir,
                                  { KBDD_CEILING: dir, HOME: dir, KBDD_NO_RELOAD: "1" }));
});

test.afterAll(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const post = (page: Page, said: object) => page.request.post(`${origin}/bases`, { data: said });

/* To a folder the way a person gets there: down from the home directory, one
   step at a time. The page has no field to type a path into, on purpose — a base
   is connected once, and above home there is nothing a person is looking for. */
const walkTo = async (page: Page, target: string) => {
  await expect(page.locator("#where")).toHaveText("~");
  let here = "~";
  for (const name of path.relative(dir, target).split("/").filter(Boolean)){
    here += `/${name}`;
    /* Waiting for the list to be the new folder's before the next click: it is
       redrawn from the server's answer, and clicking into the old one lands
       nowhere. */
    await page.locator("#folders .walk").filter({ hasText: new RegExp(`^${name}$`) }).click();
    await expect(page.locator("#where")).toHaveText(here);
  }
};

test("the way in lists what is connected and walks the disk", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(`${origin}/`);
  /* By row, not by count: the tests in this file share one server, and what is
     connected depends on which of them has already run. */
  const row = (name: string) => page.locator("#bases .base").filter({ has: page.locator(`.name:text-is("${name}")`) });
  await expect(row("left")).toHaveCount(1);
  /* By name rather than by count: three buttons and two lifetimes between them.
     Close changes what is up in this process, Disconnect changes the file,
     and Knowledge (`connection_screen.knowledge`) opens what the project itself declares. */
  await expect(row("left").locator(".acts button"))
    .toHaveText([word("connection_screen.close"), word("connection_screen.disconnect"), new RegExp("^" + word("connection_screen.knowledge", { n: "\\d+" }))]);
  expect(errors).toEqual([]);

  /* The connections base is not among them. It comes with the tool and holds the
     registry — it is what the list is made of, not an item in it (ADR-0006). */
  await expect(row("registry")).toHaveCount(0);
  await expect(page.locator("#bases .base")).toHaveCount(
    (await (await page.request.get(`${origin}/bases`)).json()).bases.length - 1);
  /* And what it draws is offered from the bar, since its own row is gone — one
     link, because there is one atlas (ADR-0006), not one per row. */
  await expect(page.locator("#nav a[href='/atlas']")).toHaveCount(1);
  await expect(page.locator("#bases a.atlas")).toHaveCount(0);

  /* The page has no directory picker — File System Access is not in every
     browser — so the walk is the server's and this shows what it says. */
  await page.fill("#name", "");
  const found = await page.request.get(`${origin}/folders?at=${encodeURIComponent(dir)}`);
  const said: Folders = await found.json();
  /* Folders only, and exactly these: a base is a folder, and a list with files
     in it is a list to hunt through. */
  expect(said.entries.map((e) => e.name).sort())
    .toEqual(["aside", "blank", "left", "plain", "registry"]);
  expect(said.entries.find((e) => e.name === "aside")!.base).toBe(true);
  expect(said.entries.find((e) => e.name === "plain")!.base).toBe(false);
  /* Nothing above: this folder is the ceiling, which the walk's own test covers. */
  expect(said.parent).toBe(null);
});

/* Above the home directory lie /etc and everybody else's files, and a person
   looking for a project of theirs has no business being walked through them. */
/* A base's name is the way into it, and it is not drawn in the browser's own link
   blue, underlined — a colour from outside the palette, and in the dark theme
   one that sinks into the background. In both themes it is the page's ink; the
   accent is what it turns under the pointer. And a link nobody wrote a rule for
   falls to the accent rather than to the browser. */
test("links on the way in are drawn in the page's colours, in both themes", async ({ page }) => {
  await page.goto(`${origin}/`);
  const name = page.locator("#bases .base a.name").first();
  await expect(name).toHaveCount(1);
  const token = (v: string) => page.evaluate((v) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = `var(${v})`;
    const c = getComputedStyle(probe).color; probe.remove(); return c;
  }, v);
  const colour = (l: Locator) => l.evaluate((a) => getComputedStyle(a).color);
  for (const scheme of ["light", "dark"] as const){
    await page.emulateMedia({ colorScheme: scheme });
    await page.mouse.move(0, 0);
    expect(await colour(name)).toBe(await token("--ink"));
    expect(await name.evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe("none");
    await name.hover();
    expect(await colour(name)).toBe(await token("--accent"));
    /* Reached by the keyboard, it says so with the page's ring, not the
       browser's outline. */
    await name.focus();
    expect(await name.evaluate((a) => a.matches(":focus-visible"))).toBe(true);
    expect(await name.evaluate((a) => getComputedStyle(a).boxShadow)).not.toBe("none");
    expect(await name.evaluate((a) => getComputedStyle(a).outlineStyle)).toBe("none");
    await name.blur();

    await page.locator("#connection-screen").evaluate((box) => {
      const a = box.appendChild(document.createElement("a"));
      a.href = "#nowhere"; a.textContent = "x"; a.id = "bare";
    });
    expect(await colour(page.locator("#bare"))).toBe(await token("--accent"));
    await page.locator("#bare").evaluate((a) => a.remove());
  }
});

/* A path is set in the palette's monospace. With no family of its own `code`
   falls to the browser's, which on a Mac is Courier — beside the ui face it
   reads as a typewriter. The rule is a floor, so a code span in a note is the
   same face. */
test("a base's path is set in the palette's monospace", async ({ page }) => {
  await page.goto(`${origin}/`);
  const path = page.locator("#bases .base code").first();
  await expect(path).toHaveCount(1);
  const mono = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.fontFamily = "var(--font-mono)";
    const f = getComputedStyle(probe).fontFamily; probe.remove(); return f;
  });
  expect(await path.evaluate((c) => getComputedStyle(c).fontFamily)).toBe(mono);
});

test("the walk starts at home, writes it as ~, and does not go above it",
  async ({ page }) => {
  await page.goto(`${origin}/`);
  await expect(page.locator("#where")).toHaveText("~");
  /* No way up is offered from the ceiling. */
  await expect(page.locator("#folders .walk").filter({ hasText: /^\.\.$/ })).toHaveCount(0);

  await walkTo(page, at("left"));
  await expect(page.locator("#where")).toHaveText("~/left");
  /* And from a folder below it, the way up is there. */
  await expect(page.locator("#folders .walk").filter({ hasText: /^\.\.$/ })).toHaveCount(1);

  /* Asked for somewhere above it outright, the answer comes back at the ceiling
     rather than as a refusal: the address bar is not where this is decided. */
  const above = await (await page.request.get(
    `${origin}/folders?at=${encodeURIComponent(path.dirname(dir))}`)).json();
  expect(above.at).toBe(dir);
  expect(above.parent).toBe(null);
  expect(above.ceiling).toBe(dir);
});

/* The roots are written the same way, because they are the same paths. */
test("a connected base says where it is from the home directory", async ({ page }) => {
  await page.goto(`${origin}/`);
  const shown = await page.locator("#bases .base code").allTextContents();
  expect(shown.length).toBeGreaterThan(0);
  for (const where of shown) expect(where.startsWith("~/")).toBe(true);
});

/* The way in is a document, and a document scrolls.
 *
 * No `overflow:hidden` on the body, although the map wants no scroll — there
 * the canvas is the window and a page that scrolled under it would be a second
 * pan. On the body the property propagates to the viewport, so on this screen
 * it would take away the wheel, the finger and the scrollbar at once, and the
 * list of bases would simply end at the bottom edge. `reset.css` says why.
 *
 * The window is short on purpose: `#folders` is measured in `vh`, so the screen
 * grows with the window and a tall one hides the defect. The wheel stands for
 * every gesture — one declaration takes them all away, and a synthetic touch
 * event scrolls nothing, so a swipe here would test the harness. */
test("the way in scrolls when it is taller than the window", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await page.goto(`${origin}/`);
  await expect(page.locator("#bases .base").first()).toBeVisible();
  await expect(page.locator("#folders .folder").first()).toBeVisible();

  const size = await page.evaluate(() => ({
    content: document.scrollingElement!.scrollHeight,
    window: document.scrollingElement!.clientHeight,
  }));
  /* Said out loud: with the screen fitting the window there is nothing to scroll
     and the rest of this test would pass on a page nailed to the viewport. */
  expect(size.content).toBeGreaterThan(size.window);

  await page.mouse.move(180, 300);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop))
    .toBeGreaterThan(0);
});

/* The same screen under a finger, where one scroller is the most there can be.
 *
 * `#folders` has a ceiling in `vh`. On a mouse that is a frame to step the walk
 * through — the list is redrawn whole at every step, and a frame that stays put
 * is what makes the walk readable. On a phone the same ceiling hands half the
 * screen to something that is not the page, and it sits between the top and the
 * buttons that do the connecting: a finger landing in it moves the list. So on a
 * coarse pointer the ceiling comes off and the page is the only thing that
 * moves. The walk loses its steady frame there, which is the price. */
test.describe("under a finger", () => {
  test.use({ viewport: { width: 360, height: 560 }, isMobile: true, hasTouch: true });

  test("the folder walk is not a scroller of its own", async ({ page }) => {
    await page.goto(`${origin}/`);
    await walkTo(page, at("plain"));
    await expect(page.locator("#folders .folder").nth(9)).toBeVisible();

    const said = await page.evaluate(() => {
      const el = document.getElementById("folders")!;
      return {
        coarse: matchMedia("(pointer:coarse)").matches,
        height: Math.round(el.getBoundingClientRect().height),
        scrolls: el.scrollHeight > el.clientHeight,
        window: document.scrollingElement!.clientHeight,
      };
    });
    expect(said.coarse).toBe(true);
    /* Longer than the whole screen, which is stronger than «longer than the
       ceiling» and does not turn on a rounded pixel: no ceiling written in `vh`
       reaches a hundred of them, so this is the case the ceiling is for. */
    expect(said.height).toBeGreaterThan(said.window);
    expect(said.scrolls).toBe(false);
  });
});

test("«Создать» writes into the tool's place only, and the base assembles from it", async ({ page }) => {
  await page.goto(`${origin}/`);
  const answer = await post(page, { do: "create", path: at("blank"), name: "blank", language: "en" });
  expect(answer.status()).toBe(200);

  /* Nothing outside the tool's own place: the project's root belongs to the
     project. Inside it, what the base knows about itself and an ignore
     rule for the pages built from it — so a `git init` here does not begin by
     committing half a megabyte of derived HTML (ADR-0001). The first note is
     written by hand, because the rule that notes are hand-written does not soften
     for a new base. */
  expect(readdirSync(at("blank"))).toEqual([KBDD]);
  expect(readdirSync(at("blank", KBDD)).sort()).toEqual([".gitignore", "data"]);
  expect(readdirSync(at("blank", DATA))).toEqual(["base.yaml"]);
  expect(readFileSync(at("blank", `${KBDD}/.gitignore`), "utf8")).toContain("/kb.html");

  /* And it assembles: the map of a base with no notes in it is empty, not
     broken. */
  await page.goto(`${origin}/blank`);
  await expect(page.locator("#brand")).toContainText("blank");
  expect(await page.evaluate(() => window.__kbdd.DATA.notes.length)).toBe(0);
});

/* The screen starts in the language the connections base declares, written into
   `<html lang>` by the server; the person's kept choice is the page's to apply.
   Read from the served page itself, so it holds in both projects. */
test("the screen opens in the language the connections base declares", async () => {
  const work = scratch();
  makeBase(path.join(work, "russian-registry"), { notes: { "README.md": "# Реестр\n" } });
  const file = path.join(work, "russian-registry", BASE_FILE);
  writeFileSync(file, `language: ru\n${readFileSync(file, "utf8")}`, "utf8");
  const own = await serve(path.join(work, "russian-registry"), PORT.connect + 50 + test.info().workerIndex, work,
                          { KBDD_HOME: scratch(), KBDD_NO_RELOAD: "1" });
  try {
    const html = await (await (await request.newContext()).get(`${own.origin}/`)).text();
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain(`<title>${sayer("ru")("connection_screen.bases")}</title>`);
  } finally { own.server.kill(); }
});

/* The connections base is read at each request, so a hand edit shows on a
   reload; an edit that leaves it unreadable must still leave a screen. The
   server refuses to start on such a file, so it is broken under a running
   one: the screen, Russian a moment ago, speaks English rather than failing. */
test("a connections base that cannot be read leaves an English screen", async () => {
  const work = scratch();
  const root = makeBase(path.join(work, "registry"), { notes: { "README.md": "# Реестр\n" } });
  const file = path.join(root, BASE_FILE);
  writeFileSync(file, `language: ru\n${readFileSync(file, "utf8")}`, "utf8");
  const own = await serve(root, PORT.connect + 70 + test.info().workerIndex, work,
                          { KBDD_HOME: scratch(), KBDD_NO_RELOAD: "1" });
  try {
    const screen = async () => (await (await request.newContext()).get(`${own.origin}/`));
    expect(await (await screen()).text()).toContain('<html lang="ru">');
    writeFileSync(file, "language: ru\nname: [\n", "utf8");
    const answer = await screen();
    expect(answer.status()).toBe(200);
    expect(await answer.text()).toContain('<html lang="en">');
  } finally { own.server.kill(); }
});

/* The screen's fallback chain: a kept choice that is not a language is
   ignored, and the connections base's declaration (or English, when it declares
   none) is what the screen opens in. The kept key is set to "de" in both
   projects, since the `ru` project answers "ru" only for a key nobody set. */
for (const [declares, expected] of [["ru", "ru"], [null, "en"]] as const){
  test(`a kept choice that is not a language is ignored: the registry declaring ${declares ?? "nothing"} opens in ${expected}`,
    async ({ page }) => {
    const work = scratch();
    const root = path.join(work, "registry");
    makeBase(root, { notes: { "README.md": "# Реестр\n" } });
    if (declares){
      const file = path.join(root, BASE_FILE);
      writeFileSync(file, `language: ${declares}\n${readFileSync(file, "utf8")}`, "utf8");
    }
    const own = await serve(root, PORT.connect + 60 + test.info().workerIndex, work,
                            { KBDD_HOME: scratch(), KBDD_NO_RELOAD: "1" });
    try {
      await page.addInitScript(() => localStorage.setItem("kbdd:lang:connections", "de"));
      await page.goto(`${own.origin}/`);
      expect(await page.evaluate(() => document.documentElement.lang)).toBe(expected);
      await expect(page.locator("#held h2")).toHaveText(sayer(expected)("connection_screen.bases"));
    } finally { own.server.kill(); }
  });
}

/* A base made from the screen declares the language the screen shows when it is
   made: creating it is the person's declaration, not a person's switch. Through
   the controls, as a person does it. */
test("a base created from the screen declares the language the screen shows", async ({ page }) => {
  await page.goto(`${origin}/`);
  const shown = await page.evaluate(() => document.documentElement.lang);
  expect(shown).toBe(lang());
  await walkTo(page, at("plain", "sub-01"));
  await page.fill("#name", "spoken");
  await page.click("#btn-create");
  await expect(page.locator("#say")).toHaveText(word("connection_screen.done_create"));
  expect(readFileSync(at("plain", "sub-01", BASE_FILE), "utf8")).toContain(`\nlanguage: ${lang()}\n`);

  /* After the switch it is the other language, and the screen says so. */
  const to = lang() === "en" ? "ru" : "en";
  await page.goto(`${origin}/`);
  await page.locator("#btn-lang").click();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe(to);
  await walkTo(page, at("plain", "sub-02"));
  await page.fill("#name", "switched");
  await page.click("#btn-create");
  await expect(page.locator("#say")).not.toHaveText("");
  expect(readFileSync(at("plain", "sub-02", BASE_FILE), "utf8")).toContain(`\nlanguage: ${to}\n`);
});

test("a language the screen does not know is refused as the language of a new base", async ({ page }) => {
  await page.goto(`${origin}/`);
  const said = await post(page, { do: "create", path: at("plain", "sub-03"), name: "nolang", language: "de" });
  expect(said.status()).toBe(400);
  expect(await said.text()).toContain("en, ru");
  expect(existsSync(at("plain", "sub-03", KBDD))).toBe(false);
});

test("the screen's switch keeps the choice under its own key and opens in it", async ({ page }) => {
  /* The brand's own text, without the count the screen puts beside it: the
     server writes it in the registry's language, and the page has to say it
     again in the person's. */
  const brand = () => page.evaluate(() => document.getElementById("brand")!.firstChild!.textContent);
  await page.goto(`${origin}/`);
  const from = lang(), to = from === "en" ? "ru" : "en";
  await expect(page.locator("#btn-lang")).toHaveText(to.toUpperCase());
  await expect(page.locator("#held h2")).toHaveText(word("connection_screen.bases"));
  expect(await brand()).toBe(word("connection_screen.bases"));
  await page.locator("#btn-lang").click();
  await expect(page.locator("#held h2")).toHaveText(sayer(to)("connection_screen.bases"));
  await expect(page).toHaveTitle(sayer(to)("connection_screen.bases"));
  expect(await brand()).toBe(sayer(to)("connection_screen.bases"));
  expect(await page.evaluate(() => localStorage.getItem("kbdd:lang:connections"))).toBe(to);
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe(to);
  await expect(page.locator("#add h2")).toHaveText(sayer(to)("connection_screen.add_base"));
  /* Put back, so the next test opens as its project does. */
  await page.locator("#btn-lang").click();
  expect(await page.evaluate(() => localStorage.getItem("kbdd:lang:connections"))).toBe(from);
});

test("«Подключить» adds a line and leaves the rest of the file alone",
  async ({ page }) => {
  const before = registry();
  await page.goto(`${origin}/`);
  const answer = await post(page, { do: "connect", path: at("aside"), name: "aside" });
  expect(answer.status()).toBe(200);

  const after = registry();
  /* The registry is hand-written and full of comments, and a YAML round trip
     eats them. One line goes in; nothing else moves. */
  expect(after.split("\n").filter((l) => !l.includes("aside:")).join("\n")).toBe(before);
  expect(after).toContain("  aside: ../aside");

  await page.goto(`${origin}/aside`);
  await expect(page.locator("#brand")).toContainText("Сбоку");
});

test("a folder that is not a base is not connected, and the refusal says why",
  async ({ page }) => {
  const before = registry();
  await page.goto(`${origin}/`);
  const answer = await post(page, { do: "connect", path: at("plain"), name: "plain" });
  expect(answer.status()).toBe(400);
  expect(await answer.text()).toContain(`no ${BASE_FILE} in it`);
  expect(registry()).toBe(before);

  /* The name is checked before anything is written, too: a base called `https`
     would swallow every external link in the corpus. */
  const scheme = await post(page, { do: "connect", path: at("left"), name: "https" });
  expect(scheme.status()).toBe(400);
  expect(await scheme.text()).toContain("URL scheme");
  expect(registry()).toBe(before);
});

test("closing and opening a base change the process and no file", async ({ page }) => {
  const before = registry();
  await page.goto(`${origin}/`);

  await post(page, { do: "close", name: "left" });
  expect(registry()).toBe(before);
  expect(existsSync(at("left", ".kbdd/data/base.yaml"))).toBe(true);
  expect((await page.request.get(`${origin}/left`)).status()).toBe(404);
  /* Closed is a state you can see: an atlas that went on drawing the base would
     make closing mean nothing. */
  await page.goto(`${origin}/atlas`);
  expect(await page.evaluate(() => window.__kbdd.DATA.notes.some((n) => (n as AtlasNote).base === "left")))
    .toBe(false);

  await page.goto(`${origin}/`);
  await expect(page.locator("#bases .base.down .name")).toHaveText("left");

  await post(page, { do: "open", name: "left" });
  expect((await page.request.get(`${origin}/left`)).status()).toBe(200);
  expect(registry()).toBe(before);
});

test("the connections base is always open", async ({ page }) => {
  await page.goto(`${origin}/`);
  for (const said of [{ do: "close", name: "registry" },
                      { do: "disconnect", name: "registry" }]){
    const answer = await post(page, said);
    expect(answer.status()).toBe(400);
    expect(await answer.text()).toContain("always open");
  }
  expect((await page.request.get(`${origin}/registry`)).status()).toBe(200);
});

/* Disconnecting takes the line out and leaves everything on disk. Deleting a
   base is not this and is not offered anywhere. */
test("«Отключить» takes the base out of the registry and leaves its files",
  async ({ page }) => {
  await page.goto(`${origin}/`);
  await post(page, { do: "connect", path: at("aside"), name: "later" });
  expect(registry()).toContain("later: ../aside");

  const answer = await post(page, { do: "disconnect", name: "later" });
  expect(answer.status()).toBe(200);
  expect(registry()).not.toContain("later:");
  expect(readFileSync(at("aside", "README.md"), "utf8")).toBe("# Сбоку\n");
  expect((await page.request.get(`${origin}/later`)).status()).toBe(404);
});

/* The connections base comes with the tool. It is not a project of the person's
   and cannot be: its content is claims about pairs of projects, and its `bases:`
   is the list of what is connected on this machine (ADR-0006). So the tool makes
   it, on a machine that has none, and it is not in the list it holds. */
test("the tool makes the connections base on a machine that has none",
  async ({ page }) => {
  const machine = scratch();
  const own = await serve(null, PORT.own + test.info().workerIndex, ROOT, { KBDD_HOME: machine });
  try {
    expect(existsSync(path.join(machine, "connections", BASE_FILE))).toBe(true);
    const said: Roster = await (await (await request.newContext()).get(`${own.origin}/bases`)).json();
    /* The registry itself, and nothing else: a machine that just met the tool has
       no projects connected yet. */
    expect(said.bases.map((b) => b.name)).toEqual(["connections"]);
    expect(said.bases[0].fixed).toBe(true);
    expect(said.registry).toBe("connections");

    /* And it says what it made and what keeping it is worth — once, in the run
       that made it, where somebody is certainly looking (ADR-0006). */
    expect(own.told.out).toContain("git init");

    /* The screen says it too, because a recommendation without an address is no
       use. A recommendation and not a requirement: nothing fails, nothing blinks,
       and the tool never starts a repository in somebody's home directory. */
    await page.goto(own.origin);
    await expect(page.locator("#machine")).toContainText("git");
    await expect(page.locator("#machine"))
      .toHaveText(word("connection_screen.registry_unversioned", { where: tilde(said.machine, said.home) }));

    /* Kept, it stops recommending. */
    mkdirSync(path.join(machine, ".git"), { recursive: true });
    await page.reload();
    await expect(page.locator("#machine"))
      .toHaveText(word("connection_screen.registry_versioned", { where: tilde(said.machine, said.home) }));
  } finally { own.server.kill(); }
});

/* And the registry names what is connected by absolute path, because that is what
   a list of paths on one machine looks like. A project's own `bases:` still
   refuses one — there the path describes a checkout somebody else will have too
   (ADR-0007, ADR-0006). The rule follows the place, not a flag: a base in the
   machine's own folder reads by it and every other base does not. */
test("the registry names what is connected by its path on this machine", async () => {
  const machine = scratch();
  const work = scratch();
  makeBase(path.join(work, "far"), { notes: { "README.md": "# Далеко\n" } });
  makeBase(path.join(machine, "connections"), {
    bases: { far: path.join(work, "far") },
    notes: { "README.md": "# Связи\n" },
  });

  /* The ceiling is the folder the bases sit in: the server connects only a folder
     its walk reaches, and a scratch folder is not under the home directory. */
  const own = await serve(null, PORT.far + test.info().workerIndex, ROOT, { KBDD_HOME: machine, KBDD_CEILING: work });
  try {
    const said: Roster = await (await (await request.newContext()).get(`${own.origin}/bases`)).json();
    expect(said.bases.map((b) => b.name).sort()).toEqual(["connections", "far"]);
    expect(said.bases.find((b) => b.name === "far")!.root).toBe(path.join(work, "far"));

    /* And the atlas reads it, which is where an absolute path is most easily got
       wrong: joined onto the registry's root it becomes a path that is neither. */
    const atlas = await (await request.newContext()).get(`${own.origin}/atlas`);
    expect(atlas.status()).toBe(200);
    expect(await atlas.text()).toContain("Далеко");

    /* Connecting another one edits that same registry, which means reading it
       first — and reading it by a project's rule refuses the very file it is
       about to edit. That breaks connecting and disconnecting outright, with a
       message about a neighbour nobody touched. */
    makeBase(path.join(work, "near"), { notes: { "README.md": "# Рядом\n" } });
    const talk = await request.newContext();
    const added = await talk.post(`${own.origin}/bases`, {
      data: { do: "connect", path: path.join(work, "near"), name: "near" } });
    expect([added.status(), await added.text()]).toEqual([200, expect.any(String)]);

    const file = readFileSync(path.join(machine, "connections", BASE_FILE), "utf8");
    /* Named by its path on this machine, absolutely: that is what the registry is
       a list of (ADR-0006). */
    expect(file).toContain(`near: ${path.join(work, "near")}`);

    const gone = await talk.post(`${own.origin}/bases`, { data: { do: "disconnect", name: "near" } });
    expect(gone.status()).toBe(200);
    expect(readFileSync(path.join(machine, "connections", BASE_FILE), "utf8")).not.toContain("near:");
  } finally { own.server.kill(); }
});

/* The name a base gives itself, offered in place of the folder it sits in. The
   tool's own corpus is the case that names this: its folder is `kb`, which says
   nothing about what is in it (ADR-0001). */
test("the screen offers the name a base gives itself", async ({ page }) => {
  await page.goto(`${origin}/`);
  await post(page, { do: "create", path: at("named"), name: "own-name", language: "en" });

  await page.goto(`${origin}/`);
  const found = await (await page.request.get(
    `${origin}/folders?at=${encodeURIComponent(at("named"))}`)).json();
  expect(found.named).toBe("own-name");
  /* Not the folder it sits in, which is the whole point. */
  expect(found.named).not.toBe("named");

  /* And a folder that is no base offers its own name, which is what a base made
     there would be called. */
  const plain = await (await page.request.get(
    `${origin}/folders?at=${encodeURIComponent(at("plain"))}`)).json();
  expect(plain.named).toBe(null);
});

/* `.kbdd/` is the whole of what makes a folder a project the tool can open, so
   it is also the whole of what makes creating one refuse — asked of the folder
   and not of the config inside it. */
test("creating a base on top of an existing .kbdd/ is refused, and leaves nothing",
  async ({ page }) => {
  await page.goto(`${origin}/`);
  const answer = await post(page, { do: "create", path: at("left"), name: "again", language: "en" });
  expect(answer.status()).toBe(400);
  expect(await answer.text()).toContain("Connect it instead");

  /* And the case the folder-and-not-the-config distinction is for: a `.kbdd/`
     with nothing in it yet. Asked of the config, this passes and the tool writes
     into somebody else's folder. */
  mkdirSync(at("half", KBDD), { recursive: true });
  const half = await post(page, { do: "create", path: at("half"), name: "half", language: "en" });
  expect([half.status(), await half.text()]).toEqual([400, expect.stringContaining("Connect it instead")]);
  expect(existsSync(at("half", BASE_FILE))).toBe(false);

  /* And a refusal from the registry leaves no folder behind either: the line is
     made before anything is written. `https` is refused as a name, so the
     registry says no after the folder would have been made. */
  const before = registry();
  const scheme = await post(page, { do: "create", path: at("fresh-one"), name: "https", language: "en" });
  expect(scheme.status()).toBe(400);
  expect(existsSync(at("fresh-one", KBDD))).toBe(false);
  expect(registry()).toBe(before);
});

test("connecting from the screen itself reaches the file", async ({ page }) => {
  await page.goto(`${origin}/`);
  /* Through the controls, not through the endpoint: the walk, the name and the
     button are what a person actually touches. */
  await walkTo(page, at("left"));
  await expect(page.locator("#where")).toHaveText("~/left");
  await page.fill("#name", "twice");
  await page.click("#btn-connect");
  await expect(page.locator("#say")).toHaveText(word("connection_screen.done_connect"));
  expect(registry()).toContain("twice: ../left");
  await expect(page.locator('#bases a[href="/twice"]')).toHaveCount(1);
});

/* A base a tool ships is connected read-only from the same controls, and the
   list says which bases this machine only reads (ADR-0012). */
test("connecting read-only from the screen marks the line and the row", async ({ page }) => {
  await page.goto(`${origin}/`);
  await walkTo(page, at("plain", "shipped"));
  await page.fill("#name", "shipped");
  await page.check("#read-only");
  /* A base made here is made to be written, so Create waits while it is on. */
  await expect(page.locator("#btn-create")).toBeDisabled();
  await page.click("#btn-connect");
  await expect(page.locator("#say")).toHaveText(word("connection_screen.done_connect"));
  expect(registry()).toMatch(/read-only:\n {2}- shipped\n/);

  const row = (name: string) => page.locator("#bases .base").filter({ has: page.locator(`.name:text-is("${name}")`) });
  await expect(row("shipped").locator(".ro")).toHaveText(word("connection_screen.read_only"));
  await expect(row("shipped").locator(".ro")).toHaveAttribute("title", word("connection_screen.read_only_title"));
  /* A writable base wears no mark. */
  await expect(row("left")).toHaveCount(1);
  await expect(row("left").locator(".ro")).toHaveCount(0);
});

/* Each part of the way in behind its own error boundary: a list the
   Bases part (`connection_screen.bases`) cannot draw says so in its own place and on the
   screen's line, and the Add part (`connection_screen.add_base`) still walks the disk. Broken by the network rather than by a
   door left in the code: a roster without paths is what a server diverging from
   the screen's types would send. */
test("a part of the way in that fails to draw says so, and the other part walks", async ({ page }) => {
  await page.route(`${origin}/bases`, async (route) => {
    const real: Roster = await (await route.fetch()).json();
    await route.fulfill({ json: { ...real, bases: real.bases.map(({ root, ...rest }) => rest) } });
  });
  await page.goto(`${origin}/`);
  await expect(page.locator("#held .region-refused")).toContainText(word("region.refused", { part: word("connection_screen.bases"), why: "" }));
  await expect(page.locator("#say")).toContainText(word("region.refused", { part: word("connection_screen.bases"), why: "" }));
  await expect(page.locator("#say")).toHaveClass(/bad/);
  await walkTo(page, at("plain"));
});

/* And a part that failed is not failed for the screen's life: it is drawn
   again when what it reads comes again. The list comes again after
   an action, and the one action left on a screen whose Bases part failed is
   in the Add part. Below `plain`, because the top of this scratch is a list
   another test spells out by name. */
test("a part that failed is drawn again when the list it reads comes again", async ({ page }) => {
  let broken = false;
  /* The first list lacks what all three parts that read the list draw. */
  await page.route(`${origin}/bases`, async (route) => {
    if (broken || route.request().method() !== "GET") return route.continue();
    broken = true;
    const { bases, machine, ...rest }: Roster = await (await route.fetch()).json();
    await route.fulfill({ json: rest });
  });
  await page.goto(`${origin}/`);
  const refusal = (name: string) => page.locator(".region-refused")
    .filter({ hasText: word("region.refused", { part: name, why: "" }) });
  const parts = [word("connection_screen.bases"), word("part.registry"), word("part.counter")];
  for (const name of parts) await expect(refusal(name)).toHaveCount(1);
  await walkTo(page, at("plain", "sub-00"));
  await page.fill("#name", "revived");
  await page.click("#btn-create");
  await expect(page.locator("#say")).toHaveText(word("connection_screen.done_create"));
  for (const name of parts) await expect(refusal(name)).toHaveCount(0);
  await expect(page.locator('#bases a[href="/revived"]')).toHaveCount(1);
  /* The registry line is whole again: the sentence the server's list makes. */
  const now: Roster = await (await page.request.get(`${origin}/bases`)).json();
  await expect(page.locator("#machine")).toHaveText(word(
    now.versioned ? "connection_screen.registry_versioned" : "connection_screen.registry_unversioned",
    { where: tilde(now.machine, now.home) }));
});

/* Until the walk has answered there is no folder, and the buttons that act on
   one say so by being unable to be pressed. Pressable, they would do nothing:
   the store refuses to send a folder it does not have, and says so to nobody. */
test("the buttons wait for a folder to act on", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route((url) => url.pathname === "/folders", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${origin}/`);
  /* The list is in, so what is missing is the folder and nothing else. */
  await expect(page.locator("#bases .base").first()).toBeVisible();
  await expect(page.locator("#btn-connect")).toBeDisabled();
  await expect(page.locator("#btn-create")).toBeDisabled();
  release();
  await expect(page.locator("#where")).toHaveText("~");
  await expect(page.locator("#btn-connect")).toBeEnabled();
  await expect(page.locator("#btn-create")).toBeEnabled();
});

/* The way to the atlas comes with the list of what it would show. Drawn at
   once, it would stand in the bar over an empty screen for as long as the list
   takes. The theme's switch does not wait: it acts on the page, not on anything
   the list says. */
test("the way to the atlas is offered once the list is in", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`${origin}/bases`, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${origin}/`);
  await expect(page.locator("#btn-theme")).toBeVisible();
  await expect(page.locator("#nav a")).toHaveCount(0);
  release();
  await expect(page.locator("#nav a[href='/atlas']")).toHaveCount(1);
});

/* The name field is held by a store, and a field held that way is known to put
   the caret at the end when the store answers a keystroke late. Typed in the
   middle, it stays where it was typed. */
test("typing in the middle of the name leaves the caret where it was", async ({ page }) => {
  await page.goto(`${origin}/`);
  await expect(page.locator("#where")).toHaveText("~");
  await page.fill("#name", "abcd");
  await page.locator("#name").press("Home");
  await page.locator("#name").press("ArrowRight");
  await page.locator("#name").press("ArrowRight");
  await page.locator("#name").pressSequentially("XY");
  await expect(page.locator("#name")).toHaveValue("abXYcd");
});

/* The screen's own pieces stand behind boundaries as well. The
   count in the bar and the line about the machine read the roster outside the
   parts, and a roster that lacks what they read would take the whole root down:
   the screen would go blank, and the line that would say why with it. */
for (const [what, drop, name] of [["the machine's place", "machine", "part.registry"],
                                  ["the list of bases", "bases", "part.counter"]] as const){
  test(`a roster without ${what} leaves the screen standing and says so`, async ({ page }) => {
    await page.route(`${origin}/bases`, async (route) => {
      const real = await (await route.fetch()).json();
      delete real[drop];
      await route.fulfill({ json: real });
    });
    await page.goto(`${origin}/`);
    await expect(page.locator(".region-refused").filter({ hasText: word("region.refused", { part: word(name), why: "" }) }))
      .toHaveCount(1);
    await walkTo(page, at("plain"));
  });
}
