/* Tests for the link layer: a reference that leads nowhere must fail the build.
 *
 *     node tests/links.test.ts
 *
 * A wikilink, resolved by stem, lets a note move without breaking anything.
 * Ordinary markdown links are relative, so a move breaks every reference into
 * the note - silently, unless something checks. That check
 * is the reason this layer exists, and most of what follows pins its edges.
 */
import "./machine-guard.ts";
import { execFileSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { looksLikeBase, noteLinks, noteTargets, placeTargets, resolveLink, sectionTargets }
  from "../core/links.ts";
import { dangling, readBase } from "../shell/read-base.ts";
import { ROOT, childFailure, connect, ok, report, temporary } from "./harness.ts";
import { REGISTRY } from "../shell/paths.ts";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

const TOOL = new URL("..", import.meta.url).pathname;

const TEXT = `---
type: meta
---

# Note

See [Conventions](conventions.md) and [Glossary](glossary.md).
Also [Conventions again](conventions.md) — a duplicate.
An external [site](https://example.com/x.md) and a [mail](mailto:a@b.md).
Not a note: [data](../data/schema/org.yaml), and an [anchor](#section).

\`[inline code](should-not-count.md)\` stays out.

\`\`\`
[fenced](also-not-counted.md)
\`\`\`

Up one level: [ADR](../02-decisions/ADR-0004-diagrams-are-mermaid.md).
`;

const RESOLVE: [string, string, string | null][] = [
  ["00-meta/conventions.md", "glossary.md", "00-meta/glossary.md"],
  ["00-meta/conventions.md", "./glossary.md", "00-meta/glossary.md"],
  ["00-meta/conventions.md", "../02-decisions/ADR-0004-diagrams-are-mermaid.md",
   "02-decisions/ADR-0004-diagrams-are-mermaid.md"],
  ["README.md", "00-meta/conventions.md", "00-meta/conventions.md"],
  ["01-foundations/functions/offer.md", "../../README.md", "README.md"],
  ["00-meta/a.md", "b.md#section", "00-meta/b.md"],
  ["00-meta/a.md", "sub/../b.md", "00-meta/b.md"],
  ["README.md", "../outside.md", null],
  ["00-meta/a.md", "/absolute.md", null],
];

function parsing(){
  /* A bracket in the text of a link is written escaped, as CommonMark reads it:
     the legend of a diagram writes a label that holds one so. */
  ok("a link whose text holds an escaped bracket is a link",
     JSON.stringify(noteLinks("a.md", "[x \\] y](b.md)")) === '["b.md"]', JSON.stringify(noteLinks("a.md", "[x \\] y](b.md)")));
  ok("and an escaped opening bracket too",
     JSON.stringify(noteLinks("a.md", "[\\[x](b.md)")) === '["b.md"]');

  for (const [base, target, want] of RESOLVE){
    const found = resolveLink(base, target);
    ok(`resolves '${target}' from ${base}`, found === want, `got ${found}, wanted ${want}`);
  }

  const written = noteTargets("00-meta/note.md", TEXT).map((t) => t.target);
  ok("an external target is not a note link", !written.includes("https://example.com/x.md"));
  ok("mailto is not a note link", !written.includes("mailto:a@b.md"));
  ok("a bare anchor is not a note link", !written.includes("#section"));
  ok("a yaml target is not a note link", !written.includes("../data/schema/org.yaml"));
  ok("a code span is not prose", !written.includes("should-not-count.md"));
  ok("a fenced block is not prose", !written.includes("also-not-counted.md"));
  ok("a link inside a comment is not a link: the reader does not show it",
     noteTargets("a.md", "<!-- [hidden](hidden.md) -->\n<!--\n[too](too.md)\n-->\n").length === 0);
  /* The reader shows `[](x.md)` as its characters, not as a link: there is
     nothing to click, so the map draws no edge either. */
  ok("a link with no text is not a link", noteTargets("a.md", "see [](x.md)\n").length === 0);
  ok("nor a block fenced by tildes",
     noteTargets("a.md", "~~~\n[fenced](tilde.md)\n~~~\n").length === 0);
  ok("a duplicate is reported as written, once per occurrence",
     written.filter((t) => t === "conventions.md").length === 2, JSON.stringify(written));

  /* Forms CommonMark allows and other tools write: a destination in angle
     brackets, which may hold spaces; a title after the destination; balanced
     parentheses inside it. Unmatched, a broken link of these forms is green and
     a working one draws no edge. */
  const forms = noteTargets("a.md", "[t](<sub dir/my note.md>) [t](there.md \"Title\") [t](foo(1).md) [t](x.md 'T')\n");
  ok("a destination in angle brackets, a title and balanced parentheses are links",
     JSON.stringify(forms.map((t) => t.resolved)) === '["sub dir/my note.md","there.md","foo(1).md","x.md"]',
     JSON.stringify(forms));
  /* Link text stays on one line: the reader shows a link on one line, and a
     text that may cross lines makes every unclosed `[` scan to the next `]` —
     a note of fifty thousand of them takes seconds to check. */
  ok("a link's text does not cross a line", noteTargets("a.md", "[a\nb](x.md)\n").length === 0);
  const started = Date.now();
  noteTargets("a.md", "[\n".repeat(50000) + "]");
  ok("unclosed brackets are read in linear time", Date.now() - started < 1000, `${Date.now() - started} ms`);

  const links = noteLinks("00-meta/note.md", TEXT);
  ok("links are resolved, deduplicated and sorted",
     JSON.stringify(links) === JSON.stringify([
       "00-meta/conventions.md", "00-meta/glossary.md",
       "02-decisions/ADR-0004-diagrams-are-mermaid.md"]), JSON.stringify(links));
}

function checking(){
  const tmp = temporary("links-");
  mkdirSync(join(tmp, "00-meta"), { recursive: true });
  writeFileSync(join(tmp, "00-meta", "real.md"), "# Real\n");
  mkdirSync(join(tmp, "tools"));
  writeFileSync(join(tmp, "tools", "README.md"), "# Dev doc\n");

  const notes = [{
    path: "00-meta/note.md",
    body: "[good](real.md) [gone](missing.md) [dev](../tools/README.md) "
        + "[out](../../elsewhere.md) \`[code](nope.md)\`",
  }];
  const targets = dangling(HELD, tmp, notes).broken.map(([, target]) => target);
  ok("a missing target is reported", targets.includes("missing.md"), JSON.stringify(targets));
  ok("a target that escapes the repo is reported", targets.includes("../../elsewhere.md"),
     JSON.stringify(targets));
  ok("a real target is not reported", !targets.includes("real.md"), JSON.stringify(targets));
  ok("a file outside the note set is still a valid link",
     !targets.includes("../tools/README.md"), JSON.stringify(targets));
  ok("code is not checked", !targets.includes("nope.md"), JSON.stringify(targets));

  /* On a file system that ignores case a link in the wrong case finds the
     file, and the same base checked on another machine reports it broken. A
     link is to the name as it is written on disk. Unicode normal forms are not
     told apart: a name typed on one system and saved on another differs in
     them and is the same name. */
  writeFileSync(join(tmp, "00-meta", "Upper.md"), "# Upper\n");
  writeFileSync(join(tmp, "00-meta", "caf\u0065\u0301.md"), "# Café\n");
  const cased = dangling(HELD, tmp, [{ path: "00-meta/note.md",
    body: "[a](upper.md) [b](Upper.md) [c](../00-META/real.md) [d](caf\u00e9.md)" }]).broken.map(([, t]) => t);
  ok("a link in another case than the file is broken", cased.includes("upper.md") && cased.includes("../00-META/real.md"),
     JSON.stringify(cased));
  ok("and one in the file's own case is not", !cased.includes("Upper.md"), JSON.stringify(cased));
  ok("nor one in another Unicode normal form", !cased.includes("caf\u00e9.md"), JSON.stringify(cased));

  /* A folder's listing names a link whose target is gone, and the disk has
     nothing behind it: a note that points at one points nowhere. */
  symlinkSync(join(tmp, "00-meta", "gone-away.md"), join(tmp, "00-meta", "hollow.md"));
  const hollow = dangling(HELD, tmp, [{ path: "00-meta/note.md", body: "[e](hollow.md)" }]).broken.map(([, t]) => t);
  ok("a link to a name with nothing behind it is broken", hollow.includes("hollow.md"), JSON.stringify(hollow));
}

/* A link to a file of the project that the base does not declare as knowledge.
   `check` takes it as valid, above; the page must call it neither a
   note nor a broken link. So the build, the one side that sees the disk, keeps
   it out of `links` and names it in `files`; a target on no disk is in neither. */
function outsideKnowledge(){
  const root = temporary("outside-");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"), "name: example\nknowledge: [notes]\n", "utf8");
  mkdirSync(join(root, "notes"), { recursive: true });
  writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n", "utf8");
  writeFileSync(join(root, "notes/b.md"), "# B\n", "utf8");
  writeFileSync(join(root, "notes/a.md"), "# A\n\n[b](b.md) [log](../CHANGELOG.md) [gone](gone.md)\n", "utf8");
  const a = readBase(HELD, root).payload.notes.find((n) => n.path === "notes/a.md");
  ok("a link to a note is in links", JSON.stringify(a?.links) === '["notes/b.md"]', JSON.stringify(a?.links));
  ok("a file outside the knowledge is in files, not in links",
     JSON.stringify(a?.files) === '["CHANGELOG.md"]', JSON.stringify(a?.files));
}

/* A link that names another base. The name is declared by the base, the path
   after it runs from that base's root, and the whole point is that `kbdd check` still
   answers for it — otherwise naming the base buys nothing over prose. */
function acrossBases(){
  const bases = { neighbour: "../neighbour" };
  const text = [
    "[here](../02-decisions/ADR-0004-diagrams-are-mermaid.md)",
    "[there](neighbour:01-foundations/flows.md)",
    "[a url](https://example.com/page.md)",
    "[a host](//example.com/page.md)",
    "[undeclared](nosuch:01-foundations/a.md)",
    "[out of the other base](neighbour:../escape.md)",
  ].join("\n\n");
  const found = noteTargets("00-meta/a.md", text, bases);
  const at = (target: string) => found.find((f) => f.target === target);

  ok("a declared base is recognised and its path runs from that base's root",
     at("neighbour:01-foundations/flows.md")?.resolved === "01-foundations/flows.md");
  ok("and the link says which base it means",
     at("neighbour:01-foundations/flows.md")?.base === "neighbour");
  ok("a scheme nobody declared stays a URL", !at("https://example.com/page.md"));
  /* Not a path from the root that climbs out and reads as broken: a host. */
  ok("a link that names a host without a scheme is a URL too", !at("//example.com/page.md"),
     JSON.stringify(at("//example.com/page.md")));
  ok("an undeclared prefix is left alone too", !at("nosuch:01-foundations/a.md"));
  ok("climbing out of the other base is broken, not a link into a third place",
     at("neighbour:../escape.md")?.resolved === null);
  ok("a link within this base is unaffected",
     at("../02-decisions/ADR-0004-diagrams-are-mermaid.md")?.base === null);

  // The far note is not a node on this map, so it cannot be an edge on it.
  ok("a link into another base is a reference and not an edge",
     JSON.stringify(noteLinks("00-meta/a.md", text, bases))
     === JSON.stringify(["02-decisions/ADR-0004-diagrams-are-mermaid.md"]),
     JSON.stringify(noteLinks("00-meta/a.md", text, bases)));

  // Without the declaration the same text says nothing: this is what makes the
  // base's own file the single place that decides.
  ok("an undeclared base is not a base",
     !noteTargets("00-meta/a.md", text, {}).some((f) => f.base !== null));

  /* The prefix that is shaped like a base and is not one. Left alone it reads as
     an external link, which looks right and goes nowhere - the exact shape of
     the mistake a note makes when it names the very base it sits in. */
  ok("a base nobody declared is reported by name",
     looksLikeBase("tool:00-meta/conventions.md", bases) === "tool");
  ok("a declared base is not a mistake",
     looksLikeBase("neighbour:01-foundations/flows.md", bases) === null);
  ok("a real URL is not a mistake", looksLikeBase("https://example.com/a.md", bases) === null);
  ok("and neither is a link to something that is not a note",
     looksLikeBase("weird:thing.png", bases) === null);

  const tmp = temporary("bases-");
  mkdirSync(join(tmp, "tool/00-meta"), { recursive: true });
  mkdirSync(join(tmp, "neighbour/01-foundations"), { recursive: true });
  writeFileSync(join(tmp, "neighbour/01-foundations/flows.md"), "# Потоки\n");
  /* A neighbour is a project, and a project is a folder with `.kbdd/` in it
     (ADR-0001). Said out loud in the fixture because the answer turns on
     it: without this the pair below is not «checked and one is missing», it is
     «there is no such base here», which is a different sentence entirely. */
  mkdirSync(join(tmp, "neighbour/.kbdd/data"), { recursive: true });
  writeFileSync(join(tmp, "neighbour/.kbdd/data/base.yaml"), "name: scratch-neighbour\n");
  connect("scratch-neighbour", join(tmp, "neighbour"));
  const notes = [{ path: "00-meta/a.md",
                   body: "[real](neighbour:01-foundations/flows.md) "
                       + "[gone](neighbour:01-foundations/nothing.md)" }];
  const reported = dangling(HELD, join(tmp, "tool"), notes, { neighbour: "scratch-neighbour" })
    .broken.map(([, target]) => target);
  ok("a link into another base is checked against that base's disk",
     reported.includes("neighbour:01-foundations/nothing.md"), JSON.stringify(reported));
  ok("and a real one across the boundary passes",
     !reported.includes("neighbour:01-foundations/flows.md"), JSON.stringify(reported));

  const named = dangling(HELD, join(tmp, "tool"),
    [{ path: "a.md", body: "[self](tool:00-meta/conventions.md)" }],
    { neighbour: "scratch-neighbour" });
  ok("a link naming a base this corpus never declared is broken, not external",
     named.broken.length === 1 && named.broken[0][1] === "tool:00-meta/conventions.md",
     JSON.stringify(named));

  /* A note that documents the syntax shows a link it does not make. The parser
     cuts code out, and the scan for undeclared names has to as well: reading the
     raw text, a base whose neighbour is gone would go red on its own examples. */
  const shown = dangling(HELD, join(tmp, "tool"),
    [{ path: "a.md", body: "Write `[x](tool:00-meta/a.md)` like this.\n\n"
                         + "```markdown\n[y](tool:00-meta/b.md)\n```\n" }],
    { neighbour: "scratch-neighbour" });
  ok("a link shown in code is an example, not a link to an undeclared base",
     shown.broken.length === 0, JSON.stringify(shown));
  const both = dangling(HELD, join(tmp, "tool"),
    [{ path: "a.md", body: "`[x](tool:00-meta/a.md)` and [self](tool:00-meta/conventions.md)" }],
    { neighbour: "scratch-neighbour" });
  ok("and the real one beside it is still reported, once",
     both.broken.length === 1 && both.broken[0][1] === "tool:00-meta/conventions.md",
     JSON.stringify(both));

  /* The tool's own base declares no neighbour, and a base that is not declared
     is a mistake, not an address (ADR-0007). Asked with no names at all, as
     that base reads. */
  const alone = dangling(HELD, join(tmp, "tool"),
    [{ path: "a.md", body: "[x](neighbour:contracts/example.md)" }], {});
  ok("a base that declares no neighbours reports a link into one as broken",
     alone.broken.length === 1 && alone.broken[0][1] === "neighbour:contracts/example.md"
       && alone.unchecked.length === 0,
     JSON.stringify(alone));

  /* The neighbour that is not on this machine. Everything above is the case
     where it is, and nothing in it changes: that is the condition of
     ADR-0008, not a footnote to it. */
  const away = dangling(HELD, join(tmp, "tool"), notes, { neighbour: "scratch-nowhere" });
  ok("a link into a base that is not here is unchecked, not broken",
     away.broken.length === 0 && away.unchecked.length === 2,
     JSON.stringify(away));
  ok("and it says which base it could not reach",
     away.unchecked.every((u) => u.base === "neighbour"), JSON.stringify(away.unchecked));
  /* A folder that is there and is not a base. It has to exist, or this asks
     nothing: a path that is absent fails both tests alike, and the line would
     pass with `isBase` mutated to `existsSync`. */
  mkdirSync(join(tmp, "plain/01-foundations"), { recursive: true });
  writeFileSync(join(tmp, "plain/01-foundations/flows.md"), "# Не база\n");
  connect("scratch-plain", join(tmp, "plain"));
  ok("a folder without .kbdd/ is not a neighbour, however many notes are in it",
     dangling(HELD, join(tmp, "tool"), notes, { neighbour: "scratch-plain" }).unchecked.length === 2,
     JSON.stringify(dangling(HELD, join(tmp, "tool"), notes, { neighbour: "scratch-plain" })));
}

/* What a section is, and that `kbdd check` actually asks. The rule itself is
   `core/required.ts`'s, where closing is one demand among many (ADR-0010); what
   is here is the parsing it rests on and the wiring, which is a separate fact —
   the two can come apart without a word. */
function sectionsAndWiring(){
  ok("a section is found by the heading the base declared",
     sectionTargets("a.md", "# A\n\n## Чем закрыт\n\nЗаменён [B](b.md).\n",
                    "Чем закрыт", {})?.length === 1);
  ok("and only that section: a link after the next heading is not its own",
     sectionTargets("a.md", "# A\n\n## Чем закрыт\n\n[B](b.md)\n\n## Другое\n\n[C](c.md)\n",
                    "Чем закрыт", {})?.length === 1);
  /* Two different mistakes, two different words: forgetting the rule, and
     applying it to nobody. */
  ok("no section at all is null, not an empty list",
     sectionTargets("a.md", "# A\n\nбез секции\n", "Чем закрыт", {}) === null);
  ok("a section that names nobody is an empty list",
     JSON.stringify(sectionTargets("a.md", "# A\n\n## Чем закрыт\n\nничем\n",
                                   "Чем закрыт", {})) === "[]");

  /* And `kbdd check` uses the rule, which is a separate fact from the rule working:
     the two can come apart without a word. */
  const root = temporary("kbdd-");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"),
    "name: example\nknowledge: [notes]\nrequired:\n"
    + "  - when: {status: [superseded]}\n    section: Чем закрыт\n    backlink: true\n",
    "utf8");
  mkdirSync(join(root, "notes"), { recursive: true });
  writeFileSync(join(root, "notes/a.md"),
    "---\nstatus: superseded\n---\n\n# A\n\nбез секции\n", "utf8");
  /* Built first, or `kbdd check` fails on the artefacts being absent and the test
     passes without the rule ever running. */
  execFileSync("node", [join(TOOL, "shell/cli.ts"), "build", root], { stdio: "ignore" });
  let said = "", code: number | null = 0;
  try {
    said = execFileSync("node", [join(TOOL, "shell/cli.ts"), "check", root],
                        { encoding: "utf8" });
  } catch (err){ said = childFailure(err).stdout ?? ""; code = childFailure(err).status; }
  ok("`kbdd check` fails on a note that does not carry what the base requires",
     code === 1, said);
  ok("and says which note and why", said.includes("notes/a.md") && said.includes("Чем закрыт"), said);

  /* What the page is told, which is a separate fact from what `kbdd check` counts:
     the reader has to tell a neighbour that is shut from one that is not here,
     and it can only do that if the payload says which. Three states, and the
     one easy to forget is `false`. */
  const seen = temporary("kbdd-");
  mkdirSync(join(seen, "here/.kbdd/data"), { recursive: true });
  writeFileSync(join(seen, "here/.kbdd/data/base.yaml"), "name: here\nknowledge: [notes]\n", "utf8");
  mkdirSync(join(seen, "main/.kbdd/data"), { recursive: true });
  /* Connected under a word of the machine's choosing, which is the act a person
     performs on the connection screen — and deliberately not the word the base
     calls itself. `main` below points at the latter, so this pair also shows
     that resolution goes by the declared name (ADR-0007). `gone` is left
     unconnected on purpose: that is the third state, and it cannot be reached
     by declaring anything. */
  connect("scratch-here", join(seen, "here"));
  writeFileSync(join(seen, "main/.kbdd/data/base.yaml"),
    "name: main\nknowledge: [notes]\nbases:\n  here: here\n  gone: scratch-gone\n",
    "utf8");
  mkdirSync(join(seen, "main/notes"), { recursive: true });
  writeFileSync(join(seen, "main/notes/a.md"), "# A\n", "utf8");
  const told = readBase(HELD, join(seen, "main")).payload.bases;
  ok("a neighbour on this machine but unaddressed is null, the ordinary state",
     told.here === null, JSON.stringify(told));
  ok("and one this machine does not have is false, which is a different answer",
     told.gone === false, JSON.stringify(told));

  /* And the other end of ADR-0008, end to end: a link into a base this machine
     does not have is said and does not fail the run. The exit code is what a
     commit hook stands on, so it is asserted rather than assumed — a `kbdd check`
     that reds here would make any incomplete clone unable to pass, which is the
     thing the decision exists to prevent. */
  const lone = temporary("kbdd-");
  mkdirSync(join(lone, ".kbdd/data"), { recursive: true });
  writeFileSync(join(lone, ".kbdd/data/base.yaml"),
    "name: lone\nknowledge: [notes]\nbases:\n  far: scratch-not-cloned\n", "utf8");
  mkdirSync(join(lone, "notes"), { recursive: true });
  writeFileSync(join(lone, "notes/a.md"), "# A\n\n[там](far:notes/b.md)\n", "utf8");
  execFileSync("node", [join(TOOL, "shell/cli.ts"), "build", lone], { stdio: "ignore" });
  let away = "", awayCode: number | null = 0;
  try {
    away = execFileSync("node", [join(TOOL, "shell/cli.ts"), "check", lone], { encoding: "utf8" });
  } catch (err){ away = childFailure(err).stdout ?? ""; awayCode = childFailure(err).status; }
  ok("a link into a base that is not on this machine does not fail `kbdd check`",
     awayCode === 0, `exit ${awayCode}: ${away}`);
  /* In the words of what is known, not «the base is not on this machine»,
     which the tool cannot know: a name that resolves to nobody may belong to a
     base sitting right here under another word (ADR-0007). */
  ok("and it is said rather than passed over in silence",
     away.includes("far:notes/b.md")
       && away.includes("nothing is connected as 'scratch-not-cloned'"), away);
  ok("and it is not called broken",
     !away.includes("leads nowhere"), away);
  ok("its line is marked unchecked", /^ {2}unchecked notes\/a\.md -> far:notes\/b\.md$/m.test(away), away);
}

