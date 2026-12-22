/**
 * The images a note shows, as a person sees them in the reader.
 *
 * The parser's rules are held without a browser (tests/markdown.test.ts) and
 * the server's route by requests (tests/serve.test.ts). What only a browser
 * says is whether the picture is there: an image of the project loads from the
 * folder around `kb.html` when the page is opened from a file, and from the
 * server when it is served, and neither is a fact about a string.
 *
 * The web is not asked: every request that leaves the page is stopped and
 * counted, so the test needs no network and says what the page would ask for.
 */

import type { ChildProcess } from "node:child_process";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./words.ts";
import { BUILT } from "../shell/paths.ts";
import { PORT, ROOT, makeBase, scratch, serve } from "./helpers.ts";

/* One pixel, and a drawing wider than any reader. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const WIDE = "<svg xmlns='http://www.w3.org/2000/svg' width='3000' height='20'><rect width='3000' height='20'/></svg>";

const NOTE = "kb/pictured.md";
const TEXT = [
  "# Pictured",
  "",
  "A picture of the project: ![the dot](../docs/a%20b.png)",
  "",
  "![a wide drawing](../docs/wide.svg)",
  "",
  `In the note itself: ![held here](data:image/png;base64,${PNG})`,
  "",
  "[![the badge](https://badge.example/b.svg)](https://ci.example/run)",
  "",
  "![not a picture](file:///etc/hosts)",
  "",
].join("\n");

let dir: string;
let origin: string;
let server: ChildProcess;
const base = () => path.join(dir, "pictured");

test.beforeAll(async () => {
  dir = scratch();
  makeBase(path.join(dir, "registry"), { bases: { pictured: "../pictured" }, notes: { "README.md": "# Registry\n" } });
  makeBase(base(), { notes: { "README.md": "# Pictured base\n\nThe [note](kb/pictured.md).\n", [NOTE]: TEXT } });
  mkdirSync(path.join(base(), "docs"));
  writeFileSync(path.join(base(), "docs", "a b.png"), Buffer.from(PNG, "base64"));
  writeFileSync(path.join(base(), "docs", "wide.svg"), WIDE, "utf8");
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", base()], { stdio: "ignore" });
  ({ server, origin } = await serve("registry", PORT.images + test.info().workerIndex, dir));
});

test.afterAll(() => {
  server?.kill();
});

/* The note in the reader, with the web stopped: what the page asked the web
   for, and the images as the browser holds them. */
const read = async (page: Page, address: string) => {
  const asked: string[] = [];
  await page.route(/^https?:\/\/[a-z.]+\.example\//, (route) => { asked.push(route.request().url()); return route.abort(); });
  await page.goto(address);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await expect(page.locator("#body h1")).toHaveText("Pictured");
  const image = (alt: string) => page.locator(`#body img[alt="${alt}"]`);
  const loaded = (alt: string) => image(alt).evaluate((el: HTMLImageElement) =>
    el.decode().then(() => el.naturalWidth, () => 0));
  return { asked, image, loaded };
};

const shows = async (page: Page, address: string, from: RegExp) => {
  const { asked, image, loaded } = await read(page, address);
  expect(await loaded("the dot"), "the project's image is there").toBe(1);
  expect(await image("the dot").evaluate((el: HTMLImageElement) => el.currentSrc)).toMatch(from);
  expect(await loaded("held here"), "the image held in the note is there").toBe(1);
  /* Never wider than the text it stands in. */
  expect(await loaded("a wide drawing")).toBe(3000);
  const [drawn, body] = await Promise.all([image("a wide drawing").boundingBox(), page.locator("#body").boundingBox()]);
  expect(drawn!.width).toBeLessThanOrEqual(body!.width);
  expect(drawn!.width).toBeGreaterThan(100);
  /* A badge is a link around its image, and the image is asked of the web. */
  await expect(page.locator('#body a[href="https://ci.example/run"] > img[alt="the badge"]')).toHaveCount(1);
  expect(asked).toEqual(["https://badge.example/b.svg"]);
  /* What is no picture is its alt, and the syntax leaves no mark. */
  await expect(page.locator("#body .img.gone")).toHaveText("not a picture");
  await expect(page.locator("#body img")).toHaveCount(4);
  expect(await page.locator("#body").innerText()).not.toContain("!");
};

test("a page opened from a file shows a note's images from the folder around it", async ({ page }) => {
  await shows(page, `file://${path.join(base(), BUILT.spa)}?note=${NOTE}`, /^file:.*\/pictured\/docs\/a%20b\.png$/);
});

test("a served page shows a note's images from the server", async ({ page }) => {
  await shows(page, `${origin}/pictured?note=${NOTE}`, /\/pictured\/file\/docs\/a%20b\.png$/);
});
