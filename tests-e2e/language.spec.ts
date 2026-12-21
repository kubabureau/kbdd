/* The interface language: it starts from the base language, the person may switch it, and the
 * choice is kept for that page alone.
 *
 * Run in both projects. The fixtures declare no language, so the build writes
 * English; in the `ru` project the person has already chosen Russian
 * (words.ts), and the page opens in it.
 */
import type { Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BASE_FILE } from "../shell/paths.ts";
import { PORT, ROOT, makeBase, openArtefact, openAt, payload, read, scratch, servedAtlas } from "./helpers.ts";
import { sayer } from "../core/words/index.ts";
import type { Lang } from "../core/words/index.ts";
import { expect, lang, test, word } from "./words.ts";

const PAGE = ".kbdd/kb.html";

const spoken = (page: Page) => page.evaluate(() => document.documentElement.lang);
const other = (l: string) => (l === "en" ? "ru" : "en");

test("the page opens in the base language", async ({ page }) => {
  /* The build writes the declared language; the person's choice is the page's
     to apply. */
  const declared = payload(PAGE).language;
  expect(declared).toBe("en");
  expect(read(PAGE)).toContain(`<html lang="${declared}">`);
  expect(await openArtefact(page, PAGE)).toEqual([]);
  expect(await spoken(page)).toBe(lang());
});

test("the switch turns the interface into the other language and back", async ({ page }) => {
  await openArtefact(page, PAGE);
  const from = lang(), to = other(from);
  /* The switch shows the language it leads to, and says so in the words of the
     language the page speaks now. */
  const button = page.locator("#btn-lang");
  await expect(button).toHaveText(to.toUpperCase());
  await expect(button).toHaveAttribute("aria-label", word("bar.lang_switch"));
  await button.click();
  expect(await spoken(page)).toBe(to);
  await expect(button).toHaveText(from.toUpperCase());
  await expect(button).not.toHaveAttribute("aria-label", word("bar.lang_switch"));
  await button.click();
  expect(await spoken(page)).toBe(from);
  await expect(button).toHaveText(to.toUpperCase());
});

test("the choice is kept for this page and not for another", async ({ page }) => {
  /* Every page of one server shares one storage: the atlas reads the same keys
     as the base it is drawn around, and keeps its own choice under its own id.
     The atlas is served only (ADR-0006), so both pages are asked of a server. */
  const fixture = await servedAtlas(PORT.language + test.info().workerIndex);
  try {
    expect(await openAt(page, `${fixture.origin}/atlas-fixture`)).toEqual([]);
    const to = other(lang());
    await page.locator("#btn-lang").click();
    await page.reload();
    expect(await spoken(page)).toBe(to);
    expect(await openAt(page, fixture.atlas)).toEqual([]);
    expect(await spoken(page)).toBe(lang());
  } finally {
    fixture.server.kill();
  }
});

test("a kept value that is not a language is ignored", async ({ page }) => {
  await openArtefact(page, PAGE);
  const id = payload(PAGE).id;
  await page.evaluate((key) => localStorage.setItem(key, "de"), `kbdd:lang:${id}`);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.reload();
  await page.waitForFunction(() => window.__kbdd !== undefined);
  /* Not «de», and not the `ru` project's answer for an unset key: a value is
     kept, it is wrong, and the page falls back to the base's declaration. */
  expect(await spoken(page)).toBe(payload(PAGE).language);
  await expect(page.locator("#btn-lang")).toHaveText(other(payload(PAGE).language).toUpperCase());
  expect(errors).toEqual([]);
});

/* The line about the mode the page is in is computed once, as a plane stands;
   it must follow the switch like every other word. */
test("the idle status line follows the switch", async ({ page }) => {
  await openArtefact(page, PAGE);
  const to = other(lang()) as Lang;
  await expect(page.locator("#status")).toContainText(word("server.from_file_readonly"));
  await page.locator("#btn-lang").click();
  await expect(page.locator("#status")).toContainText(sayer(to)("server.from_file_readonly"));
  await expect(page.locator("#status")).not.toContainText(word("server.from_file_readonly"));
});

