/**
 * One process, several bases, each named by a path.
 *
 * Every base here is made for the run and thrown away after it. Not tidiness:
 * these tests change files and watch for the change, and the repository is a
 * place where another worker may be doing the same. The bases also carry the
 * same file names on purpose — every base has a README.md — because that is the
 * case a single root gets wrong, with nothing failing loudly.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect } from "./words.ts";
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PORT, errorsOf, makeBase, scratch, serve } from "./helpers.ts";

let origin: string;
let server: ChildProcess;
let dir: string;

const at = (base: string, rel: string) => path.join(dir, base, rel);
const readNote = (base: string, rel: string) => readFileSync(at(base, rel), "utf8");

test.beforeAll(async () => {
  dir = scratch();
  makeBase(path.join(dir, "registry"), {
    bases: { left: "../left", right: "../right",
             outer: "../outer", inner: "../outer/inner" },
    notes: { "README.md": "# Реестр\n" },
  });
  makeBase(path.join(dir, "left"), {
    notes: { "README.md": "# Левая\n\nСсылка на [заметку](note.md).\n",
             "note.md": "---\ntype: note\n---\n\n# Заметка слева\n",
             "left-only.md": "---\ntype: note\n---\n\n# Только слева\n" },
  });
  makeBase(path.join(dir, "right"), {
    notes: { "README.md": "# Правая\n",
             "only-here.md": "---\ntype: note\n---\n\n# Только справа\n" },
  });
  /* The repository's own shape: one base lives inside another. Nothing excludes
     it — the outer base declares what its knowledge is, and the folder holding
     the inner one is simply not in the list (ADR-0001). */
  makeBase(path.join(dir, "outer"), {
    knowledge: ["README.md"], notes: { "README.md": "# Снаружи\n" },
  });
  makeBase(path.join(dir, "outer", "inner"), {
    notes: { "README.md": "# Внутри\n" },
  });
  /* Live reload left on, and on purpose: this is the spec that owns the half of
     the switch that is on. Turned off here, three of its tests pass
     while asserting nothing. */
  ({ server, origin } = await serve("registry", PORT.bases + test.info().workerIndex, dir));
});

