/* The reader in a browser: opening notes into tabs, links in the prose,
   editing, selecting text, the diagrams inside a note, and the tabs from the
   keyboard. */
import { test, expect, word } from "./words.ts";
import type { Page } from "@playwright/test";
import { openArtefact, payload, url } from "./helpers.ts";

const NOTES = payload(".kbdd/kb.html").notes;
/* A base whose notes link into a neighbour; in a built file no neighbour has
   an address, because there is no server behind it to go to (ADR-0007). */
const NEIGHBOURLY = "tests-e2e/atlas-fixture/.kbdd/kb.html";

test.beforeEach(async ({ page }) => {
  const errors = await openArtefact(page, ".kbdd/kb.html");
  expect(errors).toEqual([]);
});

/** Clicks a node the way a person does: press and release without moving. */
const clickNode = async (page: Page, index: number) => {
  const p = await page.evaluate((i) => {
    const c = document.querySelectorAll<SVGGElement>("#nodes .node circle")[i];
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, index);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
};

/** Clicks a node by name, for when an index is not enough to know what is hit. */
const clickNodeById = async (page: Page, id: string) => {
  const p = await page.evaluate((wanted) => {
    const c = document.querySelector(`#nodes .node[data-id="${CSS.escape(wanted)}"] circle`)!;
    const r = c.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, id);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
};

/** Waits for the panel to finish sliding in, so what it covers stops moving. */
const readerSettled = (page: Page) =>
  page.waitForFunction(() => {
    const el = document.querySelector<HTMLElement>("#reader")!;
    return Math.abs(el.getBoundingClientRect().left - (innerWidth - el.offsetWidth)) < 1;
  });

/**
 * Nodes the open reader does not cover.
 *
 * A click on a node underneath the panel lands on the panel and does nothing.
 * Which nodes those are depends on the viewport, and — while the panel is still
 * sliding — on how fast the machine is: a test that ignores this passes on its
 * own and fails under parallel workers for that reason alone.
 */
const reachable = (page: Page, count: number) =>
  page.evaluate((n) => {
    const out: string[] = [];
    for (const g of document.querySelectorAll<SVGGElement>("#nodes .node")){
      const c = g.querySelector("circle")!;
      const r = c.getBoundingClientRect();
      if (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === c)
        out.push(g.dataset.id!);
      if (out.length === n) break;
    }
    return out;
  }, count);

const tabs = (page: Page) => page.locator("#tabs .tab");

/* The panel slides in, and `open` is on it from the first frame. A box read
   before the transition finishes is where the panel is going to be, and a click
   at that point lands on the map behind it — which looks exactly like a click
   the page ignored. */
const settled = (page: Page) =>
  expect.poll(async () => Math.round((await page.locator("#reader").boundingBox())!.x))
    .toBeLessThan(900);

test("clicking a node opens the reader on that note", async ({ page }) => {
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  await clickNode(page, 0);

  await expect(page.locator("#reader")).toHaveClass(/open/);
  await expect(tabs(page)).toHaveCount(1);

  const shown = await page.locator("#rpath").innerText();
  expect(NOTES.map((n) => n.path)).toContain(shown);
  /* The tab is named by the note's title, and the body is the note's prose. */
  const note = NOTES.find((n) => n.path === shown)!;
  await expect(tabs(page).first()).toContainText(note.title);
  expect(await page.locator("#body").innerText()).not.toBe("");
});

/* Opening a note from anywhere but the map brings its node into view, a quarter
   in from the left where the reader does not cover it. The reader asks the
   host and the map answers, and nothing else would notice the answer
   going missing. */
test("a note opened from outside the map brings its node into view", async ({ page }) => {
  const id = NOTES[NOTES.length - 1].id;
  await page.evaluate((wanted) => window.__kbdd.open(wanted), id);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  const off = await page.evaluate((wanted) => {
    const { view, NODES } = window.__kbdd;
    const nd = NODES.find((n) => n.id === wanted)!;
    const svg = document.getElementById("svg")!.getBoundingClientRect();
    return { dx: Math.abs(nd.x * view.k + view.x - svg.width * 0.24),
             dy: Math.abs(nd.y * view.k + view.y - svg.height / 2) };
  }, id);
  expect(off.dx).toBeLessThan(1);
  expect(off.dy).toBeLessThan(1);
});

/* A node clicked on the map is already where the person is looking: the camera
   stays, or the map would jump out from under the pointer. */
test("a note opened from its node leaves the camera where it was", async ({ page }) => {
  const camera = () => page.evaluate(() => ({ ...window.__kbdd.view }));
  const before = await camera();
  await clickNode(page, 0);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  expect(await camera()).toEqual(before);
});

test("a second note opens beside the first, and reopening focuses instead of duplicating", async ({ page }) => {
  /* Two nodes chosen while the panel is open and settled, so every click in the
     sequence below lands on the node it names rather than on the reader. */
  await clickNode(page, 0);
  await readerSettled(page);
  const [a, b] = await reachable(page, 2);
  expect(b).toBeDefined();
  await page.click("#btn-close");
  await expect(tabs(page)).toHaveCount(0);

  await clickNodeById(page, a);
  const first = await page.locator("#rpath").innerText();
  await clickNodeById(page, b);
  await expect(tabs(page)).toHaveCount(2);
  const second = await page.locator("#rpath").innerText();
  expect(second).not.toBe(first);

  await clickNodeById(page, a);
  await expect(tabs(page)).toHaveCount(2);
  expect(await page.locator("#rpath").innerText()).toBe(first);
  await expect(page.locator("#tabs .tab.on")).toHaveCount(1);
});

test("closing a tab leaves the rest, and closing the last one closes the reader", async ({ page }) => {
  /* By name, not by index. Two nodes at the front of the list are two nodes only
     as long as neither covers the other, and how they fall depends on how many
     there are: one more note is enough to put these two on one spot, and
     both clicks then open one note. `reachable` asks the page which nodes are
     actually on top, which is the question the click is about. */
  await clickNode(page, 0);
  await readerSettled(page);
  const [a, b] = await reachable(page, 2);
  expect(b).toBeDefined();
  await page.click("#btn-close");
  await expect(tabs(page)).toHaveCount(0);

  await clickNodeById(page, a);
  await clickNodeById(page, b);
  await expect(tabs(page)).toHaveCount(2);

  await tabs(page).first().locator(".x").click();
  await expect(tabs(page)).toHaveCount(1);
  await expect(page.locator("#reader")).toHaveClass(/open/);
  expect(await page.locator("#body").innerText()).not.toBe("");

  await tabs(page).first().locator(".x").click();
  await expect(tabs(page)).toHaveCount(0);
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
});

test("the close button empties the reader entirely", async ({ page }) => {
  await clickNode(page, 0);
  await clickNode(page, 1);
  await page.click("#btn-close");
  await expect(page.locator("#reader")).not.toHaveClass(/open/);
  await expect(tabs(page)).toHaveCount(0);
});

test("clicking a link in the prose opens that note in a new tab", async ({ page }) => {
  /* Start from a note that actually links somewhere, so the test is about the
     click rather than about which note happened to be first. */
  const id = await page.evaluate(() => {
    const { DATA } = window.__kbdd;
    return (DATA.notes.find((n) => n.links.length) || DATA.notes[0]).id;
  });
  await page.evaluate((s) => window.__kbdd.open(s, false), id);
  await expect(tabs(page)).toHaveCount(1);

  /* The attribute is what makes a link navigable, so it is what the test asks
     for. Naming the classes that are *not* navigable is a list that grows: a
     link into another corpus is inert too, and it is neither dead nor broken. */
  await page.locator("#body a.wl[data-wl]").first().click();
  await expect(tabs(page)).toHaveCount(2);
  const opened = await page.locator("#rpath").innerText();
  expect(NOTES.map((n) => n.path)).toContain(opened);
});

/* A link to a note is a real address: the keyboard reaches it, Enter
   opens the note here, and the address is the page's own form for that note,
   so a middle click or a copy takes it elsewhere. */
test("a link to a note is reached from the keyboard and opens with Enter", async ({ page }) => {
  const id = await page.evaluate(() => {
    const { DATA } = window.__kbdd;
    return (DATA.notes.find((n) => n.links.length) || DATA.notes[0]).id;
  });
  await page.evaluate((s) => window.__kbdd.open(s, false), id);
  const link = page.locator("#body a.wl[data-wl]").first();
  const to = await link.getAttribute("data-wl");
  await expect(link).toHaveAttribute("href", `?note=${encodeURIComponent(to!)}`);
  expect(await link.evaluate((a) => (a as HTMLAnchorElement).tabIndex)).toBe(0);
  const before = page.url();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(tabs(page)).toHaveCount(2);
  await expect(page.locator("#rpath")).toHaveText(to!);
  /* Opened in the page, not loaded: the address moved by the history, and the
     tabs held before the press are still there. */
  expect(new URL(page.url()).searchParams.get("note")).toBe(to);
  expect(new URL(page.url()).pathname).toBe(new URL(before).pathname);
});

/* Every control of the panel has a name a screen reader says, from the words:
   a sign such as ✕ is no name. */
test("the reader's controls are named in the page's words", async ({ page }) => {
  await clickNode(page, 0);
  await expect(page.locator("#btn-close")).toHaveAttribute("aria-label", word("reader.close_all"));
  await expect(page.getByRole("button", { name: word("reader.close_all") })).toHaveCount(1);
  await page.click("#btn-edit");
  await expect(page.getByRole("textbox", { name: word("reader.source") })).toBeVisible();
});

/* A heading is a place a link can name: the note opens at it. */
test("a link to a section opens the note at that heading", async ({ page }) => {
  const found = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const host = document.createElement("div");
    /* A long note, so its last heading starts out of view. */
    for (const n of [...DATA.notes].sort((a, b) => b.body.length - a.body.length)){
      host.innerHTML = md(n.body, n.path);
      const last = [...host.querySelectorAll("h2, h3")].at(-1);
      if (last) return { id: n.id, heading: last.id };
    }
    return null;
  });
  expect(found).not.toBeNull();
  expect(found!.heading).toMatch(/^section-./);
  await page.evaluate(({ id, heading }) => window.__kbdd.open(id, false, heading.replace(/^section-/, "")), found!);
  await expect(page.locator(`#body [id="${found!.heading}"]`)).toBeInViewport();
});