function shipped(){
  const baseRead = readBase(HELD, ROOT);
  const notes = baseRead.payload.notes;
  /* The declaration comes from the base, the way the build takes it: checking
     the shipped base against an empty one would report every cross-base link
     the base legitimately has. */
  const { broken, unchecked } = dangling(HELD, ROOT, notes, baseRead.base.bases);
  ok("the base has no link that leads nowhere", !broken.length, JSON.stringify(broken.slice(0, 5)));
  /* And nothing out of reach, on any machine. The tool's base declares no
     neighbour: a link with a base name in it is refused as broken (ADR-0007),
     not left unchecked on a clone that lacks the neighbour. Read from the
     base as the build reads it, so a declared neighbour turns this red before
     a single link follows it. */
  ok("the tool's base declares no neighbour",
     !Object.keys(baseRead.base.bases ?? {}).length, JSON.stringify(baseRead.base.bases));
  ok("so nothing it names is out of reach", !unchecked.length, JSON.stringify(unchecked));
  ok("notes actually carry links", notes.some((n) => n.links.length));
  // No note contains `[[` at all, in prose or in code, so the raw text is the
  // stricter test and needs nothing stripped.
  const wiki = notes.filter((n) => n.body.includes("[[")).map((n) => n.path);
  ok("no wikilink survives in the base", !wiki.length, JSON.stringify(wiki));
}


