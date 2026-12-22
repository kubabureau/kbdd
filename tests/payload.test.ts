/* Tests for what the page is handed at build time.
 *
 *     node tests/payload.test.ts
 *
 * One key of the payload is not derived from the notes: the map's layout. It is
 * written by the page into data/map/layout.json and read back by the build, so
 * the two halves have to agree on a format - the round trip below is that
 * agreement, checked rather than assumed.
 *
 * The rest pins the loaders' edges. They are strict on purpose: nothing writes
 * these files by hand, so a malformed one is a bug worth stopping the build for
 * rather than a reason to quietly fall back.
 */
import "./machine-guard.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { outsideBase, parseBase } from "../core/base.ts";
import { declareBase, newBase, undeclareBase } from "../core/declaration.ts";
import { SCHEMES, noteLinks } from "../core/links.ts";
import { PAYLOAD_VERSION } from "../core/payload.ts";
import { buildPayload, readLayout, readNotes, rereadNote, snapshotOf } from "../core/spa.ts";
import { layoutText, positions } from "../core/planes/map.ts";
import { paint } from "../core/palette.ts";
import { BASE_FILE, MAP_LAYOUT, REGISTRY } from "../shell/paths.ts";
import { readBase } from "../shell/read-base.ts";
import { ok, rejects, report, ROOT } from "./harness.ts";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

const GOOD_BASE = `
name: example
types:
  - {id: note, label: Заметки}
  - {id: other, label: Прочее}
default: other
knowledge: [notes, README.md]
`;

const TYPES = { known: ["note", "other"], default: "other" };
const parsed = (front: string) => readNotes(
  [{ path: "a.md", text: `---\n${front}\n---\n\n# A\n` }], TYPES, noteLinks)[0];

