/* The page's chrome in a browser: error boundaries around its parts, and the
   menu from the mouse and the keyboard. */
import { test, expect, lang, word } from "./words.ts";
import { sayer } from "../core/words/index.ts";
import type { Lang } from "../core/words/index.ts";
import fs from "node:fs";
import path from "node:path";
import { scripts } from "../shell/assemble.ts";
import { ROOT, errorsOf, openArtefact, scratch } from "./helpers.ts";

/* The page's chrome seen alone: regions drawn by one root, one of them
   failing, and the menu with nothing else of the page around it. Built here through the same bundler call the artefacts use: a part
   that throws cannot be put into an artefact without a door left open for it. */
const ENTRY = (root: string, language: string) => `
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { Region } from ${JSON.stringify(path.join(root, "templates/page/region.tsx"))};
import { createStatus } from ${JSON.stringify(path.join(root, "templates/page/status.ts"))};
import { createPortal } from "react-dom";
import { createLang } from ${JSON.stringify(path.join(root, "core/words/index.ts"))};
import { useWords } from ${JSON.stringify(path.join(root, "templates/page/words.tsx"))};
import { Menu } from ${JSON.stringify(path.join(root, "templates/page/menu-view.tsx"))};
import { showMenu } from ${JSON.stringify(path.join(root, "templates/page/menu.ts"))};
window.showMenu_ = showMenu;
import { wireKeys } from ${JSON.stringify(path.join(root, "templates/page/keys.ts"))};
// The page's own keys, over a plane and a reader that hold nothing: Esc walks the real chain.
wireKeys(() => ({ unmount(){} }), { state: () => ({ open: false }), hide(){} });
const status = window.status_ = createStatus();
status.subscribe(() => { document.getElementById("status")!.textContent = status.textContent; });
const say = (text) => { status.textContent = text; };
// The page's own store, so a test can switch the language under a part that failed.
const words = window.words_ = createLang(${JSON.stringify(language)});
const Boom = () => { throw new Error("нарочно"); };
const Fine = () => "цела";
const Parts = () => {
  const t = useWords(words);
  return h("div", null,
    createPortal(h(Region, { name: t("part.reader"), t, say }, h(Boom)), document.getElementById("reader")),
    createPortal(h(Region, { name: t("part.bar"), t, say }, h(Fine)), document.getElementById("bar")),
    h(Menu));
};
createRoot(document.getElementById("root")).render(h(Parts));
`;

/* The sentence a part that failed says, in the project's language. */
const refusal = (part: "part.bar" | "part.reader" | "part.note", why: string) =>
  word("region.refused", { part: word(part), why });

let PAGE: string;
test.beforeAll(async () => {
  const dir = scratch();
  fs.writeFileSync(path.join(dir, "entry.ts"), ENTRY(ROOT, lang()));
  const js = await scripts("entry", dir);
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><meta charset=\"utf-8\">"
    + "<div id=\"bar\"></div><aside id=\"reader\"></aside><div id=\"status\"></div><div id=\"root\"></div>"
    + `<script>${js}</script>`);
  PAGE = "file://" + path.join(dir, "index.html");
});

test("a part of the page that fails to draw says so, and the others stand", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto(PAGE);
  await expect(page.locator("#reader .region-refused")).toHaveText(refusal("part.reader", "нарочно"));
  await expect(page.locator("#bar")).toHaveText("цела");
  await expect(page.locator("#status")).toHaveText(refusal("part.reader", "нарочно"));
  expect(errors.every((e) => e.includes("нарочно"))).toBe(true);
});

/* A part that failed says its sentence in the language the page speaks now: the
   sentence is said as the part draws, not kept from the moment it failed, so a
   switch reaches it as it reaches every other word. The reason is
   the error's own text and stays as it was thrown. */
test("a part that failed says so again in the language switched to", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator("#reader .region-refused")).toHaveText(refusal("part.reader", "нарочно"));
  const to: Lang = lang() === "en" ? "ru" : "en";
  await page.evaluate((next) => window.words_.set(next), to);
  const say = sayer(to);
  await expect(page.locator("#reader .region-refused"))
    .toHaveText(say("region.refused", { part: say("part.reader"), why: "нарочно" }));
});

/* An item that keeps the page where it is — opening a folder — must not leave
   the menu standing over it. The page's guard puts the menu away on a press
   outside it only, so the item does it itself; here there is no guard at all. */
test("an item chosen puts the menu away and runs", async ({ page }) => {
  await page.goto(PAGE);
  await page.evaluate(() => window.showMenu_(10, 10, [["Пункт", () => { window.ran_ = true; }]]));
  await expect(page.locator("#menu")).toBeVisible();
  await page.locator("#menu .mitem").click();
  await expect(page.locator("#menu")).toBeHidden();
  expect(await page.evaluate(() => window.ran_)).toBe(true);
});

/* The menu from the keyboard, in the WAI-ARIA menu button pattern. It
   is opened here from a focused button, as the bar's neighbours button opens
   it, with three items that say which of them ran. */