/* The map draws its buttons once, and the switcher and the foot line are the
   page root's: every one of them has to say itself again on the switch, and
   the selection button's count too. */
test("the planes' own words follow the switch", async ({ page }) => {
  await openArtefact(page, PAGE);
  const to = other(lang()) as Lang;
  const say = sayer(to);
  await expect(page.locator("#btn-fit")).toHaveText(word("map.fit"));
  await page.evaluate(() => window.__kbdd.SEL.add(window.__kbdd.NODES[0].id));
  await page.evaluate(() => window.__kbdd.applyFilter());
  await expect(page.locator("#btn-sel")).toHaveText(word("map.selected", { n: 1 }));
  await page.locator("#btn-lang").click();
  await expect(page.locator("#btn-fit")).toHaveText(say("map.fit"));
  await expect(page.locator("#btn-reset")).toHaveText(say("map.layout"));
  await expect(page.locator("#btn-sel")).toHaveText(say("map.selected", { n: 1 }));
  await expect(page.locator("#planes button").first()).toHaveText(say("plane.map"));
  await expect(page.locator("#hint")).toHaveText(say("plane.map_hint"));
});

/* Every fixture declares no language, so the base language every other spec
   sees is English. A base that declares Russian opens in Russian for a person
   who has chosen nothing, and offers English on the switch. In the
   `ru` project the person has already chosen Russian, so the answer is the
   same there. */
test("a base that declares Russian opens in Russian", async ({ page }) => {
  const dir = scratch();
  makeBase(dir, { notes: { "README.md": "# База\n\n[Заметка](notes/a.md)\n",
                           "notes/a.md": "---\ntype: note\n---\n\n# Заметка\n" }, name: "russian" });
  const file = path.join(dir, BASE_FILE);
  writeFileSync(file, `language: ru\n${readFileSync(file, "utf8")}`, "utf8");
  execFileSync(process.execPath, [path.join(ROOT, "shell/cli.ts"), "spa", dir], { stdio: "ignore" });
  const built = path.join(dir, ".kbdd/kb.html");
  expect(readFileSync(built, "utf8")).toContain('<html lang="ru">');
  expect(await openAt(page, "file://" + built)).toEqual([]);
  expect(await spoken(page)).toBe("ru");
  await expect(page.locator("#btn-lang")).toHaveText("EN");
  await expect(page.locator("#btn-fit")).toHaveText(sayer("ru")("map.fit"));
});

/* A base may declare a language the tool has no words for. It passes
   `kbdd check`, its file says the language it is written in, and its page
   opens in English for a person who has chosen nothing. In the `ru` project
   the person has chosen Russian, and the choice still wins. */
test("a base that declares German passes check and opens in English", async ({ page }) => {
  const dir = scratch();
  makeBase(dir, { notes: { "README.md": "# Basis\n\n[Notiz](notes/a.md)\n",
                           "notes/a.md": "---\ntype: note\n---\n\n# Notiz\n" }, name: "german" });
  const file = path.join(dir, BASE_FILE);
  writeFileSync(file, `language: de\n${readFileSync(file, "utf8")}`, "utf8");
  const cli = path.join(ROOT, "shell/cli.ts");
  execFileSync(process.execPath, [cli, "build", dir], { stdio: "ignore" });
  const checked = execFileSync(process.execPath, [cli, "check", dir], { encoding: "utf8" });
  expect(checked).toMatch(/^ {2}ok {2}german/);
  expect(checked).not.toContain("lang");
  execFileSync(process.execPath, [cli, "spa", dir], { stdio: "ignore" });
  const built = path.join(dir, ".kbdd/kb.html");
  expect(readFileSync(built, "utf8")).toContain('<html lang="de">');
  expect(await openAt(page, "file://" + built)).toEqual([]);
  expect(await spoken(page)).toBe(lang());
  await expect(page.locator("#btn-fit")).toHaveText(word("map.fit"));
  await expect(page.locator("#btn-lang")).toHaveText(other(lang()).toUpperCase());
});