/* A link destination is a URL, and a URL carries a Cyrillic letter encoded.
 *
 * Any wiki or Obsidian export writes `%D0%A1%D1%83%D1%89…` where the file on
 * disk says `Сущности`. Undecoded, most links of such a corpus read
 * as broken — a corpus nobody arranged for this tool, which is the only kind
 * that shows this (ADR-0001).
 */
const ENC = "%D0%A1%D1%83%D1%89%D0%BD%D0%BE%D1%81%D1%82%D0%B8";

function encoded(){
  ok("an encoded segment resolves to the path on disk",
     resolveLink("docs/api/GET.md", `../${ENC}/Entity.md`) === "docs/Сущности/Entity.md",
     resolveLink("docs/api/GET.md", `../${ENC}/Entity.md`));

  ok("and a space written as %20 is a space",
     resolveLink("", "Service%20Docs/Обзор.md") === "Service Docs/Обзор.md",
     resolveLink("", "Service%20Docs/Обзор.md"));

  /* Decoded per segment and not whole: `%2F` is a slash inside a name, and
     splitting on it would invent a folder nobody made. */
  ok("a plain path is what it always was",
     resolveLink("a/b.md", "../c/d.md") === "c/d.md");

  /* `decodeURIComponent` throws on this, and a file honestly called `100%` is
     likelier than a link that meant something else. */
  ok("a per cent that is not an escape survives, rather than throwing",
     resolveLink("", "100%/итог.md") === "100%/итог.md",
     resolveLink("", "100%/итог.md"));

  /* The one that matters. Decoding after the `..` test would leave `%2E%2E` a
     harmless-looking segment here and a climb later, inside `join`, where
     nothing is checking. */
  ok("an encoded `..` climbs like a written one, and is refused at the root",
     resolveLink("a.md", "%2E%2E/%2E%2E/etc/passwd.md") === null,
     JSON.stringify(resolveLink("a.md", "%2E%2E/%2E%2E/etc/passwd.md")));
  ok("and where it can climb, it climbs exactly as far",
     resolveLink("docs/deep/a.md", "%2E%2E/b.md") === "docs/b.md",
     resolveLink("docs/deep/a.md", "%2E%2E/b.md"));

  /* Decoding opens this, so the same change closes it. Split before decoding, a
     `%2F` segment comes back holding a separator and is joined into a path that
     climbs — and nothing downstream is looking for a climb it never saw. */
  ok("an encoded separator is a broken link, not a way out of the base",
     resolveLink("a.md", "%2E%2E%2F%2E%2E%2Fetc%2Fpasswd.md") === null,
     JSON.stringify(resolveLink("a.md", "%2E%2E%2F%2E%2E%2Fetc%2Fpasswd.md")));
  ok("and it is refused even where it would have stayed inside",
     resolveLink("a.md", "docs%2Fb.md") === null,
     JSON.stringify(resolveLink("a.md", "docs%2Fb.md")));

  /* Both sides of a cross-base link, because the path after the name runs from
     the other base's root and is encoded the same way. */
  const across = noteTargets("a.md", `[М](other:${ENC}/Entity.md)`, { other: "../other" });
  ok("a link into another base decodes after the name is peeled off",
     across.length === 1 && across[0].resolved === "Сущности/Entity.md",
     JSON.stringify(across));

  ok("an anchor is still cut before any of this",
     resolveLink("", `${ENC}/Entity.md#поля`) === "Сущности/Entity.md");
}

