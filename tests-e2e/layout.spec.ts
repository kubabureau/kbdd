/**
 * The map's layout: what the repository holds, what one browser holds, and
 * which of the two wins.
 *
 * A committed layout with known positions is baked into a copy of the
 * artefact here, exactly the way kb.html bakes the base's own when the file
 * exists. The base's own is no use for this: its positions are whatever the map
 * was last arranged into and change whenever somebody drags a node, and a test
 * about «the committed layout wins» needs a position it can name.
 */

import { test, expect } from "./words.ts";
import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOT, dragged, openArtefact, payload, read } from "./helpers.ts";

const DATA = payload(".kbdd/kb.html");
const KEY = "kbdd:layout:" + DATA.id;
const STEM = DATA.notes[0].id;

const ARRANGED = "test-results/kb-arranged.html";
const COMMITTED = { [STEM]: [1234, -567] };

test.beforeAll(() => {
  const src = read(".kbdd/kb.html");
  const marker = '<script id="payload" type="application/json">';
  const start = src.indexOf(marker) + marker.length;
  const end = src.indexOf("</script>", start);
  const data = JSON.parse(src.slice(start, end).replace(/<\\\//g, "</"));
  data.layout.nodes = COMMITTED;
  const out = path.resolve(ROOT, ARRANGED);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  /* Written aside and renamed into place. Every worker that runs a test of this
     file runs this hook, and they all write the one path; `writeFileSync`
     truncates first, so a page another worker opens in between gets half a
     page — no map, no `window.__kbdd`, and a test that times out for no reason
     it can name. Only under load, when the gap is long enough to land in. A
     rename is atomic: whoever reads gets the old file or the new one,
     never half, and the two are the same page. */
  const aside = `${out}.${process.pid}`;
  fs.writeFileSync(
    aside,
    src.slice(0, start) + JSON.stringify(data).replace(/<\//g, "<\\/") + src.slice(end),
    "utf8",
  );
  fs.renameSync(aside, out);
});

const seed = (page: Page, value: string) =>
  page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: KEY, value });

const positionOf = (page: Page, id: string) =>
  page.evaluate((wanted) => {
    const nd = window.__kbdd.NODES.find((n) => n.id === wanted);
    return nd ? [Math.round(nd.x), Math.round(nd.y)] : null;
  }, id);

const draft = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);

test("the payload names the layout file rather than the page holding a copy", () => {
  expect(DATA.layout.path).toBe(".kbdd/data/map/layout.json");
});

test("a committed layout decides where a node starts", async ({ page }) => {
  const errors = await openArtefact(page, ARRANGED);
  expect(errors).toEqual([]);
  expect(await positionOf(page, STEM)).toEqual(COMMITTED[STEM]);
});

test("a draft laid over that layout wins over it", async ({ page }) => {
  await seed(page, JSON.stringify({ base: JSON.stringify(COMMITTED), nodes: { [STEM]: [10, 20] } }));
  expect(await openArtefact(page, ARRANGED)).toEqual([]);
  expect(await positionOf(page, STEM)).toEqual([10, 20]);
});

// Otherwise scratch work left in a tab months ago would override the repository
// for ever, and the map would refuse to look like the file for no visible reason.
test("a draft laid over some other layout is dropped", async ({ page }) => {
  await seed(page, JSON.stringify({ base: '{"someone-else":[0,0]}', nodes: { [STEM]: [10, 20] } }));
  expect(await openArtefact(page, ARRANGED)).toEqual([]);
  expect(await positionOf(page, STEM)).toEqual(COMMITTED[STEM]);
});

// A draft says which committed layout it was laid over, and one that does not
// cannot be told from scratch work over another layout: it is dropped too.
test("a draft that does not name the layout it was laid over is dropped", async ({ page }) => {
  await seed(page, JSON.stringify({ [STEM]: [7, 8] }));
  expect(await openArtefact(page, ARRANGED)).toEqual([]);
  expect(await positionOf(page, STEM)).toEqual(COMMITTED[STEM]);
});

test("the layout button drops the draft and comes back to the committed layout", async ({ page }) => {
  await seed(page, JSON.stringify({ base: JSON.stringify(COMMITTED), nodes: { [STEM]: [10, 20] } }));
  expect(await openArtefact(page, ARRANGED)).toEqual([]);
  await page.click("#btn-reset");
  await expect.poll(() => positionOf(page, STEM)).toEqual(COMMITTED[STEM]);
  expect(await draft(page)).toBeNull();
});

test("dragging a node in a page opened from a file keeps a draft in the shape the file uses", async ({ page }) => {
  expect(await openArtefact(page, ".kbdd/kb.html")).toEqual([]);
  const grab = await dragged(page);

  const stored = await draft(page);
  expect(stored.base).toBe(JSON.stringify(DATA.layout.nodes));
  expect(stored.nodes[grab.id!]).toEqual(await positionOf(page, grab.id!));

  // The same shape the build's `readLayout` insists on, checked on the side
  // that writes it: sorted keys, and whole numbers in pairs.
  expect(Object.keys(stored.nodes)).toEqual([...Object.keys(stored.nodes)].sort());
  for (const pair of Object.values(stored.nodes) as number[][]){
    expect(pair).toHaveLength(2);
    expect(pair.every((v) => Number.isInteger(v))).toBe(true);
  }
});