/* Neither base a fresh clone has holds a dead link, and a test that looks
   for one would skip on every run. The note is given one here, in the page's
   own data, so the reader's answer to it is asked every time. */
test("a dead link is inert: it neither opens a tab nor pretends to work", async ({ page }) => {
  const id = await page.evaluate(() => {
    const note = window.__kbdd.DATA.notes[0];
    note.body += "\n\n[nowhere](no-such-note-anywhere.md)\n";
    return note.id;
  });
  await page.evaluate((s) => window.__kbdd.open(s, false), id);
  const dead = page.locator("#body a.wl.dead");
  await expect(dead).toHaveCount(1);
  await dead.click();
  await expect(tabs(page)).toHaveCount(1);
  await expect(dead).not.toHaveAttribute("href", /./);
});

/* The tool's own base links into no other base, so this is asked of the atlas
   fixture's page, whose notes link into its neighbour. */
test("a link into another base says which base, and does not pretend to open it",
  async ({ page }) => {
  await openArtefact(page, NEIGHBOURLY);
  const found = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const host = document.createElement("div");
    for (const n of DATA.notes) {
      host.innerHTML = md(n.body, n.path);
      const other = host.querySelector("a.wl.other");
      if (other) return { id: n.id, title: other.getAttribute("title") };
    }
    return null;
  });
  expect(found).not.toBeNull();
  /* Not a link to nowhere and not a dead one: the note at the far end exists and
     `kbdd check` answers for it. Nor does it open — this is a file somebody was
     given, and there is no base at the other end of it to open (ADR-0007). */
  expect(Object.keys(payload(NEIGHBOURLY).bases).some((name) => found!.title!.includes(name))).toBe(true);
  await page.evaluate((s) => window.__kbdd.open(s, false), found!.id);
  const other = page.locator("#body a.wl.other").first();
  await expect(other).toHaveCount(1);
  await other.click();
  await expect(tabs(page)).toHaveCount(1);
  await expect(other).not.toHaveAttribute("href", /./);
});

