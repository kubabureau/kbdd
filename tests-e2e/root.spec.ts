/* The page's root in a browser: the switch between planes, and what a plane
   that fails to stand leaves behind. */
import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { scripts } from "../shell/assemble.ts";
import { ROOT, errorsOf, makeBase, scratch } from "./helpers.ts";

/* The page's root seen alone. Built here, from the root, the host and
   planes made for the test, through the same bundler call the artefacts go
   through: a plane that throws cannot be put into an artefact without a door
   left open for it in the bundle, and a door left open is a door. */
const ENTRY = (root: string) => `
import { createHost } from ${JSON.stringify(path.join(root, "templates/page/host.ts"))};
import { mountRoot } from ${JSON.stringify(path.join(root, "templates/page/root.tsx"))};
import { lend } from ${JSON.stringify(path.join(root, "templates/page/lend.ts"))};
const el = (id) => document.getElementById(id);
const payload = { version: 3, id: "h", title: "h", language: "en", generated: "-", groups: {},
  types: { known: null, default: null }, bases: {}, semantic: [], graphs: {},
  layout: { path: "l.json", nodes: {} }, notes: [] };
const host = createHost(payload, { toolbar: el("plane-tools"), corner: el("corner"), status: el("status"),
  bar: el("bar"), panels: [] });
/* As boot does: the person's kept choice, which the ru project makes. */
const kept = localStorage.getItem("kbdd:lang:" + host.payload.id);
if (kept === "ru" || kept === "en") host.setLang(kept);
const log = window.log = [];
const models = window.models = [];
const plane = (id, label, mount) => ({ id, label: () => label, hint: () => "подсказка " + id,
  project: () => { log.push("project " + id); return { id }; }, mount });
const fine = plane("fine", "Целая", (slot) => {
  log.push("up fine"); slot.textContent = "целая";
  return { unmount(){ log.push("down fine"); slot.textContent = ""; } };
});
const broken = plane("broken", "Сломанная", () => { throw new Error("нарочно"); });
const other = plane("other", "Другая", (slot, model) => {
  log.push("up other"); models.push(model); slot.textContent = "другая";
  return { unmount(){ log.push("down other"); slot.textContent = ""; } };
});
/* Lends a name the page holds, as boot's test hook has it. */
const clashing = plane("clashing", "Чужое имя", (slot) => {
  log.push("up clashing"); slot.textContent = "чужое";
  return { unmount(){ log.push("down clashing"); slot.textContent = ""; }, debug: { plane: "мой" } };
});
const planes = location.search.includes("one") ? [fine]
  : location.search.includes("clash") ? [fine, clashing] : [fine, broken, other];
/* The page's half of the test hook, lent into as boot lends into it. */
const exposed = window.exposed = { plane: "страницы" };
let lent = [];
window.planes = mountRoot(el("root"), { planes, host, slot: el("plane"), switcher: el("planes"),
  hint: el("hint"), first: planes[0].id, idle: () => "тихо",
  stood: (id, mounted) => { window.stood = id; lent = lend(exposed, lent, mounted.debug); } });
`;

let PAGE: string;
test.beforeAll(async () => {
  const dir = scratch();
  fs.writeFileSync(path.join(dir, "entry.ts"), ENTRY(ROOT));
  const js = await scripts("entry", dir);
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><meta charset=\"utf-8\">"
    + "<div id=\"bar\"><span id=\"planes\"></span><span id=\"plane-tools\"></span></div>"
    + "<div id=\"plane\"></div><div id=\"status\"></div><div id=\"hint\"></div>"
    + "<div id=\"corner\"></div><div id=\"root\"></div>"
    + `<script>${js}</script>`);
  PAGE = "file://" + path.join(dir, "index.html");
});

const slot = (page: Page) => page.locator("#plane").textContent();
const button = (page: Page, label: string) => page.locator("#planes button", { hasText: label });