function describing(){
  const base = parseBase(GOOD_BASE, "test.yaml");
  ok("types keep the order they are declared in",
     JSON.stringify(base.types.map((t) => t.id)) === JSON.stringify(["note", "other"]));

  // Through the path the build actually takes: the vocabulary is data, the rule
  // that reads it lives in the core, and a note is where the two meet.
  ok("a declared type passes through", parsed("type: note").type === "note");
  ok("an absent type takes the default", parsed("updated: 2026-01-01").type === "other");

  const bad = (name: string, text: string, expect: string) =>
    rejects(name, () => parseBase(text, "test.yaml"), expect);
  bad("rejects: no types at all", GOOD_BASE.replace("types:", "types: []\nunused:"), "'types'");
  bad("rejects: a type without a label", GOOD_BASE.replace("{id: note, label: Заметки}", "{id: note}"), "'label'");
  bad("rejects: an empty label", GOOD_BASE.replace("label: Заметки", 'label: ""'), "'label'");
  bad("rejects: the same id twice",
      GOOD_BASE.replace("  - {id: other", "  - {id: note, label: Ещё}\n  - {id: other"), "declared twice");
  ok("a base declares its language", parseBase(`${GOOD_BASE}language: ru\n`, "test.yaml").language === "ru");
  ok("with nothing declared a base is in English", parseBase(GOOD_BASE, "test.yaml").language === "en");
  /* Any language a person writes notes in: the base language is a
     language tag, not a choice among the tool's dictionaries. */
  const declares = (language: string) => parseBase(`${GOOD_BASE}language: ${language}\n`, "test.yaml").language;
  ok("a base may declare a language the tool has no words for", declares("de") === "de");
  ok("a tag with a region or a script is a language too",
     declares("pt-BR") === "pt-BR" && declares("zh-Hant-TW") === "zh-Hant-TW" && declares("ru-RU") === "ru-RU");
  bad("rejects: a name of a language, not a tag", `${GOOD_BASE}language: english\n`, "a language tag");
  bad("rejects: a tag that is not well formed", `${GOOD_BASE}language: e\n`, "a language tag");
  bad("rejects: a private-use tag, which names no language", `${GOOD_BASE}language: x-mine\n`, "a language tag");
  bad("rejects: a number", `${GOOD_BASE}language: 7\n`, "a language tag");
  /* Written as it is used: a base that wrote `EN` would read one thing in its
     file and get another from the tool. The canonical form is named. */
  bad("rejects: a code in capitals, with its form named", `${GOOD_BASE}language: EN\n`, "'en'");
  bad("rejects: a region in lower case, with its form named", `${GOOD_BASE}language: en-us\n`, "'en-US'");
  bad("rejects: a deprecated code, with the current one named", `${GOOD_BASE}language: iw\n`, "'he'");
  bad("rejects: a default that is not one of the types",
      GOOD_BASE.replace("default: other", "default: missing"), "'default'");

  /* What a project says about itself, because the tool does not decide it.
     Knowledge is declared rather than excluded: a list of exclusions in somebody
     else's project is complete until the next folder they make (ADR-0001). */
  ok("the base offers a name", parseBase(GOOD_BASE, "test.yaml").name === "example");
  ok("a base with no name offers none",
     parseBase(GOOD_BASE.replace("name: example\n", ""), "test.yaml").name === null);
  ok("knowledge is a list of paths from the project root",
     JSON.stringify(parseBase(GOOD_BASE, "test.yaml").knowledge)
     === JSON.stringify(["notes", "README.md"]));
  ok("a base that declares no knowledge is empty rather than everything",
     JSON.stringify(parseBase(GOOD_BASE.replace("knowledge: [notes, README.md]", ""),
                              "test.yaml").knowledge) === "[]");

  /* A base that declared a vocabulary gets the strictness; one that did not
     gets its notes' types as written. The tool brings the project no rules. */
  ok("a declared vocabulary is strict", parseBase(GOOD_BASE, "test.yaml").strict === true);
  const loose = parseBase("knowledge: [notes]\n", "test.yaml");
  ok("a base with no vocabulary is not strict", loose.strict === false);
  ok("and its notes fall back to being notes", loose.default === "note");
  ok("and it declares no types", JSON.stringify(loose.types) === "[]");

  /* What a note is obliged to carry. Optional like the vocabulary, and an empty
     list is not the same sentence as no key at all: silence is «nobody asked»,
     `[]` is «considered, nothing is required» (ADR-0010). */
  const REQ = `${GOOD_BASE}required:\n`
    + "  - when: {type: note, status: [proposed]}\n    section: Что нужно узнать\n"
    + "  - when: {type: note}\n    label: Область\n"
    + "  - when: {status: [superseded]}\n    section: Чем закрыт\n    backlink: true\n";
  ok("a base with no demands declares none",
     parseBase(GOOD_BASE, "test.yaml").required === null);
  ok("and one that declares an empty list is not the same as declaring nothing",
     JSON.stringify(parseBase(`${GOOD_BASE}required: []\n`, "test.yaml").required) === "[]");

  const demands = parseBase(REQ, "test.yaml").required!;
  ok("a section demand keeps its heading and matches on type and status",
     demands[0].section === "Что нужно узнать" && demands[0].label === null
     && demands[0].when.type === "note"
     && JSON.stringify(demands[0].when.status) === '["proposed"]',
     JSON.stringify(demands[0]));
  ok("a label demand keeps its label and leaves status open",
     demands[1].label === "Область" && demands[1].section === null
     && demands[1].when.status === null, JSON.stringify(demands[1]));
  ok("a demand that names no type matches any",
     demands[2].when.type === null && demands[2].backlink === true,
     JSON.stringify(demands[2]));
  ok("and backlink is false unless it is asked for",
     demands[0].backlink === false && demands[1].backlink === false);

  bad("rejects: required that is not a list", `${GOOD_BASE}required: {}\n`, "'required'");
  bad("rejects: a demand that is not a mapping",
      `${GOOD_BASE}required: [Область]\n`, "required[0]");
  bad("rejects: a demand asking for neither a section nor a label",
      `${GOOD_BASE}required:\n  - when: {type: note}\n`, "neither");
  bad("rejects: a demand asking for both",
      `${GOOD_BASE}required:\n  - {section: X, label: Y}\n`, "section and label");
  bad("rejects: backlink on a label, which cannot point back",
      `${GOOD_BASE}required:\n  - {label: Область, backlink: true}\n`, "'backlink'");
  /* A section's id: the name a client finds it by whatever language the base
     writes its headings in. Optional, and only where a heading is asked for:
     a label is a line, not a section, and nothing reads it by role. */
  ok("a demand without an id has none",
     demands.every((d) => d.id === null), JSON.stringify(demands));
  const named = parseBase(`${GOOD_BASE}required:\n`
    + "  - {section: Почему, id: reason}\n"
    + "  - {when: {status: [superseded]}, section: Чем закрыт, id: closed-by, backlink: true}\n"
    + "  - {when: {type: note}, section: Почему, id: reason}\n", "test.yaml").required!;
  ok("a section demand keeps the id it declares",
     named[0].id === "reason" && named[1].id === "closed-by" && named[1].section === "Чем закрыт",
     JSON.stringify(named));
  ok("and one id may stand on several demands for the same heading",
     named[2].id === "reason" && named[2].section === "Почему", JSON.stringify(named[2]));
  bad("rejects: an id on a label, which is not a section",
      `${GOOD_BASE}required:\n  - {label: Область, id: area}\n`, "'id'");
  bad("rejects: an id that is not a lowercase word",
      `${GOOD_BASE}required:\n  - {section: Почему, id: Reason}\n`, "'id'");
  bad("rejects: an id that is not a string",
      `${GOOD_BASE}required:\n  - {section: Почему, id: [reason]}\n`, "'id'");
  bad("rejects: an empty id",
      `${GOOD_BASE}required:\n  - {section: Почему, id: ''}\n`, "'id'");
  bad("rejects: one id naming two headings",
      `${GOOD_BASE}required:\n  - {section: Почему, id: reason}\n  - {section: Зачем, id: reason}\n`,
      "'reason'");
  bad("rejects: one heading under two ids",
      `${GOOD_BASE}required:\n  - {section: Почему, id: reason}\n  - {section: Почему, id: why}\n`,
      "'Почему'");
  bad("rejects: when.type outside the declared vocabulary",
      `${GOOD_BASE}required:\n  - {when: {type: нет-такого}, label: X}\n`, "'when.type'");
  bad("rejects: when.status that is not a non-empty list",
      `${GOOD_BASE}required:\n  - {when: {status: proposed}, label: X}\n`, "'when.status'");

  bad("rejects: knowledge that is not a list",
      GOOD_BASE.replace("[notes, README.md]", "notes"), "'knowledge'");
  bad("rejects: a knowledge path from the filesystem root",
      GOOD_BASE.replace("[notes, README.md]", "[/etc]"), "from the project's root");
  bad("rejects: a knowledge path that climbs out of the project",
      GOOD_BASE.replace("[notes, README.md]", "[../elsewhere]"), "climbs out");
  bad("rejects: the same path declared twice",
      GOOD_BASE.replace("[notes, README.md]", "[notes, notes]"), "twice");
  /* The tool reads the keys it names and no others. A line it does not know
     is not a fault, and the base reads as if the line were not there. */
  ok("a key the tool does not read changes nothing",
     JSON.stringify(parseBase(`${GOOD_BASE}owner: [somebody]\n`, "test.yaml"))
     === JSON.stringify(parseBase(GOOD_BASE, "test.yaml")));

  /* Other bases this one may point at. Optional: most bases have no neighbour,
     and demanding an empty mapping from every one of them would be ceremony. */
  ok("a base with no neighbours declares none",
     JSON.stringify(parseBase(GOOD_BASE, "test.yaml").bases) === "{}");
  ok("a declared neighbour is a name on both sides",
     parseBase(`${GOOD_BASE}bases: {tool: kbdd}\n`, "test.yaml").bases.tool === "kbdd");

  const neighbour = (name: string, line: string, expect: string) =>
    rejects(name, () => parseBase(`${GOOD_BASE}bases: ${line}\n`, "test.yaml"), expect);
  /* The registry is the one file where an absolute path is right: it is a list of
     what is connected on this machine and never leaves it (ADR-0006). A project's
     own `bases:` still refuses one — there the path describes a checkout somebody
     else will have too. */
  ok("the registry may name a path on this machine",
     parseBase("bases: {project: /Users/me/dev/project}\n", "registry.yaml", { machine: true })
       .bases.project === "/Users/me/dev/project");
  rejects("and a project refuses one, absolute or not",
          () => parseBase("bases: {project: /Users/me/dev/project}\n", "test.yaml"),
          "which is a path. Name the neighbour by the name it declares for itself");
  /* The relative one is the interesting refusal. It holds only while a
     neighbour sits in the same checkout — and following it elsewhere would
     land somewhere quietly wrong rather than nowhere (ADR-0006). */
  rejects("including the relative one, right in one checkout only",
          () => parseBase("bases: {project: ../project}\n", "test.yaml"),
          "which is a path");

  /* A refusal is printed in somebody's project, and that project may keep
     decisions of its own under the same numbers. So a refusal that points at a
     decision of the tool says whose it is. */
  const said = (text: string) => {
    try { parseBase(text, "test.yaml"); } catch (err){ return (err as Error).message; }
    return "";
  };
  for (const [what, text] of [["a path for a neighbour", "bases: {project: ../project}\n"],
                              ["read-only said by a base", "name: mine\nread-only: true\n"]]){
    const message = said(text);
    ok(`the refusal of ${what} names the decision as kbdd's`,
       /kbdd ADR-\d{4}/.test(message) && !/(?<!kbdd )ADR-\d/.test(message), message);
  }

  neighbour("rejects: bases that is not a mapping", "[neighbour]", "has to be a mapping");
  neighbour("rejects: a neighbour that says nothing", "{neighbour: \"\"}", "says nothing");
  neighbour("rejects: a name that is not a name", "{Neighbour: kbdd}", "is not a name");
  neighbour("rejects: a connection that is not a name either", "{neighbour: Kbdd}",
            "not a base name");
  /* The one that matters: a base called `https` would swallow every external
     link in the corpus, and the links would simply stop working with nothing to
     say why. */
  neighbour("rejects: a name that is already a URL scheme", "{https: kbdd}", "URL scheme");
  /* One list for both sides: a scheme the link layer leaves as a URL is a name
     no base may take, or a link written with it would mean two things. */
  /* And the base's own name, which its neighbours write as the prefix. */
  for (const scheme of SCHEMES)
    rejects(`rejects: the scheme '${scheme}' as the base's own name`, () => parseBase(`name: ${scheme}\n`, "test.yaml"), "URL scheme");
  for (const scheme of SCHEMES)
    neighbour(`rejects: the scheme '${scheme}' as a name`, `{${scheme}: kbdd}`, "URL scheme");

  // The error the whole vocabulary exists for: a type nobody declared, named
  // rather than folded into the default where nothing would show it.
  rejects("an undeclared type is refused, naming the note and the type",
    () => readNotes([{ path: "03-notes/rates.md",
                       text: "---\ntype: position\n---\n\n# Ставки\n" }], TYPES, noteLinks),
    "position");
}