test.describe("editing", () => {
  test("edit mode swaps the prose for the raw markdown of the same note", async ({ page }) => {
    await clickNode(page, 0);
    const path = await page.locator("#rpath").innerText();
    await expect(page.locator("#edit")).toBeHidden();

    await page.click("#btn-edit");
    await expect(page.locator("#edit")).toBeVisible();
    expect(await page.locator("#edit").inputValue()).toBe(NOTES.find((n) => n.path === path)!.body);

    await page.click("#btn-edit");
    await expect(page.locator("#edit")).toBeHidden();
  });

  test("a page opened from a file says it is read-only rather than failing silently", async ({ page }) => {
    await clickNode(page, 0);
    const status = await page.locator("#status").innerText();
    expect(status.length).toBeGreaterThan(0);
    /* In the viewport, not merely written: an assertion about the text alone
       passes while #status sits inside the reader panel, which is translated
       off-screen until opened. See feedback.spec.ts. */
    await expect(page.locator("#status")).toBeInViewport();

    await page.click("#btn-save");
    /* Nothing is connected, so saving must explain itself, not look like it worked. */
    await expect(page.locator("#status")).not.toHaveText("");
    await expect(page.locator("#status")).toBeInViewport();
  });

  test("Escape leaves edit mode and then closes the reader", async ({ page }) => {
    await clickNode(page, 0);
    await page.click("#btn-edit");
    await expect(page.locator("#edit")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("#edit")).toBeHidden();
    await expect(page.locator("#reader")).not.toHaveClass(/open/);
  });
});

