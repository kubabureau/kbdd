/*
 * The renderer is exercised through the page's own md(), with input written
 * here rather than hunted for in the base. A test that goes looking for a table
 * in the real notes passes for as long as someone happens to have written one.
 */

import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact, payload } from "./helpers.ts";

const NOTES = payload(".kbdd/kb.html").notes;
const BASE = NOTES.find((n) => n.path.includes("/"))?.path ?? NOTES[0].path;

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(errors).toEqual([]);
});

const render = (page: Page, src: string, base = BASE) =>
  page.evaluate(([s, b]) => window.__kbdd.md(s, b), [src, base]);

test("frontmatter is stripped, not printed", async ({ page }) => {
  const html = await render(page, "---\ntype: function\nid: x\n---\n\n# Заголовок\n");
  /* A heading carries an id since a link can name it. */
  expect(html).toContain("<h1 id=");
  expect(html).not.toContain("type: function");
});

test("headings, emphasis and strikethrough", async ({ page }) => {
  const html = await render(page, "## Второй\n\n**жирный** и *косой* и ~~вычеркнутый~~\n");
  expect(html).toContain("<h2 id=");
  expect(html).toContain("<strong>жирный</strong>");
  expect(html).toContain("<em>косой</em>");
  expect(html).toContain("<del>вычеркнутый</del>");
});

test("tables render as tables", async ({ page }) => {
  const html = await render(page, "| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n");
  expect(html).toContain("<table");
  expect((html.match(/<tr/g) || []).length).toBeGreaterThanOrEqual(3);
});

test("task lists render as checkboxes, checked and unchecked", async ({ page }) => {
  const html = await render(page, "- [ ] не сделано\n- [x] сделано\n");
  expect((html.match(/<input type="checkbox"/g) || []).length).toBe(2);
  expect(html).toContain("checked");
});

test("fenced code is code, and what is inside it is not markup", async ({ page }) => {
  const html = await render(page, "```\n<b>не тег</b>\n```\n");
  expect(html).toContain("<pre");
  expect(html).toContain("&lt;b&gt;");
  expect(html).not.toContain("<b>не тег</b>");
});

test("html written in a note is shown, not executed", async ({ page }) => {
  const html = await render(page, "<img src=x onerror=alert(1)>\n");
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
});

test.describe("code spans", () => {
  test("a code span survives with its contents untouched", async ({ page }) => {
    const html = await render(page, "значение `--text-h1: 25px` в токенах\n");
    expect(html).toContain("<code>--text-h1: 25px</code>");
  });

  /* The defect this pins: a comment holding `--text-h1:` parsed as a
     declaration, and a page that prints prose where a size belongs. */
  test("markup inside a code span is not interpreted", async ({ page }) => {
    const html = await render(page, "`**не жирный**` но **жирный**\n");
    expect(html).toContain("<code>**не жирный**</code>");
    expect(html).toContain("<strong>жирный</strong>");
  });

  test("a link inside a code span stays text", async ({ page }) => {
    const html = await render(page, "`[текст](README.md)` рядом с прозой\n");
    expect(html).toContain("<code>[текст](README.md)</code>");
    expect(html).not.toContain('class="wl"');
  });
});