/* Making a base, and adding one to the registry.
 *
 * The registry is the `bases:` of the connections base: a file
 * written by hand and full of comments. A YAML round trip eats them, so the line
 * goes in as text and the rest of the file is not touched — the same discipline
 * as the block between the markers inside a note (ADR-0006).
 */
function connecting(){
  /* The tool makes one file and the base assembles from it. The first note is
     written by hand: a base is not a note. */
  /* A template, not a file: the screen has just asked for a name and the writer
     fills it in. Parsed raw it is refused, which is the point — nobody should be
     able to leave the placeholder in. */
  ok("the file the tool writes is a template with the name left to fill",
     newBase("en").includes("__NAME__"));
  rejects("and the placeholder is not a name",
          () => parseBase(newBase("en"), BASE_FILE), "'name'");
  const made = newBase("en").replace("__NAME__", "example");
  const fresh = parseBase(made, BASE_FILE);
  /* A new base declares its language and writes its comments in it. */
  ok("a new base's template is in the language asked for",
     newBase("ru").includes("Что база знает о себе") && newBase("en").includes("What the base knows")
     && !newBase("en").includes("Что база"));
  ok("and declares that language",
     parseBase(newBase("ru").replace("__NAME__", "x"), BASE_FILE).language === "ru"
     && parseBase(newBase("en").replace("__NAME__", "x"), BASE_FILE).language === "en");
  ok("the name the screen asked for lands in the config", fresh.name === "example");
  /* It declares no knowledge and no vocabulary, and that is not an omission. A
     project the tool has just been pointed at has no notes until somebody says
     which of its files are notes: the tool does not guess what is knowledge
     (ADR-0001). */
  ok("a base the tool makes claims no knowledge in the project",
     JSON.stringify(fresh.knowledge) === "[]", JSON.stringify(fresh));
  ok("and no vocabulary of its own", JSON.stringify(fresh.types) === "[]" && !fresh.strict);
  ok("and nothing else assumed about it",
     JSON.stringify(fresh.bases) === "{}");

  const registry = `# Что база знает о себе.
types:
  - {id: note, label: Заметки}
default: note
knowledge: []

# Наблюдаемые базы. Комментарий, который правка не имеет права съесть.
bases:
  # первая
  other: ../other
`;
  /* As a registry, which is what it is: `declareBase` is the connection
     screen writing a path into the machine's own list, and a project's
     `bases:` holds no paths at all (ADR-0007). */
  const after = declareBase(registry, "fresh", "../empty", BASE_FILE, { machine: true });
  ok("the line goes in and the rest of the file is untouched",
     after.split("\n").filter((l) => l.startsWith("#") || l.trim().startsWith("#")).length
     === registry.split("\n").filter((l) => l.startsWith("#") || l.trim().startsWith("#")).length,
     after);
  ok("and it goes in after what was already declared, not before it",
     after.indexOf("other: ../other") < after.indexOf("fresh: ../empty"), after);
  ok("the file still parses, and now names both",
     JSON.stringify(parseBase(after, "x", { machine: true }).bases)
     === JSON.stringify({ other: "../other", fresh: "../empty" }),
     JSON.stringify(parseBase(after, "x", { machine: true }).bases));
  ok("taking it out again leaves exactly what was there",
     undeclareBase(after, "fresh", "x", { machine: true }) === registry);

  /* The registry names what is connected by absolute path, and adding a line to
     it means reading it first. Read by the wrong rule, the reading refuses the
     file it is about to edit — and connecting or disconnecting any base stops
     working, with a message about a neighbour nobody was touching. */
  const machine = `types:
  - {id: note, label: Заметки}
default: note
knowledge: []
bases:
  neighbour: /Users/me/dev/neighbour
`;
  ok("a line goes into a registry that names a path on this machine",
     parseBase(declareBase(machine, "fresh", "/Users/me/dev/fresh", "x", { machine: true }),
               "x", { machine: true }).bases.fresh === "/Users/me/dev/fresh");
  ok("and taking one out of it works the same",
     parseBase(undeclareBase(declareBase(machine, "fresh", "/Users/me/dev/fresh", "x",
                                         { machine: true }),
                             "fresh", "x", { machine: true }), "x", { machine: true })
       .bases.neighbour === "/Users/me/dev/neighbour");

  /* A base with nothing declared yet — the state every registry starts in. */
  const first = declareBase(made, "first", "../first", "x", { machine: true });
  ok("a file with no bases at all gets the block as well",
     parseBase(first, "x", { machine: true }).bases.first === "../first", first);

  /* A folder is named by whoever made it, and the path goes into YAML. Written
     plain, ` #` starts a comment and cuts the path, and `: ` makes a mapping the
     registry cannot be read past. */
  for (const path of ["/Users/me/my #notes", "/Users/me/a: b", "-lead", "- item", "/Users/me/\"q\" 'x'",
                      "/Users/me/Заметки/база", "null", "123", "/Users/me/x#y", "/Users/me/a\\b"]){
    const written = declareBase(machine, "fresh", path, "x", { machine: true });
    let read: string | null = null;
    try { read = parseBase(written, "x", { machine: true }).bases.fresh; } catch { read = null; }
    ok(`a registry path reads back as written: ${JSON.stringify(path)}`, read === path, written);
    let left: string | null = null;
    try { left = undeclareBase(written, "fresh", "x", { machine: true }); } catch { left = null; }
    ok(`and its line comes out again: ${JSON.stringify(path)}`, left === machine);
  }

  const bad =(name: string, run: () => unknown, expect: string) => rejects(name, run, expect);
  bad("rejects: a name that is not a name",
      () => declareBase(registry, "Other", "../o", "x"), "is not a name");
  /* The one that matters: a base called `https` would swallow every external
     link in the corpus. Refused before it is written, not after. */
  bad("rejects: a name that is already a URL scheme",
      () => declareBase(registry, "https", "../o", "x"), "URL scheme");
  bad("rejects: a name already declared",
      () => declareBase(registry, "other", "../o", "x", { machine: true }),
      "already declared");
  bad("rejects: taking out one that is not there",
      () => undeclareBase(registry, "nobody", "x", { machine: true }), "is not declared here");
  /* Written on one line, a `bases:` cannot take a line. Said out loud rather
     than guessed at, because guessing produces a file that is neither. */
  bad("rejects: a registry whose bases are written on one line",
      () => declareBase("types:\n  - {id: n, label: N}\ndefault: n\nbases: {a: ../a}\n",
                        "b", "../b", "x", { machine: true }),
      "written on one line");
}

