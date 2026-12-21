/**
 * A snapshot of a selection, sent to somebody without the tool (ADR-0018).
 *
 * Exported from the served map, then opened as a file the way the recipient
 * opens it. The file is written by the browser: `showSaveFilePicker` cannot be
 * driven from a test, so it is stood in for by one that keeps what it was
 * given; the download the page falls back to is the other path.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, lang, word } from "./words.ts";
import { sayer } from "../core/words/index.ts";
import type { BrowserContext, Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { spaPage } from "../shell/assemble.ts";
import { REGISTRY } from "../shell/paths.ts";
import { readSnapshot } from "../shell/read-base.ts";
import { PORT, dragged, errorsOf, makeBase, scratch, serve } from "./helpers.ts";

const PHRASE = "фраза-невыделенной-заметки";

let origin: string;
let server: ChildProcess;
let dir: string;

test.beforeAll(async () => {
  dir = scratch();
  makeBase(path.join(dir, "registry"), {
    bases: { project: "../project" },
    notes: { "README.md": "# Реестр\n" },
  });
  makeBase(path.join(dir, "project"), {
    name: "the-project",
    bases: { reg: "registry" },
    notes: {
      "notes/first.md": "---\ntype: note\n---\n\n# Первая\n\n"
        + "К [второй](second.md), к [третьей](third.md) и [в реестр](reg:README.md).\n",
      "notes/second.md": "---\ntype: note\n---\n\n# Вторая\n\n[Обратно](first.md)\n",
      "notes/third.md": `---\ntype: note\n---\n\n# Третья\n\n${PHRASE}\n\n[Первая](first.md)\n`,
    },
  });
  ({ server, origin } = await serve("registry", PORT.export + test.info().workerIndex, dir,
                                  { KBDD_NO_RELOAD: "1" }));
});

test.afterAll(() => { server?.kill(); });

/* The circle of a node, where a press lands on it and on nothing else. */
const centre = (page: Page, id: string) => page.evaluate((id) => {
  const g = [...document.querySelectorAll<SVGGElement>("#nodes .node")].find((n) => n.dataset.id === id)!;
  const r = g.querySelector("circle")!.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, id);

const select = async (page: Page, ...ids: string[]) => {
  for (const id of ids){
    const at = await centre(page, id);
    await page.keyboard.down("Shift");
    await page.mouse.click(at.x, at.y);
    await page.keyboard.up("Shift");
  }
};

/* The save dialog, stood in for: it records the name it was offered and the
   text it was handed. */
const keepingSaves = (page: Page) => page.addInitScript(() => {
  window.__saved = null;
  window.showSaveFilePicker = async (options) => ({
    createWritable: async () => {
      let text = "";
      return {
        write: async (chunk: string | Blob) => { text += typeof chunk === "string" ? chunk : await chunk.text(); },
        close: async () => { window.__saved = { name: options.suggestedName, text }; },
      };
    },
  });
});

const opened = async (context: BrowserContext, file: string, draft: [string, string] | null = null) => {
  const page = await context.newPage();
  const errors = errorsOf(page);
  if (draft) await page.addInitScript(([k, v]) => localStorage.setItem(k, v), draft);
  await page.goto("file://" + file);
  await page.waitForFunction(() => window.__kbdd !== undefined);
  return { page, errors };
};

test("the export holds what was selected, where it stood, and nothing else", async ({ page, context }) => {
  await keepingSaves(page);
  await page.goto(`${origin}/project`);
  await expect(page.locator("#btn-export")).toBeHidden();
  await select(page, "first", "second");
  await expect(page.locator("#btn-export")).toBeVisible();
  const sent = await page.evaluate(() => Object.fromEntries(window.__kbdd.NODES
    .filter((n) => window.__kbdd.SEL.has(n.id)).map((n) => [n.id, [Math.round(n.x), Math.round(n.y)]])));

  await page.click("#btn-export");
  await page.waitForFunction(() => window.__saved !== null);
  const saved = await page.evaluate(() => window.__saved);
  expect(saved!.name).toBe("the-project-kbdd.html");
  /* What leaves the machine, asked of the whole file: the left-out note's text
     is not in it anywhere, embedded or otherwise. */
  expect(saved!.text).not.toContain(PHRASE);

  const file = path.join(dir, saved!.name);
  fs.writeFileSync(file, saved!.text, "utf8");
  /* A draft under the key a map of this base keeps its arrangement in, laid
     over exactly what the snapshot carries — the one case in which the map
     would adopt it. The snapshot opens as it was sent regardless: the
     recipient's layer is a rule of its own. */
  const carried = JSON.stringify(sent);
  const { page: there, errors } = await opened(context, file,
    ["kbdd:layout:the-project", JSON.stringify({ base: carried, nodes: { first: [1, 1] } })]);
  const seen = await there.evaluate(() => ({
    ids: window.__kbdd.NODES.map((n) => n.id).sort(),
    at: Object.fromEntries(window.__kbdd.NODES.map((n) => [n.id, [Math.round(n.x), Math.round(n.y)]])),
    edges: window.__kbdd.EDGES.map((e) => [e.s, e.t].sort().join("-")),
  }));
  expect(seen.ids).toEqual(["first", "second"]);
  expect(seen.at).toEqual(sent);
  expect(seen.edges).toEqual(["first-second"]);
  /* Written for somebody with no tool: the way to edit is not theirs to take. */
  await expect(there.locator("#status")).toHaveText(word("server.from_file_readonly"));
  await expect(there.locator("#btn-export")).toHaveCount(0);

  await there.evaluate(() => window.__kbdd.open("first", false));
  const gone = there.locator("#body a.wl.dead");
  await expect(gone).toHaveCount(2);
  for (const link of await gone.all())
    await expect(link).toHaveAttribute("title", word("markdown.not_exported"));
  await expect(there.locator("#body a.wl:not(.dead)")).toHaveText(["второй"]);
  expect(errors).toEqual([]);
});

/* A snapshot speaks the language its sender was reading in: the request says
   it, and the recipient's browser has no choice kept that could say otherwise.
   Russian in both projects: the base declares English, so only
   Russian tells the language it was cut in from the declared one. */
test("a snapshot opens in the language it was cut in", async ({ page, browser }) => {
  await keepingSaves(page);
  await page.goto(`${origin}/project`);
  if (lang() === "en") await page.locator("#btn-lang").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await select(page, "first");
  await page.click("#btn-export");
  await page.waitForFunction(() => window.__saved !== null);
  const saved = (await page.evaluate(() => window.__saved))!;
  expect(saved.text).toContain('<html lang="ru">');
  const file = path.join(dir, "cut-in-russian.html");
  fs.writeFileSync(file, saved.text, "utf8");
  /* A context of its own, without the `ru` project's kept choice: the
     recipient's browser, which has never seen this base. */
  const recipient = await browser.newContext();
  try {
    const { page: there, errors } = await opened(recipient, file);
    expect(await there.evaluate(() => document.documentElement.lang)).toBe("ru");
    await expect(there.locator("#status")).toHaveText(sayer("ru")("server.from_file_readonly"));
    expect(errors).toEqual([]);
  } finally { await recipient.close(); }
});

/* A language the request does not say, or one the page has no words for, is
   not trusted: the snapshot speaks the base language. */
test("an export asked in no language the page has is cut in the base's", async ({ page }) => {
  for (const language of [undefined, "de", 7, "RU"]){
    const answer = await page.request.post(`${origin}/project/export`,
                                           { data: { ids: ["first"], positions: {}, language } });
    expect(answer.status()).toBe(200);
    expect(await answer.text()).toContain('<html lang="en">');
  }
});

/* A dialog that refuses as the browser does — with `AbortError` when the
   person closes it, with anything else when it fails. */
const refusingSaves = (page: Page, name: string) => page.addInitScript((name) => {
  window.__asked = false;
  window.showSaveFilePicker = async () => {
    window.__asked = true;
    throw new DOMException("refused", name);
  };
}, name);

/* The refusal has to have landed before the line is read: it arrives after the
   dialog answers, one turn of the loop later. */
const exportRefused = async (page: Page) => {
  await page.goto(`${origin}/project`);
  await select(page, "first");
  await page.click("#btn-export");
  await page.waitForFunction(() => window.__asked);
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
};

test("a save dialog closed without saving is a choice, and nothing is reported", async ({ page }) => {
  await refusingSaves(page, "AbortError");
  await exportRefused(page);
  await expect(page.locator("#status")).toHaveText(word("server.writes_to_files"));
});

test("a save dialog that fails says so", async ({ page }) => {
  await refusingSaves(page, "NotAllowedError");
  await exportRefused(page);
  await expect(page.locator("#status")).toContainText(word("map.export_failed", { why: "" }).trim());
});

test("without a save dialog the export is a download under the same name", async ({ page }) => {
  await page.addInitScript(() => { delete window.showSaveFilePicker; });
  await page.goto(`${origin}/project`);
  await select(page, "first");
  const download = page.waitForEvent("download");
  await page.click("#btn-export");
  expect((await download).suggestedFilename()).toBe("the-project-kbdd.html");
});

/* A map opened from a file has nothing to export from, and neither has the
   atlas: the export is a page of one base (ADR-0018). */
test("there is no export on the atlas", async ({ page }) => {
  await page.goto(`${origin}/atlas`);
  await expect(page.locator("#btn-export")).toHaveCount(0);
});

/* The recipient's arrangement, laid over the sender's (ADR-0018).
 *
 * Two snapshots of one base, the sender having rearranged it between them —
 * built here by the same two calls the server makes. What the recipient moved
 * in the first stands where they put it in the second; everything else takes
 * the second's positions; Layout (`map.layout`) gives the sender's back. */
test.describe("the recipient's arrangement", () => {
  const IDS = ["first", "second", "third"];
  const EARLIER: Record<string, [number, number]> = { first: [0, 0], second: [320, 0], third: [0, 320] };
  const LATER: Record<string, [number, number]> = { first: [40, 40], second: [640, 120], third: [120, 640] };
  const KEY = "kbdd:snapshot-layout:the-project";
  let earlier: string;
  let later: string;

  test.beforeAll(async () => {
    earlier = path.join(dir, "earlier-kbdd.html");
    later = path.join(dir, "later-kbdd.html");
    const root = path.join(dir, "project");
    fs.writeFileSync(earlier, await spaPage(readSnapshot(REGISTRY, root, IDS, EARLIER)), "utf8");
    fs.writeFileSync(later, await spaPage(readSnapshot(REGISTRY, root, IDS, LATER)), "utf8");
  });

  const at = (page: Page) => page.evaluate(() => Object.fromEntries(window.__kbdd.NODES
    .map((n) => [n.id, [Math.round(n.x), Math.round(n.y)]])));
  const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);

  test("what the recipient moved stays where they put it, and nothing else does",
    async ({ context }) => {
    const one = (await opened(context, earlier)).page;
    const moved = (await dragged(one)).id!;
    const put = (await at(one))[moved];
    expect(put).not.toEqual(EARLIER[moved]);
    /* Only what was moved, under the snapshot's own key: the map's draft key
       stays untouched, and a node nobody moved is not written down to freeze
       it where the first snapshot had it. */
    expect(Object.keys((await stored(one, KEY)).nodes)).toEqual([moved]);
    expect(await stored(one, "kbdd:layout:the-project")).toBeNull();

    const two = (await opened(context, later)).page;
    const seen = await at(two);
    expect(seen[moved]).toEqual(put);
    for (const id of IDS.filter((id) => id !== moved)) expect(seen[id]).toEqual(LATER[id]);

    /* A move made in some other snapshot of this base, of a node this one does
       not hold, is not this page's to forget. */
    await two.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k)!);
      s.nodes.elsewhere = [1, 2];
      localStorage.setItem(k, JSON.stringify(s));
    }, KEY);
    await two.click("#btn-reset");
    await expect.poll(async () => (await at(two))[moved]).toEqual(LATER[moved]);
    expect((await stored(two, KEY)).nodes).toEqual({ elsewhere: [1, 2] });
    /* And a move made here keeps it too. */
    const again = (await dragged(two)).id;
    expect(Object.keys((await stored(two, KEY)).nodes).sort()).toEqual([again, "elsewhere"].sort());
  });
});