/* An image is not a link: `![alt](x.md)` shows something and leads nowhere, so
   the map draws no edge for it and the check asks nothing of it. A link whose
   text is an image (a badge) is a link, and the image in it is not. The reader
   reads both the same way (markdown.test.ts). */
function imagesAreNotLinks(){
  const targets = (text: string) => noteTargets("kb/a.md", text).map((t) => t.target);
  ok("an image is no link", JSON.stringify(targets("![a note as an image](b.md) and ![](c.md)")) === "[]",
     JSON.stringify(targets("![a note as an image](b.md) and ![](c.md)")));
  ok("a link beside an image is still one", JSON.stringify(targets("![x](i.png) [b](b.md)")) === '["b.md"]');
  ok("a link whose text is an image is a link, and the image is not",
     JSON.stringify(targets("[![alt](img.md)](b.md)")) === '["b.md"]', JSON.stringify(targets("[![alt](img.md)](b.md)")));
  ok("an escaped mark is text before a link", JSON.stringify(targets("\\![b](b.md)")) === '["b.md"]',
     JSON.stringify(targets("\\![b](b.md)")));
  ok("an image names no section either",
     !placeTargets("kb/a.md", "![x](b.md#part) ![y](#here)").length, JSON.stringify(placeTargets("kb/a.md", "![x](b.md#part) ![y](#here)")));
  const tmp = temporary("images-");
  mkdirSync(join(tmp, "kb"), { recursive: true });
  const broken = dangling(HELD, tmp, [{ path: "kb/a.md", body: "![x](missing.md) [![badge](i.png)](gone.md)" }]).broken;
  ok("so the check reports the link of a badge and not an image",
     JSON.stringify(broken) === '[["kb/a.md","gone.md"]]', JSON.stringify(broken));
}