function reading(){
  const ids = ["a", "b"];
  const where = "data/map/layout.json";
  ok("no file at all is not an error, only an unarranged map",
     JSON.stringify(readLayout(null, where, ids)) === "{}");

  let got = readLayout(JSON.stringify({ nodes: { b: [10, -20], a: [1, 2] } }), where, ids);
  ok("positions come back as written",
     JSON.stringify(got) === JSON.stringify({ a: [1, 2], b: [10, -20] }), JSON.stringify(got));
  ok("and in a stable order, so the payload does not churn",
     JSON.stringify(Object.keys(got)) === JSON.stringify(["a", "b"]));

  got = readLayout(JSON.stringify({ nodes: { a: [1, 2], gone: [3, 4] } }), where, ["a"]);
  ok("a position for a note that no longer exists is left out of the payload",
     JSON.stringify(got) === JSON.stringify({ a: [1, 2] }), JSON.stringify(got));

  const bad = (name: string, text: string, expect: string) => rejects(name, () => readLayout(text, where, ids), expect);
  bad("rejects: a file that is not JSON", "{ nodes: oops", "not valid JSON");
  bad("rejects: a top level that is not a mapping", "[1,2]", "'nodes' mapping");
  bad("rejects: no nodes in it", '{"_comment":"hi"}', "'nodes' mapping");
  bad("rejects: a position that is not a pair", '{"nodes":{"a":[1,2,3]}}', "pair of whole numbers");
  bad("rejects: a fractional coordinate", '{"nodes":{"a":[1.5,2]}}', "pair of whole numbers");
  bad("rejects: a coordinate that is a string", '{"nodes":{"a":["1","2"]}}', "pair of whole numbers");
  bad("rejects: a boolean where a coordinate belongs", '{"nodes":{"a":[true,2]}}', "pair of whole numbers");
  // The check runs over the whole file, not only over notes that still exist:
  // a broken entry stays broken when the note comes back.
  bad("rejects: a broken position even for an unknown note",
      '{"nodes":{"stranger":[1.5,2]}}', "pair of whole numbers");
}

