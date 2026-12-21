/**
 * Changing a base from the page.
 *
 * The walk is the server's, and no folder is connected by hand (ADR-0015).
 * What is tested is the round trip — the page asks, the file changes, and
 * a refusal comes back as a sentence rather than as silence.
 *
 * Each worker builds its own base and serves that, so these run in parallel.
 * Two servers watching the same disk would each see the other's write as
 * somebody else's and reload the page underneath a test that checks the page
 * does not reload — that is true of any two processes, so the disk is not
 * shared.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, word } from "./words.ts";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sayer, wordsFor } from "../core/words/index.ts";
import { PORT, makeBase, openArtefact, scratch, serve } from "./helpers.ts";

/* What the status line starts with after a save; the path that follows varies. */
const saved = () => word("reader.saved", { path: "" }).trim();

const MAP_LAYOUT = ".kbdd/data/map/layout.json";
let origin: string;
let server: ChildProcess;
let dir: string;

const base = () => path.join(dir, "notes");

test.beforeAll(async () => {
  dir = scratch();
  makeBase(path.join(dir, "registry"),
           { bases: { notes: "../notes", loose: "../loose", twins: "../twins" },
             notes: { "README.md": "# Реестр\n" } });
  // A base that declared no types: every word is a type (ADR-0001).
  mkdirSync(path.join(dir, "loose", ".kbdd", "data"), { recursive: true });
  writeFileSync(path.join(dir, "loose", ".kbdd", "data", "base.yaml"),
                "name: loose\nknowledge:\n  - notes\n", "utf8");
  mkdirSync(path.join(dir, "loose", "notes"), { recursive: true });
  writeFileSync(path.join(dir, "loose", "notes", "a.md"), "---\ntype: whatever\n---\n\n# Свободная\n", "utf8");
  writeFileSync(path.join(dir, "loose", "notes", "b.md"), "---\ntype: whatever\n---\n\n# Другая\n", "utf8");
  // A file of the project outside the knowledge, which no note links to yet.
  writeFileSync(path.join(dir, "loose", "CHANGELOG.md"), "# Changes\n", "utf8");
  // Two notes with one stem: each answers to its path (ADR-0007).
  makeBase(path.join(dir, "twins"), { notes: {
    "README.md": "# Корень\n\n[вложенная](kb/README.md)\n",
    "kb/README.md": "---\ntype: note\n---\n\n# Вложенная\n",
  } });
  makeBase(base(), { notes: {
    "README.md": "# Записная база\n\nОдна [заметка](00-meta/rules.md), другая [рядом](aside.md).\n",
    "00-meta/rules.md": "---\ntype: note\n---\n\n# Правила\n\n[Назад](../README.md)\n",
    "aside.md": "---\ntype: note\n---\n\n# Рядом\n",
  } });
  ({ server, origin } = await serve("registry", PORT.write + test.info().workerIndex, dir));
});

test.afterAll(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("a page opened from a file says it cannot be changed, and does not pretend otherwise", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  await expect(page.locator("#status")).toContainText(word("server.from_file_readonly"));
  await expect(page.locator("#status")).toBeInViewport();
  /* No button offers what such a page cannot do. */
  await expect(page.locator("#btn-connect")).toHaveCount(0);
});

test("served, the page says it writes", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  await expect(page.locator("#status")).toContainText(word("server.writes_to_files"));
});

/* The idle line of a served page follows the switch, as the line of a page
   opened from a file does (language.spec.ts): it is another sentence, said by
   the same code, and a page served is the one a person edits in. */
test("served, the idle line follows the switch", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  const from = await page.evaluate(() => document.documentElement.lang);
  const to = from === "en" ? "ru" : "en";
  await expect(page.locator("#status")).toHaveText(word("server.writes_to_files"));
  await page.locator("#btn-lang").click();
  await expect(page.locator("#status")).toHaveText(sayer(to)("server.writes_to_files"));
});

