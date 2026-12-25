/**
 * The connection screen of a machine that sorts its bases (ADR-0027): a filter
 * by category, and one row for a project with a switch between its bases.
 */
import type { ChildProcess } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { BASE_FILE } from "../shell/paths.ts";
import { PORT, errorsOf, makeBase, scratch, serve } from "./helpers.ts";
import { test, expect, word } from "./words.ts";

let origin: string;
let server: ChildProcess;
const NAMES = ["poems", "garden", "kite-public", "kite-internal"];

test.beforeAll(async () => {
  const dir = scratch();
  const registry = makeBase(path.join(dir, "registry"), {
    bases: Object.fromEntries(NAMES.map((name) => [name, `../${name}`])), notes: { "README.md": "# Registry\n" } });
  appendFileSync(path.join(registry, BASE_FILE),
                 "categories:\n  tools:\n    kite: {public: kite-public, internal: kite-internal}\n  personal: [garden]\n", "utf8");
  for (const name of NAMES) makeBase(path.join(dir, name), { notes: { "README.md": `# ${name}\n` } });
  ({ server, origin } = await serve("registry", PORT.categories + test.info().workerIndex, dir));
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