function roundTrip(){
  /* What the page writes, the build has to read. Both sides share one language,
     and the format is still the only thing they agree on in writing. */
  const nodes = [{ id: "zebra", x: -12.4, y: 0.6 },
                 { id: "alpha", x: 1400.5, y: -900.5 },
                 { id: "middle", x: 0, y: 0 }];
  const text = layoutText(nodes, "Machine-owned: do not hand-edit.");
  const got = readLayout(text, "data/map/layout.json", nodes.map((n) => n.id));
  ok("the build reads what the page writes",
     JSON.stringify(got) === JSON.stringify({ alpha: [1401, -900], middle: [0, 0], zebra: [-12, 1] }),
     JSON.stringify(got));
  ok("the page rounds to whole pixels",
     Object.values(positions(nodes)).every((p) => p.every(Number.isInteger)));
  ok("the file says who owns it", text.includes("do not hand-edit"));
  ok("the file ends in a newline, like every other file here", text.endsWith("}\n"));
}

function assembling(){
  const notes = readNotes([
    { path: "README.md", text: "# База — и подзаголовок\n" },
    { path: "a.md", text: "---\ntype: note\n---\n\n# A\n" },
    { path: "b.md", text: "---\ntype: note\n---\n\n# B\n" },
  ], { known: ["note"], default: "note" }, noteLinks);
  const node = (id: string, note: string | null) => ({ id, label: id.toUpperCase(), layer: null, note,
                                summary: null, color: null });
  const edge = (source: string, target: string) => ({ source, target, label: null, color: null });
  const graph = { id: "g", title: "Граф", direction: "TD", legend: true, target_note: null,
                  layers: [],
                  nodes: [node("x", "a.md"), node("y", "b.md"), node("z", null)],
                  // The same pair twice and the other way round, a loop, and an
                  // end with no note.
                  edges: [edge("x", "y"), edge("y", "x"), edge("x", "x"), edge("x", "z")] };
  const payload = buildPayload({
    id: "fallback-name", notes, graphs: [graph],
    base: { types: [{ id: "note", label: "Заметки", color: null }], default: "note", strict: true,
            knowledge: [], bases: {}, language: "ru" },
    layout: { path: "data/map/layout.json", text: null },
  });

  ok("the payload carries the base language", payload.language === "ru", payload.language);

  ok("a pair of notes gets one semantic edge however many times the graph joins them",
     payload.semantic.length === 1, JSON.stringify(payload.semantic));
  ok("an edge to a node with no note is not a relation between notes",
     payload.semantic.every((e) => e.s !== "z" && e.t !== "z"));
  ok("a loop is not an edge", payload.semantic[0].s !== payload.semantic[0].t);
  ok("the title comes from the README, without its subtitle", payload.title === "База", payload.title);
  ok("a chip is drawn only for a type some note has",
     JSON.stringify(Object.keys(payload.groups)) === JSON.stringify(["note"]));
  ok("the whole graph travels for the page to draw",
     payload.graphs.g.title === "Граф" && payload.graphs.g.nodes.length === 3);
  /* The version is what a client outside this page's own bundle checks before
     trusting the shape, so it is a whole number and it is there. */
  ok("the payload says which version of the contract it is",
     Number.isInteger(PAYLOAD_VERSION) && PAYLOAD_VERSION > 0 && payload.version === PAYLOAD_VERSION,
     String(payload.version));
}