test("the reader is the only place whose text can be selected", async ({ page }) => {
  /* Everything around it is controls, and a finger dragging across one would
     highlight its words instead of moving the map — the hint under the map
     worst of all, because it is the only prose out there and reads as a legend.
     Asked of the computed style rather than of a real selection: starting one
     with a finger is the browser's own gesture and does not happen headless, so
     a test that dragged and looked at getSelection() would pass either way. */
  await clickNode(page, 0);
  const rule = (sel: string) => page.evaluate((s) =>
    getComputedStyle(document.querySelector(s)!).webkitUserSelect, sel);

  for (const sel of ["#stage", "#bar", "#chips", "#foot", "#hint", "#status", "#mini"])
    expect([sel, await rule(sel)]).toEqual([sel, "none"]);
  for (const sel of ["#reader", "#body", "#rpath"])
    expect([sel, await rule(sel)]).toEqual([sel, "text"]);
});

test("a selection outside the reader is refused before it begins", async ({ page }) => {
  /* The stylesheet refuses the words; this refuses the act. iOS asks for it on a
     press that stays put — which is how the one-handed zoom starts — and answers
     itself with the system's Copy / Look Up bar over a selection nobody asked
     for. Dispatched rather than gestured: making that bar appear needs iOS, and
     what is under test is this page's answer, not the bar. */
  await clickNode(page, 0);
  const refused = (sel: string) => page.evaluate((s) =>
    !document.querySelector(s)!.dispatchEvent(
      new Event("selectstart", { bubbles: true, cancelable: true })), sel);

  for (const sel of ["#svg", "#hint", "#bar"]) expect([sel, await refused(sel)]).toEqual([sel, true]);
  for (const sel of ["#body", "#rpath"]) expect([sel, await refused(sel)]).toEqual([sel, false]);
});

/* The two above ask about elements, and a real selection is not about one: the
   browser names the text node the words live in, and a text node has no
   `closest`. A guard that asks `ev.target.closest?.("#reader")` gets `undefined`
   from a node that cannot answer, reads it as «not in the reader», and refuses
   every selection in the panel. The two tests above stay green over that, because
   neither hands the guard the thing it fails on. */
test("a selection starting on the words themselves is not refused", async ({ page }) => {
  await clickNode(page, 0);
  const refused = await page.evaluate(() => {
    const node = document.querySelector("#body p")?.firstChild;
    if (!node || node.nodeType !== 3) throw new Error("no text node in the note");
    return !node.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }));
  });
  expect(refused).toBe(false);
});

