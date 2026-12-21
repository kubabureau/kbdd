/**
 * What a project declares as its knowledge, said from the screen.
 *
 * The list is the one thing a freshly connected project has to be told, and
 * without this screen the only way to tell it is to find
 * `.kbdd/data/base.yaml` and open it — a sentence nobody is ever told. Knowledge is declared and never guessed
 * at (ADR-0001), so what this screen offers is a walk and a choice, not a
 * proposal: the count beside a folder is how many `.md` are under it, and what
 * they mean is nobody's business here.
 */

import type { ChildProcess } from "node:child_process";
import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { Inside } from "../core/connection-screen.ts";
import { BASE_FILE } from "../shell/paths.ts";
import { PORT, errorsOf, makeBase, scratch, serve } from "./helpers.ts";

let origin: string;
let server: ChildProcess;
let dir: string;

const at = (...rest: string[]) => path.join(dir, ...rest);
const config = (base: string) => readFileSync(at(base, BASE_FILE), "utf8");

/* A project the tool has just been shown: markdown all over it and nothing
   declared, which is the state every connection starts in. */
const UNTOUCHED = { knowledge: [], notes: {
  "docs/design.md": "# Дизайн\n", "docs/deep/notes.md": "# Глубже\n",
  "vendor/a.md": "# Чужое\n", "vendor/b.md": "# Тоже чужое\n",
  "README.md": "# Игра\n", "src/main.rs": "fn main(){}\n",
  /* A folder whose name ends in `.md`, because somebody arranged their project
     that way and the tool has to open projects arranged by people who never
     heard of it. What a thing is comes from the disk, not from its name. */
  "chapter.md/one.md": "# Глава\n" } };

test.beforeAll(async () => {
  dir = scratch();
  /* One project per test that writes, because they share a server and a disk and
     run in the order the file happens to be in. Two tests declaring into one
     project would pass or fail by which ran first — which is not a test of
     anything. */
  makeBase(at("registry"), { bases: { game: "../game", adding: "../adding",
                                      cycling: "../cycling", broken: "../broken",
                                      crowded: "../crowded" },
                             notes: { "README.md": "# Реестр\n" } });
  makeBase(at("game"), UNTOUCHED);
  makeBase(at("adding"), UNTOUCHED);
  makeBase(at("cycling"), UNTOUCHED);
  /* And one with more folders in it than a ceiling in `vh` would show, for the
     one test that is about the ceiling and not about declaring. */
  const crowd = { knowledge: [], notes: {} as Record<string, string> };
  for (let i = 0; i < 24; i++) crowd.notes[`part-${String(i).padStart(2, "0")}/a.md`] = `# ${i}\n`;
  makeBase(at("crowded"), crowd);
  /* And one whose declared path is no longer on disk. */
  makeBase(at("broken"), { knowledge: ["gone", "README.md"],
                           notes: { "README.md": "# Сломанная\n" } });
  /* Live reload off: none of these tests is about it, and a page reloading
     under an assertion is a failure that names something else
     (`shell/serve.ts` says the same from the other side). */
  ({ server, origin } = await serve("registry", PORT.knowledge + test.info().workerIndex, dir,
                                  { KBDD_CEILING: dir, HOME: dir, KBDD_NO_RELOAD: "1" }));
});