/* A base of nothing but notes: no graph, no entity, no view. Every corpus in
   this repository has data, so nothing else exercises this, and it is the
   shape any new base starts in. */
function bareBase(){
  const notes = readNotes([
    { path: "README.md", text: "# Пустая база\n\nОдна заметка и [вторая](00-meta/rules.md).\n" },
    { path: "00-meta/rules.md", text: "---\ntype: meta\n---\n\n# Правила\n\n[Назад](../README.md)\n" },
  ], { known: ["meta", "index"], default: "index" }, noteLinks);
  const payload = buildPayload({
    id: "bare", notes, graphs: [],
    base: { types: [{ id: "meta", label: "Правила", color: null }, { id: "index", label: "Указатели", color: null }],
            default: "index", strict: true, knowledge: [], bases: {}, language: "en" },
    layout: { path: "data/map/layout.json", text: null },
  });
  ok("a base with no graphs still has a title", payload.title === "Пустая база", payload.title);
  ok("and its notes", payload.notes.length === 2);
  // The map is drawn from the notes and their links, so it is not empty either.
  ok("and edges, because a link between notes is one",
     payload.notes.some((n) => n.links.length));
  ok("no graph means no semantic edge rather than a failure", payload.semantic.length === 0);
  ok("and no drawing to hand the page", JSON.stringify(payload.graphs) === "{}");
  ok("chips are still drawn for the types the notes do have",
     JSON.stringify(Object.keys(payload.groups).sort()) === JSON.stringify(["index", "meta"]),
     JSON.stringify(payload.groups));
  ok("and an unarranged map is not an error",
     JSON.stringify(payload.layout.nodes) === "{}");
}

/* A snapshot of a selection (ADR-0018): what leaves the machine is what the
   person selected, and nothing the graph of links drags along with it. Each
   note carries a phrase of its own, so that «nothing of a note left out is in
   it» is asked of the whole file rather than of a list of ids. */
function snapshotting(){
  const notes = readNotes([
    { path: "a.md", text: "---\ntype: meta\nupdated: 2026-01-02\n---\n\n# Первая\n\n"
                          + "К [второй](b.md), к [третьей](c.md), [в соседа](far:x.md).\n" },
    { path: "b.md", text: "---\ntype: meta\nupdated: 2026-01-01\n---\n\n# Вторая\n\n[обратно](a.md)\n" },
    { path: "c.md", text: "---\ntype: index\nupdated: 2026-03-03\n---\n\n# Третья\n\nфраза-третьей-заметки\n" },
  ], { known: ["meta", "index"], default: "index" }, (path, text) => noteLinks(path, text, { far: "far-base" }));
  const whole = buildPayload({
    id: "calls-itself-this", notes, graphs: [],
    base: { types: [{ id: "meta", label: "Правила", color: null }, { id: "index", label: "Указатели", color: null }],
            default: "index", strict: true, knowledge: [], bases: { far: "far-base" }, language: "en" },
    layout: { path: MAP_LAYOUT, text: JSON.stringify({ nodes: { a: [1, 1], b: [2, 2], c: [3, 3] } }) },
    addresses: { far: "/far" },
  });
  whole.semantic = [{ s: "a", t: "b" }, { s: "a", t: "c" }];
  /* Cut while the person read the base in Russian: the base declares English. */
  const snap = snapshotOf(whole, ["a", "b"], { a: [100.4, -20.6], b: [300, 40] }, "ru");
  const said = JSON.stringify(snap);

  ok("a snapshot keeps the version of what it was cut from",
     snap.version === PAYLOAD_VERSION, String(snap.version));
  ok("a snapshot holds the selected notes and only them",
     JSON.stringify(snap.notes.map((n) => n.id)) === '["a","b"]', JSON.stringify(snap.notes.map((n) => n.id)));
  ok("and nothing of a note left out is anywhere in it",
     !said.includes("фраза-третьей-заметки") && !said.includes('"c.md"') && !said.includes("Третья"),
     said.slice(0, 300));
  ok("its links run only between what was selected",
     JSON.stringify(snap.notes.find((n) => n.id === "a")!.links) === '["b.md"]',
     JSON.stringify(snap.notes.find((n) => n.id === "a")!.links));
  ok("and so do its semantic edges",
     JSON.stringify(snap.semantic) === '[{"s":"a","t":"b"}]', JSON.stringify(snap.semantic));
  ok("its positions are the ones sent, not the committed layout",
     JSON.stringify(snap.layout.nodes) === '{"a":[100,-21],"b":[300,40]}', JSON.stringify(snap.layout.nodes));
  ok("a neighbour answers nowhere in it", snap.bases.far === null, JSON.stringify(snap.bases));
  ok("it says that it is a snapshot", snap.snapshot === true);
  /* The recipient has no choice kept, so the snapshot opens in the language it
     carries: the one it was cut in, not the base's. */
  ok("it speaks the language it was cut in", snap.language === "ru" && whole.language === "en", snap.language);
  ok("chips only for the types it holds",
     JSON.stringify(Object.keys(snap.groups)) === '["meta"]', JSON.stringify(snap.groups));
  ok("and its date is that of what it holds", snap.generated === "2026-01-02", snap.generated);
  ok("an id nobody has is not a note", snapshotOf(whole, ["a", "nobody"], {}, "en").notes.length === 1);
  /* A snapshot is sent alone, and the files of the project stay behind: cut
     from a page that knew where they answer, it is told nothing of it. */
  ok("a snapshot is told no place the project's files answer at",
     !("filesAt" in snapshotOf({ ...whole, filesAt: "/base/file/" }, ["a"], {}, "en")));

  /* The drawing inside a note goes with it, and a drawing of a note left out
     does not. This base draws one. */
  const own = readBase(HELD, ROOT).payload;
  const drawn = own.notes.find((n) => /<!--\s*kbdd:begin id=/.test(n.body))!;
  const plain = own.notes.find((n) => !/kbdd:begin/.test(n.body))!;
  ok("a drawing goes with the note it is drawn in",
     Object.keys(snapshotOf(own, [drawn.id], {}, "en").graphs).length === Object.keys(own.graphs).length
       && Object.keys(own.graphs).length > 0,
     JSON.stringify(Object.keys(snapshotOf(own, [drawn.id], {}, "en").graphs)));
  ok("and stays behind with it",
     JSON.stringify(snapshotOf(own, [plain.id], {}, "en").graphs) === "{}",
     JSON.stringify(Object.keys(snapshotOf(own, [plain.id], {}, "en").graphs)));
}