test("and the words can actually be selected, not merely allowed to be",
  async ({ page }) => {
    await clickNode(page, 0);
    await settled(page);
    /* Aimed at the middle of a word, measured, rather than at a fixed offset:
       forty pixels in lands inside a long word in one language and, in
       another, on the space after a short one, where a double click
       selects only the space. */
    const at = await page.evaluate(() => {
      const text = document.querySelector("#body p")?.firstChild;
      if (!text || text.nodeType !== 3) throw new Error("no text node in the note");
      const word = /\S{3,}/.exec((text as Text).data);
      if (!word) throw new Error("no word to select in the note");
      const range = document.createRange();
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const r = range.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.dblclick(at.x, at.y);
    const got = await page.evaluate(() => String(getSelection()));
    expect(got.trim().length).toBeGreaterThan(0);
  });

/* The gesture every browser has taught for a tab, and the cross is a small
   target — nine pixels of it, at the end of a name that can be long. */
test("the middle button closes a tab, anywhere on it", async ({ page }) => {
  await clickNode(page, 0);
  await expect(tabs(page)).toHaveCount(1);
  await settled(page);
  const box = (await tabs(page).first().boundingBox())!;
  await page.mouse.click(box.x + 10, box.y + box.height / 2, { button: "middle" });
  await expect(tabs(page)).toHaveCount(0);
});

/* And no other button does. The left one never reaches `auxclick` at all, so a
   guard inside it looks redundant until the right button arrives there too —
   which it does, and closing a tab on a context menu would be a fine way to lose
   a note while reaching for «copy». */
test("and no other button does", async ({ page }) => {
  await clickNode(page, 0);
  await settled(page);
  const box = (await tabs(page).first().boundingBox())!;
  const at = { x: box.x + 10, y: box.y + box.height / 2 };

  await page.mouse.click(at.x, at.y);
  await expect(tabs(page)).toHaveCount(1);

  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(tabs(page)).toHaveCount(1);
});

test("the slash key puts the cursor in search", async ({ page }) => {
  await page.keyboard.press("/");
  expect(await page.evaluate(() => document.activeElement!.id)).toBe("q");
  /* And the key itself must not end up in the field it just focused. */
  expect(await page.locator("#q").inputValue()).toBe("");
});

/* Except from a field, where it is a character: a path in a note is written
   with it, and a key that jumped to the search mid-word would eat one. */
test("and while a note is edited, the slash is typed into the note", async ({ page }) => {
  await clickNode(page, 0);
  await page.click("#btn-edit");
  await page.click("#edit");
  const before = await page.locator("#edit").inputValue();

  await page.keyboard.press("/");
  expect(await page.evaluate(() => document.activeElement!.id)).toBe("edit");
  expect((await page.locator("#edit").inputValue()).length).toBe(before.length + 1);
});

/* The reader is React, and a re-render must not lose text typed
   and not saved: the editor is reset only on a fresh showing — another
   note shown, a tab closed onto, a save. Leaving the source for the prose and
   coming back is none of those, and draws the panel twice. */
test("text typed in the source survives leaving it and coming back", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const id = await page.evaluate(() => window.__kbdd.NODES[0].id);
  await page.evaluate((id) => window.__kbdd.open(id), id);
  await page.click("#btn-edit");
  await page.fill("#edit", "набрано и не сохранено");
  await page.click("#btn-edit");
  await page.click("#btn-larger");
  await page.click("#btn-edit");
  await expect(page.locator("#edit")).toHaveValue("набрано и не сохранено");
});

/* The reader's store is read by the panel, not by the page's root: opening a
   note and switching a tab draw the panel and leave the root alone. */
test("opening a note and switching a tab do not render the page's root", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const before = await page.evaluate(() => window.__kbdd.renders);
  const [a, b] = await page.evaluate(() => window.__kbdd.NODES.slice(0, 2).map((n) => n.id));
  await page.evaluate((id) => window.__kbdd.open(id), a);
  await page.evaluate((id) => window.__kbdd.open(id), b);
  await page.locator("#tabs [role=tab]").first().click();
  await expect(page.locator("#tabs .tab.on")).toHaveCount(1);
  expect(await page.evaluate(() => window.__kbdd.renders)).toBe(before);
});

/* A diagram is drawn once into each placeholder of the note shown, and nothing
   of it is left when another note is shown and the first comes back. */