test.afterAll(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/* The registry is a base like any other and is always open: it holds the list,
   and asking it for the list means opening it first (ADR-0006). */
test("one process answers for the registry and for every base it declares",
  async ({ page }) => {
  for (const [name, title] of [["registry", "Реестр"], ["left", "Левая"], ["right", "Правая"]]){
    const errors = errorsOf(page);
    await page.goto(`${origin}/${name}`);
    expect(errors).toEqual([]);
    await expect(page.locator("#brand")).toContainText(title);
    expect(await page.evaluate(() => window.__kbdd.DATA.title)).toBe(title);
  }
});

test("a base nobody declared is not served", async ({ page }) => {
  const answer = await page.request.get(`${origin}/stranger`);
  expect(answer.status()).toBe(404);
});

test("an edit reaches the base it was addressed to, and no other", async ({ page }) => {
  await page.goto(`${origin}/left`);
  /* A note only this base has. The root a write is checked against is the
     owning base's root, so a path no other base ever heard of is still a note
     here — and a path every base has is not thereby a note in all of them. */
  const answer = await page.request.put(`${origin}/left/write`, {
    data: { path: "left-only.md", text: "---\ntype: note\n---\n\n# Только слева, поправлено\n" },
  });
  /* A note is answered with the files of the project it links to. */
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toEqual({ files: [] });
  expect(readNote("left", "left-only.md")).toContain("поправлено");
  expect(existsSync(at("registry", "left-only.md"))).toBe(false);
  expect(readNote("right", "README.md")).toBe("# Правая\n");
});

/* The rule is no weaker on a server of several bases — only the root differs.
   A path that climbs out is refused against the base that owns the note. */
test("a write is refused against the root of the base it names", async ({ page }) => {
  await page.goto(`${origin}/left`);
  const climbs = await page.request.put(`${origin}/left/write`,
    { data: { path: "../right/README.md", text: "x" } });
  expect(climbs.status()).toBe(400);
  expect(await climbs.text()).toContain("climbs out of the base");
  expect(readNote("right", "README.md")).toBe("# Правая\n");

  /* The string rule passes a path through a symbolic link inside the base, and
     the link leads into the other one: the disk is asked too. */
  symlinkSync(path.join(dir, "right"), at("left", "linked"));
  const linked = await page.request.put(`${origin}/left/write`,
    { data: { path: "linked/README.md", text: "x" } });
  rmSync(at("left", "linked"));
  expect(linked.status()).toBe(400);
  expect(await linked.text()).toContain("does not resolve inside the base");
  expect(readNote("right", "README.md")).toBe("# Правая\n");

  /* A note that exists — in the other base. The refusal names the base, because
     "no such note" about a file that plainly exists is the confusing half. */
  const elsewhere = await page.request.put(`${origin}/left/write`,
    { data: { path: "only-here.md", text: "x" } });
  expect(elsewhere.status()).toBe(400);
  expect(await elsewhere.text()).toContain("no such note in left");

  const unknown = await page.request.put(`${origin}/stranger/write`,
    { data: { path: "README.md", text: "x" } });
  expect(unknown.status()).toBe(404);
});

/* The half of the switch that is on. Its other half is in `atlas.spec.ts`, whose
   server is started without reloading — each spec asserts the state of the
   server it owns, because that is what a per-run switch is. */
test("a served page is told to watch for changes", async ({ page }) => {
  const html = await (await page.request.get(`${origin}/left`)).text();
  expect(html).toContain("EventSource");
});

test("a page reloads for its own base and sits still for a neighbour's change",
  async ({ page }) => {
  await page.goto(`${origin}/right`);

  const quiet = page.waitForEvent("load", { timeout: 2000 });
  writeFileSync(at("left", "note.md"), "---\ntype: note\n---\n\n# Слева, другое\n", "utf8");
  await expect(quiet).rejects.toThrow();

  const reload = page.waitForEvent("load", { timeout: 15000 });
  writeFileSync(at("right", "only-here.md"), "---\ntype: note\n---\n\n# Справа, другое\n", "utf8");
  await reload;
  await expect(page.locator("#nodes .node").first()).toBeVisible();
});

/* One list, read twice: the base is built from its declared knowledge and the
   watcher decides by the same list. A second list — of folders to exclude —
   would agree with it only until somebody edits one (ADR-0001). */
test("a base inside another is not its change, because it is not in its knowledge",
  async ({ page }) => {
  const change = () => writeFileSync(at("outer/inner", "README.md"),
                                     `# Внутри, ${Date.now()}\n`, "utf8");

  await page.goto(`${origin}/outer`);
  const quiet = page.waitForEvent("load", { timeout: 2000 });
  change();
  await expect(quiet).rejects.toThrow();

  /* The same file, and for the base it belongs to it is news. */
  await page.goto(`${origin}/inner`);
  const reload = page.waitForEvent("load", { timeout: 15000 });
  change();
  await reload;
});

/* The bug this is here for is silent: nothing throws, the page simply stops
   being told. Every base has a README.md, so a suppression keyed by the path
   alone lets a write in one base swallow somebody else's edit in another. */
test("a write in one base does not swallow the notice of an edit in another",
  async ({ page }) => {
  await page.goto(`${origin}/right`);
  const reload = page.waitForEvent("load", { timeout: 15000 });
  const answer = await page.request.put(`${origin}/left/write`,
    { data: { path: "README.md", text: "# Левая, ещё раз\n" } });
  expect(answer.status()).toBe(200);
  writeFileSync(at("right", "README.md"), "# Правая, поправленная снаружи\n", "utf8");
  await reload;
});