function shipped(){
  const baseRead = readBase(HELD, ROOT);
  const data = baseRead.payload;
  const known = parseBase(readFileSync(join(ROOT, BASE_FILE), "utf8"), BASE_FILE);
  ok("the payload names the layout file, so the page holds no copy of the path",
     data.layout.path === MAP_LAYOUT, data.layout.path);
  // Nothing walks the base in the browser, so no list of folders travels in
  // the payload.
  ok("the payload carries no list the page has no use for", !("skip" in data),
     JSON.stringify(Object.keys(data)));
  ok("the payload carries the whole vocabulary, in the order the base declares it",
     JSON.stringify(data.types.known) === JSON.stringify(known.types.map((t) => t.id)));
  ok("and the fallback the page uses for a half-written note",
     data.types.default === known.default);
  ok("every group drawn as a chip is one of the declared types",
     Object.keys(data.groups).every((g) => data.types.known!.includes(g)));
  const present = new Set(data.notes.map((n) => n.type));
  ok("a chip is only drawn for a type some note actually has",
     JSON.stringify(Object.keys(data.groups).sort()) === JSON.stringify([...present].sort()));
  const ids = new Set(data.notes.map((n) => n.id));
  ok("every position in the layout belongs to a note that exists",
     Object.keys(data.layout.nodes).every((s) => ids.has(s)));
  ok("the shipped base declares every type its notes use",
     [...present].every((t) => known.types.some((d) => d.id === t)));
}

/* Two notes whose files are named alike.
 *
 * `README.md` at the root of a project and `README.md` at the root of the corpus
 * inside it are both conventions, and neither folder chose the name. Without
 * ADR-0007 the second takes the first's place in the page's index, and the only
 * evidence is a node count nobody is counting.
 */
function naming(){
  const files = [
    { path: "README.md", text: "# Корень\n" },
    { path: "notes/README.md", text: "# Корпус\n" },
    { path: "notes/alone.md", text: "# Один такой\n" },
  ];
  const notes = readNotes(files, TYPES, noteLinks);
  const by = Object.fromEntries(notes.map((n) => [n.path, n.id]));
  ok("a note whose file name is nobody else's keeps answering to it",
     by["notes/alone.md"] === "alone");
  ok("notes that share a file name answer to their paths instead",
     by["README.md"] === "README.md" && by["notes/README.md"] === "notes/README.md");
  ok("no two notes answer to the same name",
     new Set(notes.map((n) => n.id)).size === notes.length);
  ok("the title stays the heading, not the name the note answers to",
     notes.find((n) => n.path === "notes/README.md")!.title === "Корпус");
}

describing();
connecting();
/* Front matter as YAML reads it, not as a line reads it: quotes and a
   comment are not part of the value, and a closing line at the end of the
   file closes. */
function frontMatterRead(){
  const types = { known: ["decision", "note"], default: "note" };
  const [quoted, commented, last] = readNotes([
    { path: "a.md", text: '---\ntype: "decision"\nstatus: \'accepted\'\n---\n# A\n' },
    { path: "b.md", text: "---\ntype: decision # was a note\n---\n# B\n" },
    { path: "c.md", text: "---\ntype: decision\n---" },
  ], types, () => []);
  ok("a quoted type is the word inside the quotes",
     quoted.type === "decision" && quoted.status === "accepted", JSON.stringify(quoted));
  ok("a comment after the type is not the type", commented.type === "decision", commented.type);
  ok("front matter that ends the file is front matter", last.type === "decision", last.type);
  ok("a comment line in front matter is not the title",
     readNotes([{ path: "d.md", text: "---\n# keep this\ntype: note\n---\n# D\n" }], types, () => [])[0].title === "D");
  /* A shell comment in a fence above the heading must not take its place. */
  ok("a `# ` line in a fence is not the title",
     readNotes([{ path: "e.md", text: "```sh\n# install\n```\n\n# E\n" }], types, () => [])[0].title === "E");
}
frontMatterRead();
/* A note read again after the page saved it. A copy of these rules kept by
   the page diverges from them: it would crash on a base with no vocabulary and
   rename a namesake's node. */