test("dragging a node reaches the file on disk", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  /* The person switches the interface before the drag: the note written into
     the base's file is the base's own, in the language the base declared, and
     it must not follow the switch. */
  const before = await page.evaluate(() => document.documentElement.lang);
  await page.locator("#btn-lang").click();
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).not.toBe(before);
  const declared = await page.evaluate(() => window.__kbdd.DATA.language);
  const grab = await page.evaluate(() => {
    const svg = document.querySelector("#svg")!.getBoundingClientRect();
    const mid = { x: (svg.left + svg.right) / 2, y: (svg.top + svg.bottom) / 2 };
    let best: { d: number; id: string | undefined; x: number; y: number } | null = null;
    for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
      const c = g.querySelector("circle")!;
      const r = c.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (document.elementFromPoint(at.x, at.y) !== c) continue;
      const d = Math.hypot(at.x - mid.x, at.y - mid.y);
      if (!best || d < best.d) best = { d, id: g.dataset.id, ...at };
    }
    return best;
  });
  expect(grab).not.toBeNull();

  await page.mouse.move(grab!.x, grab!.y);
  await page.mouse.down();
  await page.mouse.move(grab!.x + 70, grab!.y + 50, { steps: 8 });
  await page.mouse.up();

  const moved = await page.evaluate((id) => {
    const nd = window.__kbdd.NODES.find((n) => n.id === id)!;
    return [Math.round(nd.x), Math.round(nd.y)];
  }, grab!.id);

  /* The layout file is the one file the page may create: in a fresh base
     data/map/ does not exist until a node is first dragged.
     Absence has to be a value, not a throw. `expect.poll` calls this callback
     outside its own try — read its `invokePollMatcher` — so an exception here is
     not «not yet», it is the test failing at once with five seconds of patience
     unspent. Under a loaded machine the write lands after the first poll in
     three runs out of ten; on a quiet one, never. */
  await expect.poll(() => {
    const at = path.join(base(), MAP_LAYOUT);
    if (!existsSync(at)) return null;
    return JSON.parse(readFileSync(at, "utf8")).nodes[grab!.id!];
  }, { timeout: 5000 }).toEqual(moved);
  /* And it tells whoever opens it what it is, in the language the base
     declared, whatever the person chose (ADR-0019). */
  expect(JSON.parse(readFileSync(path.join(base(), MAP_LAYOUT), "utf8"))._comment)
    .toBe(sayer(wordsFor(declared))("map.layout_file_note"));
});

test("a refusal from the server is a sentence, not silence", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  const said = await page.evaluate(async () => {
    const answer = await fetch("/notes/write", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: "../outside.md", text: "x" }),
    });
    return { ok: answer.ok, text: await answer.text() };
  });
  expect(said.ok).toBe(false);
  expect(said.text).toContain("climbs out of the base");
});

test("only a note that exists, and the layout, may be written", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  const tries = await page.evaluate(async () => {
    const put = async (path: string) => {
      const answer = await fetch("/notes/write", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ path, text: "x" }),
      });
      return answer.status;
    };
    return {
      data: await put(".kbdd/data/base.yaml"),
      missing: await put("00-meta/never-written.md"),
      absolute: await put("/etc/hosts"),
    };
  });
  expect(tries).toEqual({ data: 400, missing: 400, absolute: 400 });
});

test("saving a note applies it without sending the reader back to the top", async ({ page }) => {
  await page.goto(`${origin}/notes`);
  /* Whichever node the toolbar is not covering: which one it is does not matter,
     and naming one makes the test depend on the arrangement. */
  const at = await page.evaluate(() => {
    for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
      const c = g.querySelector("circle")!;
      const r = c.getBoundingClientRect();
      const p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (document.elementFromPoint(p.x, p.y) === c) return p;
    }
    return null;
  });
  expect(at).not.toBeNull();
  await page.mouse.move(at!.x, at!.y);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("#reader")).toHaveClass(/open/);
  const opened = await page.locator("#rpath").innerText();
  expect(await page.evaluate(() => window.__kbdd.DATA.notes.map((n) => n.path)))
    .toContain(opened);

  const before = await page.evaluate(() => window.__kbdd.NODES.map((n) => Math.round(n.x)));
  await page.click("#btn-edit");
  await page.fill("#edit", readFileSync(path.join(base(), opened), "utf8") + "\nДописано.\n");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(saved());
  expect(readFileSync(path.join(base(), opened), "utf8")).toContain("Дописано.");
  /* Still the same page: the server does not announce a write it made itself,
     so the reader keeps the note it was on. */
  await expect(page.locator("#reader")).toHaveClass(/open/);
  expect(await page.evaluate(() => window.__kbdd.NODES.map((n) => Math.round(n.x)))).toEqual(before);
});