test("the switch offers every plane, and the first one stands", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(PAGE);
  await expect(page.locator("#planes button")).toHaveText(["Целая", "Сломанная", "Другая"]);
  expect(await slot(page)).toBe("целая");
  await expect(button(page, "Целая")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#hint")).toHaveText("подсказка fine");
  expect(await page.evaluate(() => window.stood)).toBe("fine");
  expect(errors).toEqual([]);
});

test("one plane draws no switch", async ({ page }) => {
  await page.goto(PAGE + "?one");
  await expect(page.locator("#planes button")).toHaveCount(0);
  expect(await slot(page)).toBe("целая");
});

test("a switch takes the plane down before the next stands, and is a visit", async ({ page }) => {
  await page.goto(PAGE);
  const entries = () => page.evaluate(() => history.length);
  const before = await entries();
  await button(page, "Другая").click();
  expect(await slot(page)).toBe("другая");
  expect(await page.evaluate(() => window.log)).toEqual(
    ["project fine", "up fine", "down fine", "project other", "up other"]);
  expect(new URL(page.url()).searchParams.get("plane")).toBe("other");
  await expect(page.locator("#hint")).toHaveText("подсказка other");
  await expect(button(page, "Другая")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Целая").click();
  expect(new URL(page.url()).searchParams.get("plane")).toBe(null);
  expect(await entries()).toBe(before + 2);
});

test("a plane shown again is handed the model it had, projected once", async ({ page }) => {
  await page.goto(PAGE);
  await button(page, "Другая").click();
  await button(page, "Целая").click();
  await button(page, "Другая").click();
  expect(await page.evaluate(() => window.log.filter((l) => l === "project other").length)).toBe(1);
  expect(await page.evaluate(() => window.models.length === 2 && window.models[0] === window.models[1])).toBe(true);
});

test("shown by the page rather than chosen, a plane is not a visit", async ({ page }) => {
  await page.goto(PAGE);
  await page.evaluate(() => window.planes.show("other"));
  expect(await slot(page)).toBe("другая");
  expect(await page.evaluate(() => window.planes.plane())).toBe("other");
  expect(new URL(page.url()).searchParams.get("plane")).toBe(null);
});

/* A plane that fails to stand says so and leaves the page
   working — the half-alive page, with a bar and no plane and keys that do
   nothing, says nothing at all. */
test("a plane that fails to stand says so, and the switch still works", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(PAGE);
  await button(page, "Сломанная").click();
  await expect(page.locator("#plane .plane-refused")).toHaveText(word("plane.refused", { label: "Сломанная", why: "нарочно" }));
  await expect(page.locator("#status")).toHaveText(word("plane.refused", { label: "Сломанная", why: "нарочно" }));
  /* Told like any plane that stands: the keys and the test hook follow the
     refusal, not the plane before it. */
  expect(await page.evaluate(() => window.stood)).toBe("broken");
  await button(page, "Целая").click();
  expect(await slot(page)).toBe("целая");
  await expect(page.locator("#plane .plane-refused")).toHaveCount(0);
  /* And the line stops saying it: a plane that stands now is not one that
     failed a moment ago. The status goes back to what the page says when
     nothing has happened. */
  await expect(page.locator("#status")).toHaveText("тихо");
  expect(errors.length).toBeGreaterThan(0);
  expect(errors.every((e) => e.includes("нарочно"))).toBe(true);
});

/* A plane the page refuses once it has stood — its share of the test hook
   names what the page holds — is a plane that failed to stand. Thrown inside
   the root's commit, past the root's own catch, the refusal would take the
   page's tree down with it: the switch gone, and the plane still up. */
test("a plane the page refuses after it stood is taken down, and the switch still works", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(PAGE + "?clash");
  await button(page, "Чужое имя").click();
  await expect(page.locator("#plane .plane-refused"))
    .toHaveText(word("plane.refused", { label: "Чужое имя", why: "a plane lends what the page holds: plane" }));
  expect(await page.evaluate(() => window.log)).toEqual(
    ["project fine", "up fine", "down fine", "project clashing", "up clashing", "down clashing"]);
  expect(await page.evaluate(() => window.exposed.plane)).toBe("страницы");
  await button(page, "Целая").click();
  expect(await slot(page)).toBe("целая");
  await expect(page.locator("#status")).toHaveText("тихо");
  expect(errors.every((e) => e.includes("a plane lends what the page holds"))).toBe(true);
});