/* A link that names a section names a heading of the note it leads to, by the
   rule the reader finds the heading by. A heading renamed is a note moved in
   small: every link to it opens the note and lands at its top, and nothing
   says so unless the check does. */
function sectionsNamed(){
  const found = placeTargets("kb/a.md", "[one](b.md#Part) [here](#Top) [plain](b.md) [web](https://x.example/y.md#z) "
                                     + "[far](near:c.md#Part) [data](x.yaml#L10) `[code](b.md#Nope)`");
  ok("a link to a section of a note is read with the note and the section",
     JSON.stringify(found[0]) === JSON.stringify({ target: "b.md#Part", resolved: "kb/b.md", fragment: "Part" }),
     JSON.stringify(found));
  ok("a link to a section of the note itself leads to that note",
     JSON.stringify(found[1]) === JSON.stringify({ target: "#Top", resolved: "kb/a.md", fragment: "Top" }),
     JSON.stringify(found));
  ok("a link with no section, the web, another base, a file that is no note and code name no section here", found.length === 2,
     JSON.stringify(found));

  const tmp = temporary("places-");
  mkdirSync(join(tmp, "kb"), { recursive: true });
  mkdirSync(join(tmp, "tools"));
  writeFileSync(join(tmp, "tools", "README.md"), "# Dev doc\n");
  const far = "# Far\n\n## The Part\n\n## The Part\n\n## Раздел первый\n\n```\n## In code\n```\n\n### AD-1: By its own id {#ad-1}\n";
  writeFileSync(join(tmp, "kb", "far.md"), far);
  const check = (body: string) => dangling(HELD, tmp, [{ path: "kb/a.md", body }, { path: "kb/far.md", body: far }]);
  const targets = (body: string) => check(body).broken.map(([, target]) => target);

  const lost = check("# A\n\n[x](far.md#no-such-heading)");
  ok("a link to a section the note does not have is broken",
     JSON.stringify(lost.broken) === JSON.stringify([["kb/a.md", "far.md#no-such-heading"]]), JSON.stringify(lost.broken));
  ok("and is named among those that lack only the section",
     JSON.stringify(lost.noSection) === JSON.stringify([["kb/a.md", "far.md#no-such-heading"]]), JSON.stringify(lost));
  for (const written of ["far.md#the-part", "far.md#The%20Part", "far.md#The Part".replace(" ", "%20"), "far.md#the-part-1",
                         "far.md#раздел-первый", "far.md#%D1%80%D0%B0%D0%B7%D0%B4%D0%B5%D0%BB-%D0%BF%D0%B5%D1%80%D0%B2%D1%8B%D0%B9",
                         "far.md#far", "far.md#", "far.md", "far.md#ad-1", "far.md#AD-1"])
    ok(`${written} names a section that is there`, !targets(`[x](${written})`).length,
       JSON.stringify(targets(`[x](${written})`)));
  ok("a third heading alike is not there", targets("[x](far.md#the-part-2)").includes("far.md#the-part-2"));
  ok("a heading shown as code is no section", targets("[x](far.md#in-code)").includes("far.md#in-code"));
  ok("a heading that writes its own id is not found by its text",
     targets("[x](far.md#ad-1-by-its-own-id)").includes("far.md#ad-1-by-its-own-id"));
  ok("a section of the note itself is looked for in that note",
     JSON.stringify(targets("# A\n\n## Here\n\n[ok](#here) [ok](#a) [gone](#there)")) === JSON.stringify(["#there"]),
     JSON.stringify(targets("# A\n\n## Here\n\n[ok](#here) [ok](#a) [gone](#there)")));
  /* One fault, one line: the note is what is missing, and the section with it. */
  const none = check("[x](missing.md#part)");
  ok("a section of a note that is not there is one broken link, for the note",
     none.broken.length === 1 && !none.noSection.length, JSON.stringify(none));
  /* A file of the project outside the knowledge is not read (ADR-0001), so
     nothing is said about its headings. */
  ok("a section of a file that is no note of the base is not looked for",
     !targets("[dev](../tools/README.md#no-such)").length, JSON.stringify(targets("[dev](../tools/README.md#no-such)")));
}

parsing();
encoded();
checking();
imagesAreNotLinks();
sectionsNamed();
outsideKnowledge();
acrossBases();
sectionsAndWiring();
shipped();
report();