test("a base with no vocabulary saves a note from the reader", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/loose?note=${encodeURIComponent("notes/a.md")}&edit=1`);
  await page.fill("#edit", "---\ntype: whatever\n---\n\n# Свободная, правленая\n");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(saved());
  expect(errors).toEqual([]);
});

/* A link to a file of the project typed in the editor is a file of the
   project at once, not a broken link until a reload. */
test("a link to a project file added in the editor shows as a file after the save", async ({ page }) => {
  await page.goto(`${origin}/loose?note=${encodeURIComponent("notes/b.md")}&edit=1`);
  await page.fill("#edit", "---\ntype: whatever\n---\n\n# Другая\n\n[журнал](../CHANGELOG.md)\n");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(saved());
  await expect(page.locator("#body a.wl.file")).toHaveText("журнал");
  await expect(page.locator("#body a.wl.dead")).toHaveCount(0);
});

/* The language switch redraws the words, not the reader's state: an edit that
   is typed and not saved is still there afterwards, still open, and still
   saves. */
test("switching the language while an edit is unsaved keeps the edit", async ({ page }) => {
  await page.goto(`${origin}/loose?note=${encodeURIComponent("notes/a.md")}&edit=1`);
  const typed = "---\ntype: whatever\n---\n\n# Набрано, не сохранено\n";
  await page.fill("#edit", typed);
  const before = await page.locator("html").getAttribute("lang");
  const label = await page.locator("#btn-save").innerText();
  /* The open reader covers the bar's right end, so the switch is pressed in the
     page rather than by the mouse. */
  await page.evaluate(() => document.getElementById("btn-lang")!.click());
  await expect(page.locator("html")).not.toHaveAttribute("lang", before!);
  await expect(page.locator("#btn-save")).not.toHaveText(label);
  await expect(page.locator("body")).toHaveClass(/editing/);
  await expect(page.locator("#edit")).toHaveValue(typed);
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(/\S/);
  await expect.poll(() => readFileSync(path.join(dir, "loose", "notes", "a.md"), "utf8")).toBe(typed);
});

/* A type nobody else carries has no chip yet, and the filter shows only what a
   chip switched on: without a chip of its own the saved note would leave the
   map until a reload. */
test("a note given a type nobody carries yet stays on the map", async ({ page }) => {
  await page.goto(`${origin}/loose?note=${encodeURIComponent("notes/b.md")}&edit=1`);
  await page.fill("#edit", "---\ntype: fresh\n---\n\n# Другая, с новым типом\n");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(saved());
  const id = await page.evaluate(() => window.__kbdd.DATA.notes.find((n) => n.path === "notes/b.md")?.id);
  expect(id).toBeTruthy();
  expect(await page.evaluate((at) => window.__kbdd.SHOWN.has(at), id!)).toBe(true);
  await expect(page.locator(`#nodes .node[data-id="${id}"]`)).toBeVisible();
  /* And it has a chip that answers for it. */
  const chip = page.locator("#chips .chip", { hasText: /^fresh$/ });
  await expect(chip).toHaveClass(/\bon\b/);
  /* The open reader lies over the chips in this window. */
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  await chip.click();
  expect(await page.evaluate((at) => window.__kbdd.SHOWN.has(at), id!)).toBe(false);
});

test("saving a note with a namesake keeps the name it answers to", async ({ page }) => {
  await page.goto(`${origin}/twins?note=${encodeURIComponent("kb/README.md")}&edit=1`);
  await page.fill("#edit", "---\ntype: note\n---\n\n# Вложенная, правленая\n");
  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(saved());
  const ids = await page.evaluate(() => window.__kbdd.NODES.map((n) => n.id).sort());
  expect(ids).toEqual(["README.md", "kb/README.md"]);
});

/* A note changed on disk while it is being edited: the page neither reloads
   under the edit nor writes over the change. It says what happened, refuses the
   save, and reloads once the edit ends. */
test("an edit over a note changed on disk is held, not written over", async ({ page }) => {
  const file = path.join(base(), "aside.md");
  await page.goto(`${origin}/notes?note=${encodeURIComponent("aside.md")}&edit=1`);
  await expect(page.locator("body")).toHaveClass(/editing/);
  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  const typed = "---\ntype: note\n---\n\n# Рядом, правка в странице\n";
  await page.fill("#edit", typed);

  const outside = "---\ntype: note\n---\n\n# Рядом, правка на диске\n";
  writeFileSync(file, outside, "utf8");
  await expect(page.locator("#status")).toContainText(word("reader.changed_on_disk"));
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  await expect(page.locator("#edit")).toHaveValue(typed);

  await page.click("#btn-save");
  await expect(page.locator("#status")).toContainText(word("refusal.changed-on-disk", { path: "aside.md" }));
  expect(readFileSync(file, "utf8")).toBe(outside);

  /* The edit ends, and the page comes back with what the disk holds. */
  const reloaded = page.waitForEvent("load");
  await page.click("#btn-edit");
  await reloaded;
  await expect(page.locator("#reader")).toContainText("Рядом, правка на диске");
});