/* The map that fails halfway through standing up: its buttons are in the
   toolbar, its picture in the corner, its listeners on the page — and the
   root's refusal empties only the slot. Left there, the next map to stand adds a
   second set of buttons beside the first. Made to fail where the page lends
   it something: the bar it asks how far down to fit, after it has drawn. */
const MAP_ENTRY = (root: string, data: unknown) => `
import { createHost } from ${JSON.stringify(path.join(root, "templates/page/host.ts"))};
import { mountRoot } from ${JSON.stringify(path.join(root, "templates/page/root.tsx"))};
import { mapPlane } from ${JSON.stringify(path.join(root, "templates/planes/map/mount.ts"))};
const el = (id) => document.getElementById(id);
window.failing = location.search.includes("fail");
const bar = { getBoundingClientRect(){
  if (window.failing) throw new Error("нарочно");
  return el("bar").getBoundingClientRect();
} };
const host = createHost(${JSON.stringify(data)}, { toolbar: el("plane-tools"), corner: el("corner"),
  status: el("status"), bar, panels: [] });
/* As boot does: the person's kept choice, which the ru project makes. */
const kept = localStorage.getItem("kbdd:lang:" + host.payload.id);
if (kept === "ru" || kept === "en") host.setLang(kept);
const other = { id: "other", label: () => "Другая", project: () => ({}),
  mount: (slot) => { slot.textContent = "другая"; return { unmount(){ slot.textContent = ""; } }; } };
const planes = [mapPlane(), other];
window.planes = mountRoot(el("root"), { planes, host, slot: el("plane"), switcher: el("planes"),
  hint: el("hint"), first: "map", idle: () => "тихо", stood: () => {} });
`;

test.describe("a map that fails halfway", () => {
  let MAP: string;
  test.beforeAll(async () => {
    const base = scratch();
    makeBase(base, { name: "half", notes: {
      "README.md": "# Корень\n\n[Альфа](a.md)\n",
      "a.md": "---\ntype: note\n---\n\n# Альфа\n",
    } });
    execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", base], { stdio: "ignore" });
    const html = fs.readFileSync(path.join(base, ".kbdd/kb.html"), "utf8");
    const data = JSON.parse(html.match(/<script id="payload"[^>]*>([\s\S]*?)<\/script>/)![1]
      .replace(/<\\\//g, "</"));
    const dir = scratch();
    fs.writeFileSync(path.join(dir, "entry.ts"), MAP_ENTRY(ROOT, data));
    const js = await scripts("entry", dir);
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><meta charset=\"utf-8\">"
      + "<div id=\"bar\"><span id=\"planes\"></span><span id=\"plane-tools\"></span></div>"
      + "<div id=\"plane\" style=\"position:relative;width:800px;height:500px\"></div><div id=\"status\"></div>"
      + "<div id=\"hint\"></div><div id=\"corner\"></div><div id=\"root\"></div>"
      + `<script>${js}</script>`);
    MAP = "file://" + path.join(dir, "index.html");
  });

  test("takes down what it hung, and the next map stands alone", async ({ page }) => {
    await page.goto(MAP);
    const tools = () => page.locator("#plane-tools > *").count();
    const whole = await tools();
    expect(whole).toBeGreaterThan(0);

    await page.goto(MAP + "?fail");
    await expect(page.locator("#plane .plane-refused")).toHaveText(word("plane.refused", { label: word("plane.map"), why: "нарочно" }));
    expect(await tools()).toBe(0);
    await expect(page.locator("#corner > *")).toHaveCount(0);

    await page.evaluate(() => { window.failing = false; });
    await button(page, "Другая").click();
    await button(page, word("plane.map")).click();
    await expect(page.locator("#plane .plane-refused")).toHaveCount(0);
    expect(await tools()).toBe(whole);
    await expect(page.locator("#corner > *")).toHaveCount(1);
  });
});