test("each placeholder holds one diagram, across notes shown in turn", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const [withOne, plain] = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const drawn = DATA.notes.find((n) => md(n.body, n.path).includes('class="diagram"'))!;
    const none = DATA.notes.find((n) => !md(n.body, n.path).includes('class="diagram"'))!;
    return [drawn.id, none.id];
  });
  const count = () => page.evaluate(() => ({
    spots: document.querySelectorAll("#body .diagram").length,
    drawn: document.querySelectorAll("#body .diagram > svg.dg").length,
    all: document.querySelectorAll("#body svg.dg").length,
  }));
  await page.evaluate((id) => window.__kbdd.open(id), withOne);
  await expect.poll(async () => (await count()).drawn).toBeGreaterThan(0);
  const first = await count();
  expect(first.drawn).toBe(first.spots);
  expect(first.all).toBe(first.spots);
  await page.evaluate((id) => window.__kbdd.open(id), plain);
  await expect.poll(async () => (await count()).all).toBe(0);
  await page.evaluate((id) => window.__kbdd.open(id), withOne);
  await expect.poll(async () => (await count()).drawn).toBe(first.spots);
  expect((await count()).all).toBe(first.spots);
});

/* A box in a note's diagram that names a note opens that note: the diagram
   does not know where a click leads, the reader hands it in. No
   diagram of this base names a note, so the test names one: the payload is the
   page's own object, read when the diagram is drawn. */
test("a box in a diagram that names a note opens it", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const found = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const holder = DATA.notes.find((n) => md(n.body, n.path).includes('class="diagram"'))!;
    const graph = md(holder.body, holder.path).match(/class="diagram" data-graph="([^"]+)"/)![1];
    const target = DATA.notes.find((n) => n.id !== holder.id)!;
    const box = DATA.graphs[graph].nodes[0];
    box.note = target.id;
    return { holder: holder.id, label: box.label, target: target.id };
  });
  await page.evaluate((id) => window.__kbdd.open(id), found.holder);
  await page.locator("#body .dg-node.linked", { hasText: found.label }).first().click();
  await expect.poll(() => page.evaluate(() => window.__kbdd.READING)).toBe(found.target);
});

/* The test hook draws into an element it is handed, and may be handed the same
   one twice: one diagram there, not two roots drawing into one place. */
test("a diagram drawn twice into one element is there once", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const drawn = await page.evaluate(() => {
    const { DATA, md, drawDiagram } = window.__kbdd;
    const n = DATA.notes.find((x) => md(x.body, x.path).includes('class="diagram"'))!;
    const id = md(n.body, n.path).match(/class="diagram" data-graph="([^"]+)"/)![1];
    const el = document.createElement("div");
    document.body.appendChild(el);
    drawDiagram(el, id);
    drawDiagram(el, id);
    return el.querySelectorAll("svg.dg").length;
  });
  expect(drawn).toBe(1);
});

/* The tabs follow the WAI-ARIA tabs pattern, with manual activation:
   arrows move the focus along the list and Enter or Space shows the tab,
   because showing a tab is a visit and goes into the history — moved through
   on the way to another, three tabs would be three entries. */