function rereading(){
  const twin = { path: "kb/README.md", id: "kb/README.md", title: "Вложенная", type: "note",
                 status: "", updated: "", body: "", links: [], files: [] };
  const again = rereadNote(twin, "---\ntype: note\nupdated: 2026-09-30\n---\n\n# Правленая\n\n[к корню](../README.md)\n",
                           { known: ["note", "index"], default: "index" }, noteLinks);
  ok("a saved note keeps the name it answers to", again.id === "kb/README.md" && again.path === "kb/README.md");
  ok("and its title, date and links are read again",
     again.title === "Правленая" && again.updated === "2026-09-30"
     && JSON.stringify(again.links) === '["README.md"]', JSON.stringify(again));
  const loose = rereadNote(twin, "---\ntype: whatever\n---\n\n# Х\n", { known: null, default: "note" }, noteLinks);
  ok("a base with no vocabulary keeps the type as written", loose.type === "whatever");
  const unknown = rereadNote(twin, "---\ntype: typo\n---\n\n# Х\n", { known: ["note"], default: "index" }, noteLinks);
  ok("an undeclared type falls back to the default rather than refusing a half-typed file",
     unknown.type === "index");
  const bare = rereadNote(twin, "no heading\n", { known: ["note"], default: "index" }, noteLinks);
  ok("no heading: the file's stem", bare.title === "README");
  const far = rereadNote({ ...twin, id: "left:a/b.md", path: "left:a/b.md", base: "left", file: "a/b.md", foreign: true },
                         "# Б\n\n[рядом](c.md)\n", { known: null, default: "index" }, noteLinks, "a/b.md");
  ok("an atlas note keeps what it carries and reads its links from its own file",
     far.base === "left" && far.foreign === true && far.id === "left:a/b.md"
     && JSON.stringify(far.links) === '["a/c.md"]', JSON.stringify(far));
  /* A link into a neighbour is landed by the build, which knows the neighbour;
     the page reading a saved note knows only its text. */
  const mine = rereadNote({ ...twin, id: "home:README", path: "README.md", base: "home",
                            file: "README.md", reaching: ["left:out"] },
                          "# Дом\n\n[к своей](kept.md)\n", { known: null, default: "index" }, noteLinks);
  ok("an atlas note keeps its landings in the neighbours, which its text alone does not reach",
     JSON.stringify(mine.links) === '["kept.md","left:out"]', JSON.stringify(mine.links));
}

reading();
roundTrip();
assembling();
bareBase();
shipped();
naming();
snapshotting();
rereading();
staying();

/* One rule for every way in: a path a note is read or written at is relative
   to its base and stays in it. The server, `save_note`, `note` and
   `links` all ask this one function. */
function staying(){
  ok("a path inside the base is not refused", outsideBase("kb/one.md") === null);
  ok("an absolute path is refused", outsideBase("/etc/hosts")?.code === "path-absolute");
  ok("a backslash is refused, being no separator here", outsideBase("kb\\one.md")?.code === "path-absolute");
  ok("a path that climbs is refused, even one that starts inside",
     outsideBase("kb/../../escape.md")?.message.includes("climbs out of the base") === true);
  ok("a name with two dots that does not climb is not refused", outsideBase("kb/a..b.md") === null);
}

/* The colour of a note type is the base's to declare: a preset of the
   palette or a hex, carried to the page in the chips' groups. */
function colouring(){
  const coloured = GOOD_BASE.replace("  - {id: note, label: Заметки}", "  - {id: note, label: Заметки, color: '3'}");
  const read = parseBase(coloured, "test.yaml");
  ok("a type may name its colour", read.types[0].color === "3" && read.types[1].color === null,
     JSON.stringify(read.types));
  rejects("and a colour outside the palette is refused by name",
          () => parseBase(GOOD_BASE.replace("{id: note, label: Заметки}", "{id: note, label: Заметки, color: '9'}"),
                          "test.yaml"), "color must be a preset");
  const notes = readNotes([{ path: "a.md", text: "---\ntype: note\n---\n\n# А\n" }],
                          { known: ["note", "other"], default: "other" }, noteLinks);
  const payload = buildPayload({ id: "c", notes, graphs: [], base: read,
                                 layout: { path: MAP_LAYOUT, text: null } });
  ok("the colour reaches the page with the chip", payload.groups.note?.color === "3",
     JSON.stringify(payload.groups));
  ok("a preset is painted by the palette, so it follows the theme", paint("3") === "var(--c3)");
  ok("a hex is painted as it is, and nothing as the fallback",
     paint("#ff0000") === "#ff0000" && paint(null, "x") === "x" && paint(undefined) === "var(--muted)");
}

colouring();
report();