test.describe("the menu from the keyboard", () => {
  const open = async (page: import("@playwright/test").Page) => {
    await page.goto(PAGE);
    await page.evaluate(() => {
      for (const id of ["opener", "after"]){
        const b = document.createElement("button");
        b.id = id; b.textContent = id;
        document.body.appendChild(b);
      }
      const opener = document.getElementById("opener")!;
      opener.focus();
      window.showMenu_(10, 10, ["a", "b", "c"].map((name) => [name, () => { window.chose_ = name; }] as const), opener);
    });
    await expect(page.locator("#menu")).toBeVisible();
  };
  const focused = (page: import("@playwright/test").Page) =>
    page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent);

  test("the menu takes the focus, and the arrows move it round", async ({ page }) => {
    await open(page);
    expect(await focused(page)).toBe("a");
    await page.keyboard.press("ArrowDown");
    expect(await focused(page)).toBe("b");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    expect(await focused(page)).toBe("c");
    await page.keyboard.press("ArrowDown");
    expect(await focused(page)).toBe("a");
    await page.keyboard.press("End");
    expect(await focused(page)).toBe("c");
    await page.keyboard.press("Home");
    expect(await focused(page)).toBe("a");
  });

  test("Enter and Space choose, and the focus goes back to what opened the menu", async ({ page }) => {
    for (const key of ["Enter", " "]){
      await open(page);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press(key);
      await expect(page.locator("#menu")).toBeHidden();
      expect(await page.evaluate(() => window.chose_)).toBe("b");
      expect(await focused(page)).toBe("opener");
    }
  });

  test("Escape closes the menu and gives the focus back", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeHidden();
    expect(await focused(page)).toBe("opener");
    expect(await page.evaluate(() => window.chose_)).toBeUndefined();
  });

  test("Tab closes the menu and moves on from what opened it", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Tab");
    await expect(page.locator("#menu")).toBeHidden();
    expect(await focused(page)).toBe("after");
  });
});

/* The same on the page itself: the harness above has
   no root and no plane, and the two failures below live exactly there.

   A note whose diagram cannot be drawn fails alone. The tabs and the head
   stand, the next note is read, and Esc still puts the panel away — the
   panel's frame is the store's to set, not the failed region's. */
test("a note that fails to draw leaves the next one readable, and Esc closes the panel", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const [broken, plain] = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const holder = DATA.notes.find((n) => md(n.body, n.path).includes('class="diagram"'))!;
    const graph = md(holder.body, holder.path).match(/class="diagram" data-graph="([^"]+)"/)![1];
    /* Broken on purpose: a diagram with no nodes, which the type does not allow. */
    (DATA.graphs[graph] as { nodes: unknown }).nodes = null;
    const other = DATA.notes.find((n) => n.id !== holder.id && !md(n.body, n.path).includes('class="diagram"'))!;
    return [holder.id, other.id];
  });
  await page.evaluate((id) => window.__kbdd.open(id), broken);
  await expect(page.locator("#reader .region-refused")).toContainText(refusal("part.note", "").trim());
  await expect(page.locator("#status")).toContainText(refusal("part.note", "").trim());
  await expect(page.locator("#tabs .tab")).toHaveCount(1);
  await page.evaluate((id) => window.__kbdd.open(id), plain);
  await expect(page.locator("#reader .region-refused")).toHaveCount(0);
  await expect(page.locator("#body")).not.toBeEmpty();
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

/* A part that fails as the page boots says so where one looks: on the status
   line, which the root's own first word must not cover, and in the bar
   itself rather than under it. The rest of the page stands. The bar is made
   to fail through the one field only it reads. */
test("a bar that fails at boot says so on the status line and in the bar, and the page works", async ({ page }) => {
  await page.addInitScript(() => {
    const parse = JSON.parse;
    JSON.parse = function (text, ...rest){
      const value = parse.call(this, text, ...rest);
      if (value && typeof value === "object" && "generated" in value && "notes" in value){
        JSON.parse = parse;
        Object.defineProperty(value, "generated", { get(){ throw new Error("нарочно"); } });
      }
      return value;
    };
  });
  await openArtefact(page, ".kbdd/kb.html");
  await expect(page.locator("#status")).toHaveText(refusal("part.bar", "нарочно"));
  const seen = await page.evaluate(() => {
    const el = document.querySelector(".region-refused")!;
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { inBar: !!el.closest("#bar"), onTop: el.contains(top) };
  });
  expect(seen).toEqual({ inBar: true, onTop: true });
  const id = await page.evaluate(() => window.__kbdd.NODES[0].id);
  await page.evaluate((id) => window.__kbdd.open(id), id);
  await expect(page.locator("#reader")).toHaveClass(/open/);
});

/* And when the panel itself fails, not a note inside it: the frame's classes
   are the store's, so Esc still puts the panel away. A title that cannot be
   read is the panel's own failure — the tab draws it. */
test("a reader that fails to draw can still be put away with Esc", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const id = await page.evaluate(() => {
    const note = window.__kbdd.DATA.notes[0];
    Object.defineProperty(note, "title", { get(){ throw new Error("нарочно"); } });
    return note.id;
  });
  await page.evaluate((id) => window.__kbdd.open(id), id);
  await expect(page.locator("#reader .region-refused")).toContainText(word("part.reader"));
  /* Out, so the sentence is read where the panel would have been. */
  await expect(page.locator("#reader")).toHaveClass(/open/);
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  /* With the tab that cannot be drawn closed, the next note is read: the
     panel is tried again at the next showing. */
  const other = await page.evaluate((id) => window.__kbdd.DATA.notes.find((n) => n.id !== id)!.id, id);
  await page.evaluate(() => window.__kbdd.close(0));
  await page.evaluate((id) => window.__kbdd.open(id), other);
  await expect(page.locator("#reader .region-refused")).toHaveCount(0);
  await expect(page.locator("#tabs .tab")).toHaveCount(1);
});