test.describe("the tabs from the keyboard", () => {
  const opened = async (page: Page, n: number) => {
    const ids = NOTES.slice(0, n).map((x) => x.id);
    for (const id of ids) await page.evaluate((id) => window.__kbdd.open(id), id);
    await expect(tabs(page)).toHaveCount(n);
    return ids;
  };
  const focused = (page: Page) => page.evaluate(() => {
    const el = document.activeElement!;
    const all = [...document.querySelectorAll("#tabs [role=tab]")];
    return { role: el.getAttribute("role"), at: all.indexOf(el), close: el.classList.contains("x") };
  });

  test("Tab reaches the tab that is shown, and only that one", async ({ page }) => {
    const ids = await opened(page, 3);
    await page.evaluate((id) => window.__kbdd.open(id), ids[1]);
    await page.locator("#btn-smaller").focus();
    await page.keyboard.press("Shift+Tab");
    expect(await focused(page)).toMatchObject({ close: true });
    await page.keyboard.press("Shift+Tab");
    expect(await focused(page)).toEqual({ role: "tab", at: 1, close: false });
    await page.keyboard.press("Shift+Tab");
    expect((await focused(page)).role).not.toBe("tab");
  });

  test("arrows move along the tabs and round, Home and End go to the ends, Enter and Space show", async ({ page }) => {
    await opened(page, 3);
    await page.locator("#tabs [role=tab]").nth(2).focus();
    await page.keyboard.press("ArrowLeft");
    expect((await focused(page)).at).toBe(1);
    expect(await page.evaluate(() => window.__kbdd.ACTIVE)).toBe(2);
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => window.__kbdd.ACTIVE)).toBe(1);
    await expect(page.locator("#tabs [role=tab]").nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect((await focused(page)).at).toBe(0);
    await page.keyboard.press("ArrowLeft");
    expect((await focused(page)).at).toBe(2);
    await page.keyboard.press("Home");
    expect((await focused(page)).at).toBe(0);
    await page.keyboard.press(" ");
    expect(await page.evaluate(() => window.__kbdd.ACTIVE)).toBe(0);
    await page.keyboard.press("End");
    expect((await focused(page)).at).toBe(2);
  });

  test("Delete closes the focused tab, and the focus stays in the list", async ({ page }) => {
    await opened(page, 3);
    await page.locator("#tabs [role=tab]").nth(2).focus();
    await page.keyboard.press("Delete");
    await expect(tabs(page)).toHaveCount(2);
    expect(await focused(page)).toMatchObject({ role: "tab", at: 1 });
  });

  test("the cross is a button: Enter on it closes its tab", async ({ page }) => {
    await opened(page, 2);
    await page.locator("#tabs [role=tab][aria-selected=true]").focus();
    await page.keyboard.press("Tab");
    expect(await focused(page)).toMatchObject({ close: true });
    await page.keyboard.press("Enter");
    await expect(tabs(page)).toHaveCount(1);
    expect(await focused(page)).toMatchObject({ role: "tab", at: 0 });
  });
});

/* And from the keyboard: a box that opens a note is a button, so it
   takes the focus and Enter or Space opens the note; a box that names no
   note is not a control and is left out of the Tab order. */
test("a box in a diagram that names a note opens it from the keyboard", async ({ page }) => {
  await openArtefact(page, ".kbdd/kb.html");
  const found = await page.evaluate(() => {
    const { DATA, md } = window.__kbdd;
    const holder = DATA.notes.find((n) => md(n.body, n.path).includes('class="diagram"'))!;
    const graph = md(holder.body, holder.path).match(/class="diagram" data-graph="([^"]+)"/)![1];
    const [first, second] = DATA.notes.filter((n) => n.id !== holder.id);
    const box = DATA.graphs[graph].nodes[0];
    box.note = first.id;
    return { holder: holder.id, label: box.label, plain: DATA.graphs[graph].nodes[1].label, first: first.id, second: second.id };
  });
  for (const key of ["Enter", " "]){
    await page.evaluate((id) => window.__kbdd.open(id), found.holder);
    const box = page.locator("#body .dg-node.linked", { hasText: found.label }).first();
    await box.focus();
    await expect(box).toBeFocused();
    await page.keyboard.press(key);
    await expect.poll(() => page.evaluate(() => window.__kbdd.READING)).toBe(found.first);
  }
  await page.evaluate((id) => window.__kbdd.open(id), found.holder);
  const plain = page.locator("#body .dg-node:not(.linked)", { hasText: found.plain }).first();
  expect(await plain.evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
  expect(await plain.evaluate((el) => el.tagName)).toBe("DIV");
});

/* The bar's own tools stay in reach while a note is read. With the reader over
   the right end of the bar, where the theme and the language are, neither can
   be clicked while a note is open. Clicked with the mouse, as a person does: a
   click dispatched from script would reach a button the reader covers. At the
   width of a phone too, where the reader takes the whole width and the bar
   wraps. */
for (const width of [1280, 390]){
  test(`the theme and the language can be clicked with the reader open, ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(url(".kbdd/kb.html") + "?note=" + encodeURIComponent(NOTES[0].id));
    await expect(page.locator("#reader")).toHaveClass(/open/);
    await readerSettled(page);

    const theme = await page.getAttribute("html", "data-theme");
    await page.locator("#btn-theme").click({ timeout: 3000 });
    expect(await page.getAttribute("html", "data-theme")).not.toBe(theme);

    const lang = await page.getAttribute("html", "lang");
    await page.locator("#btn-lang").click({ timeout: 3000 });
    await expect(page.locator("html")).not.toHaveAttribute("lang", lang!);
    await expect(page.locator("#reader")).toHaveClass(/open/);
  });
}