test.afterAll(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const row = (page: Page, name: string) =>
  page.locator("#bases .base").filter({ has: page.locator(`.name:text-is("${name}")`) });
const entry = (page: Page, name: string) =>
  page.locator(".insides .folder").filter({ has: page.getByText(name, { exact: true }) });

test("a project with nothing declared says so, and shows what is in it",
  async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(`${origin}/`);
  await expect(row(page, "game").locator(".knows")).toHaveText(word("connection_screen.knowledge", { n: 0 }));
  await row(page, "game").locator(".knows").click();

  await expect(page.locator(".knowledge .lede")).toContainText(word("connection_screen.nothing_declared").split(" — ")[0]);
  /* Folders and notes both, because a declared path may be either: the
     connections base declares `README.md` by name. Only the folders can be
     walked into — a note is a leaf, and a note that looked like a way in would
     ask the walk to list a file. */
  await expect(page.locator(".insides .folder .walk"))
    .toHaveText(["chapter.md", "docs", "src", "vendor"]);
  await expect(page.locator(".insides .folder .leaf")).toHaveText(["README.md"]);
  await expect(page.locator(".insides .folder.note .walk")).toHaveCount(0);
  /* And it is a folder because the disk says so, not because of how it is
     spelt: it can be walked into and it counts what is under it. */
  await expect(entry(page, "chapter.md").locator(".tag")).toHaveText("1 md");
  /* The count is read off the disk, and it is the whole reason the list is worth
     showing: `docs 2` beside `vendor 2` is a choice, and only the person can
     make it. `src` holds no markdown at all and says so rather than hiding. */
  await expect(entry(page, "docs").locator(".tag")).toHaveText("2 md");
  await expect(entry(page, "src").locator(".tag")).toHaveText("0 md");
  /* The tool's own place is not offered: the walk that reads knowledge skips it
     too, so a path declared here would come back empty. */
  await expect(page.locator(".insides .folder").filter({ hasText: ".kbdd" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("declaring a folder writes one line into that project's own config",
  async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(`${origin}/`);
  await row(page, "adding").locator(".knows").click();
  await entry(page, "docs").getByRole("button", { name: word("connection_screen.declare") }).click();

  await expect(row(page, "adding").locator(".knows")).toHaveText(word("connection_screen.knowledge", { n: 2 }));
  await expect(page.locator(".declared-row code")).toHaveText(["docs"]);
  /* Declared, not selected: the same path in the walk stops offering itself. */
  await expect(entry(page, "docs").locator(".tag.on")).toHaveText(word("connection_screen.declared"));
  /* The file is hand-written and full of comments, and one line went into it
     (ADR-0006). The list is a block, which is what a config written by hand
     looks like. */
  expect(config("adding")).toContain("# Что база знает о себе.");
  expect(config("adding")).toContain("\n  - docs\n");
  /* And the base is a base now: the notes it declared are the notes it has. */
  const shown = await page.request.get(`${origin}/adding`);
  expect(shown.status()).toBe(200);
  expect(await shown.text()).toContain("Дизайн");
  expect(errors).toEqual([]);
});

test("and taking it out again leaves the project as it was", async ({ page }) => {
  await page.goto(`${origin}/`);
  const untouched = config("cycling");
  await row(page, "cycling").locator(".knows").click();
  await entry(page, "README.md").getByRole("button", { name: word("connection_screen.declare") }).click();
  await expect(page.locator(".declared-row code")).toHaveText(["README.md"]);
  expect(config("cycling")).not.toBe(untouched);

  await page.locator(".declared-row").filter({ hasText: "README.md" })
    .getByRole("button", { name: word("connection_screen.remove") }).click();
  await expect(row(page, "cycling").locator(".knows")).toHaveText(word("connection_screen.knowledge", { n: 0 }));
  await expect(page.locator(".declared-row")).toHaveCount(0);
  /* Exactly the file that was there, rather than a key standing empty: the next
     person to open it should find what they left. */
  expect(config("cycling")).toBe(untouched);
  /* The files are still there. Undeclaring is not deleting, and nothing on this
     screen deletes. */
  expect(readFileSync(at("cycling", "README.md"), "utf8")).toContain("# Игра");
});

test("a walk goes down into the project and back up", async ({ page }) => {
  await page.goto(`${origin}/`);
  await row(page, "game").locator(".knows").click();
  await page.locator(".insides .walk", { hasText: "docs" }).click();
  await expect(page.locator(".wherein")).toHaveText("game/docs");
  await expect(page.locator(".insides .folder .walk")).toHaveText(["..", "deep"]);
  await expect(page.locator(".insides .folder .leaf")).toHaveText(["design.md"]);
  /* A single note is declarable, and the walk offers it by the path the config
     will hold. */
  await expect(entry(page, "design.md").getByRole("button", { name: word("connection_screen.declare") }))
    .toHaveCount(1);
  await page.locator(".insides .walk", { hasText: ".." }).click();
  await expect(page.locator(".wherein")).toHaveText("game");
});

test("a declared path that is not on disk is said on the screen, not on opening",
  async ({ page }) => {
  await page.goto(`${origin}/`);
  /* Not a server error the first time somebody opens the base: a line beside
     the list that caused it. */
  await expect(row(page, "broken").locator(".knows")).toHaveText(word("connection_screen.knowledge", { n: "?" }));
  await row(page, "broken").locator(".knows").click();
  await expect(page.locator(".knowledge .lede.bad")).toContainText("'gone'");
});

test("what the screen cannot ask for is refused anyway", async ({ page }) => {
  await page.goto(`${origin}/`);
  const post = (said: object) => page.request.post(`${origin}/bases`, { data: said });
  const refused = async (said: object, said_: string) => {
    const answer = await post(said);
    expect(answer.status()).toBe(400);
    expect(await answer.text()).toContain(said_);
  };
  /* The walk cannot produce any of these. The endpoint is reachable by anything
     that reaches the server, which is the whole network it is bound to
     (ADR-0006), so the model refuses them rather than the screen. */
  await refused({ do: "declare", name: "game", path: "../registry" }, "climbs out");
  await refused({ do: "declare", name: "game", path: "/etc" }, "from the project's root");
  await refused({ do: "declare", name: "game", path: "nowhere" }, "no 'nowhere' in this base");
  await refused({ do: "undeclare", name: "game", path: "docs" }, "is not declared here");
  /* Asked about one path and answered about one, rather than falling through
     to the core, which is asked about a list and says so — a true sentence
     about the wrong question. */
  await refused({ do: "declare", name: "game", path: "" }, "path is missing");
  /* The connections base comes with the tool, and so does what it reads. The
     agent shell says the same sentence, from the same rule, rather than walking
     into a parse error. */
  await refused({ do: "declare", name: "registry", path: "README.md" },
                "comes with the tool");
});

test("the walk cannot be asked about somewhere else on the disk", async ({ page }) => {
  await page.goto(`${origin}/`);
  const outside = await page.request.get(
    `${origin}/inside?base=game&at=${encodeURIComponent("../registry")}`);
  expect(outside.status()).toBe(200);
  /* Answered with the project's own root rather than refused: the walk is a
     view, and the refusal that matters happens when something is declared. */
  const said: Inside = await outside.json();
  expect(said.at).toBe("");
  expect(said.entries.map((e) => e.name)).toContain("docs");

  const nobody = await page.request.get(`${origin}/inside?base=nobody&at=`);
  expect(nobody.status()).toBe(404);
});

/* The panel under a finger. The walk on the way in says the same thing from the
 * other screen: one scroller, and it is the page.
 *
 * `.insides` has a ceiling in `vh` for the same reason `#folders` does, and it
 * costs the same on a phone — a list that is not the page, sitting between the
 * base it belongs to and everything below it. On a coarse pointer it comes
 * off. */
test.describe("under a finger", () => {
  test.use({ viewport: { width: 360, height: 560 }, isMobile: true, hasTouch: true });

  test("what a base holds is not a scroller of its own", async ({ page }) => {
    await page.goto(`${origin}/`);
    await row(page, "crowded").locator(".knows").click();
    await expect(page.locator(".insides .folder").nth(9)).toBeVisible();

    const said = await page.evaluate(() => {
      const el = document.querySelector(".insides")!;
      const box = el.getBoundingClientRect();
      return {
        coarse: matchMedia("(pointer:coarse)").matches,
        height: Math.round(box.height),
        scrolls: el.scrollHeight > el.clientHeight,
        window: document.scrollingElement!.clientHeight,
      };
    });
    expect(said.coarse).toBe(true);
    /* Longer than the whole screen — see the same guard on the folder walk. */
    expect(said.height).toBeGreaterThan(said.window);
    expect(said.scrolls).toBe(false);
  });
});