test.describe("links", () => {
  test("an external link opens away from the reader", async ({ page }) => {
    const html = await render(page, "[сайт](https://example.com/x)\n");
    expect(html).toContain('href="https://example.com/x"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
  });

  test("a relative .md link becomes an internal link carrying its resolved path", async ({ page }) => {
    /* Both notes are real, and the link is written the way a note writes it. */
    const target = NOTES.find((n) => n.path !== BASE && !n.path.includes("/")) ?? NOTES[0];
    const up = BASE.includes("/") ? "../".repeat(BASE.split("/").length - 1) : "";
    const html = await render(page, `[туда](${up}${target.path})\n`);
    expect(html).toContain('class="wl"');
    expect(html).toContain(`data-wl="${target.path}"`);
    expect(html).not.toContain("dead");
  });

  test("a link to a note that does not exist is marked dead, not silently live", async ({ page }) => {
    const html = await render(page, "[в никуда](no-such-note-here.md)\n");
    expect(html).toContain("wl dead");
    expect(html).not.toContain("data-wl");
  });

  /* Two ways for a cross-base link to go nowhere, and the reader has to tell
     them apart or the person tries to fix the wrong thing (ADR-0008). `bases`
     is the object the page was configured with, so setting a name here is what
     the payload would have done. */
  test("a link into a base that is here but shut reads as a note living elsewhere",
    async ({ page }) => {
      const html = await page.evaluate(() => {
        window.__kbdd.DATA.bases.shut = null;
        return window.__kbdd.md("[туда](shut:kb/x.md)", "README.md");
      });
      expect(html).toContain('class="wl other"');
      expect(html).not.toContain("absent");
      expect(html).not.toContain("href=");
      expect(html).toContain(word("markdown.in_base", { base: "shut" }));
      expect(html).not.toContain(word("markdown.in_base_absent", { base: "shut" }));
    });

  test("a link into a base this machine does not have says so, and is muted",
    async ({ page }) => {
      const html = await page.evaluate(() => {
        window.__kbdd.DATA.bases.gone = false;
        return window.__kbdd.md("[туда](gone:kb/x.md)", "README.md");
      });
      expect(html).toContain('class="wl other absent"');
      expect(html).toContain(word("markdown.in_base_absent", { base: "gone" }));
      expect(html).not.toContain("href=");

      /* Muted is a fact about the page, not about the class name: the rule has
         to exist and it has to change the colour. */
      const [absent, near] = await page.evaluate(() => {
        const host = document.createElement("div");
        host.id = "body";
        host.innerHTML = '<a class="wl other absent">a</a><a class="wl other">b</a>';
        document.body.append(host);
        const read = (el: Element) => getComputedStyle(el).color;
        return [read(host.children[0]), read(host.children[1])];
      });
      expect(absent).not.toBe(near);
    });

  /* A link to a section of the same note opens that note at the heading:
     it names the note it is drawn in, and the section it points at. */
  test("an anchor-only link points at a section of the same note", async ({ page }) => {
    const html = await render(page, "[сюда](#раздел)\n");
    expect(html).toContain('data-at="раздел"');
    expect(html).toContain('class="wl"');
  });

  test("the reader resolves links exactly as the map does", async ({ page }) => {
    /* The same rules in core/links.ts and core/markdown.ts: if they diverged,
       the map and the reader would disagree about which notes are connected. */
    const mismatched = await page.evaluate(() => {
      const { DATA, md } = window.__kbdd;
      const bad = [];
      for (const n of DATA.notes) {
        const rendered = new Set(
          [...md(n.body, n.path).matchAll(/data-wl="([^"]+)"/g)].map((m) => m[1]));
        for (const l of n.links) if (!rendered.has(l)) bad.push(`${n.path} -> ${l}`);
      }
      return bad;
    });
    expect(mismatched).toEqual([]);
  });
});

test.describe("diagrams", () => {
  test("a generated block becomes a drawn diagram, not a code listing", async ({ page }) => {
    const withDiagram = await page.evaluate(() => {
      const { DATA, md } = window.__kbdd;
      const n = DATA.notes.find((x) => md(x.body, x.path).includes('class="diagram"'));
      return n ? { path: n.path, html: md(n.body, n.path) } : null;
    });
    expect(withDiagram).not.toBeNull();
    expect(withDiagram!.html).toContain("data-graph=");
  });

  test("the drawn diagram is inline svg with boxes, edges and one arrow marker", async ({ page }) => {
    const shape = await page.evaluate(() => {
      const { DATA, md, drawDiagram } = window.__kbdd;
      const n = DATA.notes.find((x) => md(x.body, x.path).includes('class="diagram"'))!;
      const host = document.createElement("div");
      host.innerHTML = md(n!.body, n!.path);
      document.body.appendChild(host);
      const d = host.querySelector<HTMLElement>(".diagram")!;
      drawDiagram(d, d.dataset.graph!);
      const svg = d.querySelector("svg")!;
      const vb = svg.getAttribute("viewBox")!.split(/\s+/).map(Number);
      return {
        boxes: d.querySelectorAll(".dg-node").length,
        edges: d.querySelectorAll(".dg-edge").length,
        markers: d.querySelectorAll("marker").length,
        width: vb[2], height: vb[3],
      };
    });
    expect(shape.boxes).toBeGreaterThan(1);
    expect(shape.edges).toBeGreaterThan(0);
    expect(shape.markers).toBe(1);
    expect(shape.width).toBeGreaterThan(0);
    expect(shape.height).toBeGreaterThan(0);
  });

  /* An id is the document's, not the drawing's: two diagrams that both declare
     `dg-arrow` are two elements with one id, and each arrow points at
     whichever the browser finds first. */
  test("two diagrams on one page each point their arrows at their own marker", async ({ page }) => {
    const drawn = await page.evaluate(() => {
      const { DATA, md, drawDiagram } = window.__kbdd;
      const n = DATA.notes.find((x) => md(x.body, x.path).includes('class="diagram"'))!;
      const graph = md(n.body, n.path).match(/class="diagram" data-graph="([^"]+)"/)![1];
      const svgs = [0, 1].map(() => {
        const el = document.createElement("div");
        document.body.appendChild(el);
        drawDiagram(el, graph);
        return el.querySelector("svg")!;
      });
      return {
        ids: svgs.map((svg) => svg.querySelector("marker")!.id),
        own: svgs.every((svg) => [...svg.querySelectorAll(".dg-edge")].every((ln) => {
          const at = ln.getAttribute("marker-end")!.match(/^url\(#(.+)\)$/)![1];
          return svg.querySelector("marker")!.id === at && document.querySelectorAll(`[id="${at}"]`).length === 1;
        })),
      };
    });
    expect(drawn.ids[0]).not.toBe(drawn.ids[1]);
    expect(drawn.own).toBe(true);
  });

  test("no diagram library is embedded — the drawing is ours", async ({ page }) => {
    const html = await page.evaluate(() => document.documentElement.outerHTML.length);
    expect(html).toBeGreaterThan(0);
    const hasMermaid = await page.evaluate(() => "mermaid" in window);
    expect(hasMermaid).toBe(false);
  });

  test("neither html comments nor the generator markers leak into the prose", async ({ page }) => {
    const leaked = await page.evaluate(() => {
      const { DATA, md } = window.__kbdd;
      const host = document.createElement("div");
      const bad = [];
      for (const n of DATA.notes) {
        host.innerHTML = md(n.body, n.path);
        /* Code is excluded on purpose: the notes that explain the markers quote
           them, and quoting a marker is the documentation working, not leaking. */
        for (const c of host.querySelectorAll("code, pre")) c.remove();
        const text = host.textContent;
        if (/kbdd:(begin|end)/.test(text)) bad.push(`${n.path}: marker`);
        if (text.includes("<!--")) bad.push(`${n.path}: comment`);
      }
      return bad;
    });
    expect(leaked).toEqual([]);
  });
});
