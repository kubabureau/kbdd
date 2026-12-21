/**
 * The page of a base this machine connected read-only (ADR-0012).
 *
 * The server refuses every write into such a base, so the page offers none: no
 * way to edit a note, and a dragged map kept in the browser rather than
 * written. The status line says why, as a page opened from a file does.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, word } from "./words.ts";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BASE_FILE } from "../shell/paths.ts";
import { PORT, dragged, makeBase, scratch, serve } from "./helpers.ts";

const MAP_LAYOUT = ".kbdd/data/map/layout.json";
let origin: string;
let server: ChildProcess;
let dir: string;

const kept = () => path.join(dir, "kept");
const NOTE = "kb/rules.md";
const TEXT = "---\ntype: note\n---\n\n# Rules\n\n[Back](../README.md)\n";

test.beforeAll(async () => {
  dir = scratch();
  const registry = makeBase(path.join(dir, "registry"),
                            { bases: { kept: "../kept", open: "../open" }, notes: { "README.md": "# Registry\n" } });
  /* The registry's own key, written as a person would: the base is read here
     and written by whoever keeps it elsewhere. */
  appendFileSync(path.join(registry, BASE_FILE), "read-only:\n  - kept\n", "utf8");
  makeBase(kept(), { notes: { "README.md": "# Kept\n\nThe [rules](kb/rules.md).\n", [NOTE]: TEXT } });
  makeBase(path.join(dir, "open"), { notes: { "README.md": "# Open\n" } });
  ({ server, origin } = await serve("registry", PORT.readOnly + test.info().workerIndex, dir));
});

test.afterAll(() => {
  server?.kill();
});

test("the status line says the base is read-only here", async ({ page }) => {
  await page.goto(`${origin}/kept`);
  await expect(page.locator("#status")).toHaveText(word("server.read_only_base"));
  /* A writable base on the same server says it writes. */
  await page.goto(`${origin}/open`);
  await expect(page.locator("#status")).toHaveText(word("server.writes_to_files"));
});

test("a note of a read-only base cannot be edited or saved, and says why", async ({ page }) => {
  await page.goto(`${origin}/kept?note=${NOTE}`);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await expect(page.locator("#btn-edit")).toBeDisabled();
  await expect(page.locator("#btn-edit")).toHaveAttribute("title", word("reader.read_only_title"));
  await expect(page.locator("#btn-save")).toBeDisabled();
  await expect(page.locator("#btn-save")).toHaveAttribute("title", word("reader.read_only_title"));
  await expect(page.locator("body")).not.toHaveClass(/editing/);
  expect(readFileSync(path.join(kept(), NOTE), "utf8")).toBe(TEXT);
});

test("a note of a writable base on the same server can be edited", async ({ page }) => {
  await page.goto(`${origin}/open?note=README.md`);
  await expect(page.locator("#btn-edit")).toBeEnabled();
  await expect(page.locator("#btn-save")).toBeEnabled();
});

test("a dragged map is kept in the browser, not written into the base", async ({ page }) => {
  await page.goto(`${origin}/kept`);
  const before = readFileSync(path.join(kept(), BASE_FILE), "utf8");
  const grab = await dragged(page);
  const moved = await page.evaluate((id) => {
    const nd = window.__kbdd.NODES.find((n) => n.id === id)!;
    return [Math.round(nd.x), Math.round(nd.y)];
  }, grab.id);
  /* The draft a page opened from a file keeps: the same place, by the same
     rule. */
  await expect.poll(() => page.evaluate((id) => {
    for (let i = 0; i < localStorage.length; i++){
      const key = localStorage.key(i)!;
      const kept = JSON.parse(localStorage.getItem(key) ?? "null") as { nodes?: Record<string, number[]> } | null;
      if (kept?.nodes?.[id!]) return kept.nodes[id!];
    }
    return null;
  }, grab.id)).toEqual(moved);
  expect(existsSync(path.join(kept(), MAP_LAYOUT))).toBe(false);
  expect(readFileSync(path.join(kept(), BASE_FILE), "utf8")).toBe(before);
  /* No failure said: nothing was asked of the server. */
  await expect(page.locator("#status")).toHaveText(word("server.read_only_base"));
});
