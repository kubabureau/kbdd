/* Every built page opens from a file and reaches no network, and tells a
   project nothing it cannot run. */
import { test, expect } from "./words.ts";
/* Two lists: `BUILT_PAGES` is every built page this suite opens, `BUILT` is
   where a built file of a given kind lands. */
import { BUILT, KBDD } from "../shell/paths.ts";
import { BUILT_PAGES, chrome, exists, openArtefact, payload, read, url } from "./helpers.ts";

/* Rule one of the whole project: an artefact opens on a double click and does
   not reach the network. Everything else is built on top of that, so it is
   checked on every artefact the build produces, not just on the base page. */
for (const rel of BUILT_PAGES) {
  test.describe(rel, () => {
    test("no external script or stylesheet", () => {
      const html = chrome(rel);
      expect(html).not.toMatch(/<script[^>]+\bsrc\s*=/i);
      expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    });

    test("no remote urls in markup or css", () => {
      expect(chrome(rel)).not.toMatch(/(src|href)\s*=\s*["']https?:/i);
      expect(chrome(rel)).not.toMatch(/url\(\s*["']?https?:/i);
    });

    test("no unreplaced template placeholders", () => {
      for (const p of ["__STYLES__", "__SCRIPTS__", "__TITLE__", "__CONTENT__", "__LANG__", "__PAYLOAD__"])
        expect(chrome(rel)).not.toContain(p);
    });

    /* A project has the tool installed as a command and no package.json of its
       own, so `npm run …` said to it names something it cannot run
       — in the status line of a page opened from a file, or any other text
       the tool puts around a page. The payload is the base's own
       prose and may quote what it likes; what is checked is what the tool put
       around it. */
    test("tells the project nothing it has no way to run", () => {
      expect(chrome(rel)).not.toMatch(/npm run/);
    });

    test("is text, not a binary accident", () => {
      expect(read(rel)).not.toContain("\u0000");
    });

    /* The regexes above say what the file looks like. This says what the browser
       actually does with it, which is the claim that matters. */
    test("requests nothing but itself", async ({ page }) => {
      const offsite: string[] = [];
      page.on("request", (r) => { if (!r.url().startsWith("file://")) offsite.push(r.url()); });
      await page.goto(url(rel));
      expect(offsite).toEqual([]);
    });

    test("boots with no script errors", async ({ page }) => {
      const errors = await openArtefact(page, rel);
      expect(errors).toEqual([]);
    });
  });
}

test.describe("payload", () => {
  /* Parsing is the real placeholder check: an unreplaced __PAYLOAD__ is not JSON. */
  test(".kbdd/kb.html carries valid JSON", () => {
    expect(() => payload(".kbdd/kb.html")).not.toThrow();
  });

  test("note content cannot break out of its script tag", () => {
    const raw = read(".kbdd/kb.html").match(/<script id="payload"[^>]*>([\s\S]*?)<\/script>/)![1];
    expect(raw).not.toContain("</script");
  });
});

test("the base page is derived, and the repository says so", () => {
  /* kb.html embeds the whole base including money, so it is never committed.
     The rule lives in .gitignore; here it is checked, where a regression shows.

     Anchored to the root on purpose. Written bare, a rule for a built page
     also matches a template of the same name in templates/ — the source of
     the page, not the page — and keeps it out of the repository entirely.

     `.kbdd/` itself is versioned: `data/` is the source of truth and the layout
     lives in the repository (ADR-0005, ADR-0001). Only the built page inside it
     is ignored, which is what the first line says. */
  expect(read(".gitignore")).toMatch(new RegExp(`^/${BUILT.spa}$`.replace(/\./g, "\\."), "m"));
  expect(exists(`${KBDD}/data/base.yaml`)).toBe(true);
  expect(exists("templates/base.html")).toBe(true);
});
