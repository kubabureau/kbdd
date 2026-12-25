/**
 * The connection screen of a machine that sorts its bases (ADR-0027): a filter
 * by category, and one row for a project with a switch between its bases.
 */
import type { ChildProcess } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { BASE_FILE } from "../shell/paths.ts";
import { PORT, errorsOf, makeBase, scratch, serve } from "./helpers.ts";
import { test, expect, word } from "./words.ts";

let origin: string;
let server: ChildProcess;
let file: string;
let asItWas: string;
let dir: string;
const NAMES = ["poems", "garden", "kite-public", "kite-internal"];

test.beforeAll(async () => {
  dir = scratch();
  const registry = makeBase(path.join(dir, "registry"), {
    bases: Object.fromEntries(NAMES.map((name) => [name, `../${name}`])), notes: { "README.md": "# Registry\n" } });
  file = path.join(registry, BASE_FILE);
  appendFileSync(file, "categories:\n  tools:\n    kite: {public: kite-public, internal: kite-internal}\n  personal: [garden]\n", "utf8");
  asItWas = readFileSync(file, "utf8");
  for (const name of [...NAMES, "aside"]) makeBase(path.join(dir, name), { notes: { "README.md": `# ${name}\n` } });
  ({ server, origin } = await serve("registry", PORT.categories + test.info().workerIndex, dir, { KBDD_CEILING: dir, HOME: dir, KBDD_NO_RELOAD: "1" }));
});

/* The tests share one server, and some of them change the registry. The server
   reads the list of bases again only after an act, so one is asked for:
   without it a base that one test connected stands in the next. */
test.beforeEach(async ({ request }) => {
  writeFileSync(file, asItWas, "utf8");
  const answer = await request.post(`${origin}/bases`, { data: { do: "open", name: "garden" } });
  expect(answer.ok()).toBe(true);
});
test.afterAll(() => { server?.kill(); });

const names = (page: Page) => page.locator("#bases .name");
const pick = (page: Page, label: string) => page.locator("#categories").getByRole("button", { name: label, exact: true });

test("a project is one row, and the switch turns it to another base", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(origin);
  await expect(names(page)).toHaveText(["kite", "garden", "poems"]);
  const row = page.locator("#bases .base").first();
  await expect(row.locator(".name")).toHaveAttribute("href", "/kite-public");
  await row.getByRole("button", { name: "internal" }).click();
  await expect(row.locator(".name")).toHaveText("kite");
  await expect(row.locator(".name")).toHaveAttribute("href", "/kite-internal");
  await expect(row.locator("code")).toContainText("kite-internal");
  await expect(row.getByRole("button", { name: "internal" })).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByRole("button", { name: "public" })).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("an open panel follows the base its row shows", async ({ page }) => {
  await page.goto(origin);
  const row = page.locator("#bases .base").first();
  await row.locator(".knows").click();
  await expect(page.locator(".wherein")).toHaveText("kite-public");
  await row.getByRole("button", { name: "internal" }).click();
  await expect(page.locator(".wherein")).toHaveText("kite-internal");
});

test("a category narrows the list, and what is in none can be found", async ({ page }) => {
  await page.goto(origin);
  await pick(page, "personal").click();
  await expect(names(page)).toHaveText(["garden"]);
  await pick(page, word("connection_screen.no_category")).click();
  await expect(names(page)).toHaveText(["poems"]);
  await pick(page, word("connection_screen.all")).click();
  await expect(names(page)).toHaveCount(3);
});

test("the name of a row tells the word of its base", async ({ page }) => {
  await page.goto(origin);
  await expect(names(page).first()).toHaveAttribute("title", "kite-public");
  await expect(names(page).nth(1)).not.toHaveAttribute("title");
});

test("a second Enter on Disconnect does not reach the next base of the project", async ({ page }) => {
  await page.goto(origin);
  const row = page.locator("#bases .base").first();
  await row.getByRole("button", { name: word("connection_screen.disconnect") }).focus();
  await page.keyboard.press("Enter");
  await expect(row.locator(".name")).toHaveAttribute("href", "/kite-internal");
  await page.keyboard.press("Enter");
  await expect(page.locator("#say")).toHaveText(word("connection_screen.done_disconnect"));
  expect(readFileSync(file, "utf8")).toContain("kite-internal: ../kite-internal");
});

test("a base connected while a category is chosen is shown", async ({ page }) => {
  await page.goto(origin);
  await pick(page, "personal").click();
  await expect(names(page)).toHaveText(["garden"]);
  await page.locator("#folders .walk").filter({ hasText: /^aside$/ }).click();
  await page.getByRole("button", { name: word("connection_screen.connect"), exact: true }).click();
  await expect(names(page)).toHaveText(["kite", "garden", "poems", "aside"]);
});

test("two projects of one name say their categories", async ({ page }) => {
  writeFileSync(file, asItWas.replace(/categories:[^]*/, "categories:\n  tools: {shop: garden}\n  work: {shop: poems}\n"), "utf8");
  await page.goto(origin);
  await expect(page.locator("#bases .base").nth(0)).toContainText("tools");
  await expect(page.locator("#bases .base").nth(1)).toContainText("work");
});

test("a block that cannot be read costs the sorting and nothing else", async ({ page }) => {
  writeFileSync(file, `${asItWas}  play: [garden]\n`, "utf8");
  await page.goto(origin);
  await expect(page.locator("#sort-fault")).toContainText("'garden'");
  await expect(names(page)).toHaveCount(NAMES.length);
});

test("a registry saved half-way is told, and the server goes on", async ({ page }) => {
  writeFileSync(file, "bases: [unclosed\n", "utf8");
  expect((await page.request.get(`${origin}/bases`)).status()).toBe(500);
  await page.goto(origin);
  await expect(page.locator("#say")).toHaveClass(/bad/);
  writeFileSync(file, asItWas, "utf8");
  await page.reload();
  await expect(names(page)).toHaveCount(3);
});
