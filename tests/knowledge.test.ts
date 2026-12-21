/* What the tool reads in a project, and what it leaves alone.
 *
 *     node tests/knowledge.test.ts
 *
 * The bases here are made rather than taken from the repository, because the
 * question is what happens in somebody else's project — and this repository is
 * a project arranged for the tool. In one that is not, a tool that takes
 * everything for knowledge until a list says otherwise finds documents by the
 * hundred, because such a list is always one folder behind (ADR-0001).
 */
import "./machine-guard.ts";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { parseBase } from "../core/base.ts";
import { declareKnowledge, undeclareKnowledge } from "../core/declaration.ts";
import { declare, undeclare } from "../shell/knowledge.ts";
import { BASE_FILE, DATA, MAP_LAYOUT, MACHINE, REGISTRY } from "../shell/paths.ts";
import { knowledgeFiles, readBase } from "../shell/read-base.ts";
import { ok, rejects, report, temporary } from "./harness.ts";

/* The registry the acts below are handed: the test machine's, unless a test
   names another. */
let HELD = REGISTRY;

function project(config: string, files: Record<string, string>){
  const root = temporary("kbdd-");
  mkdirSync(dirname(join(root, BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), config, "utf8");
  for (const [rel, text] of Object.entries(files)){
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text, "utf8");
  }
  return root;
}

const NOTES = {
  "notes/one.md": "# One\n",
  "notes/deep/two.md": "# Two\n",
  "README.md": "# A project\n",
  "src/main.js": "// not a note\n",
  "vendor/three.md": "# Not knowledge\n",
};

function reading(){
  const declared = project("name: example\nknowledge: [notes, README.md]\n", NOTES);
  ok("a declared folder is read whole",
     JSON.stringify(knowledgeFiles(declared, ["notes", "README.md"]).files)
     === JSON.stringify(["README.md", "notes/deep/two.md", "notes/one.md"]),
     JSON.stringify(knowledgeFiles(declared, ["notes", "README.md"]).files));

  /* The failure an allowlist prevents, stated as a test: everything is knowledge
     until something excludes it, and the something is written by hand. */
  ok("an undeclared folder is not read, however much markdown is in it",
     !knowledgeFiles(declared, ["notes", "README.md"]).files.includes("vendor/three.md"));

  ok("a project that declares nothing is an empty base, not a full one",
     knowledgeFiles(project("name: example\n", NOTES), []).files.length === 0);

  /* On the tool's own words, not on any error that happens to name the path.
     Without the check the walk still throws — ENOENT from `stat`, which mentions
     `absent` too — so an assertion on the path alone passes for the wrong reason
     and the rule is not held at all. */
  rejects("a declared path that is not there is an error rather than nothing",
          () => knowledgeFiles(project("name: example\n", NOTES), ["absent"]),
          "declared knowledge 'absent'");
  /* A single file that is not a note is refused the way a missing path is:
     skipped without a word, the list would say 'read this' and nothing would be
     read. */
  const withText = project("name: example\n", { ...NOTES, "notes.txt": "plain\n" });
  rejects("a declared single file that is not a note is an error too",
          () => knowledgeFiles(withText, ["notes.txt"]), "declared knowledge 'notes.txt' is not a note");
  let code: unknown = null;
  try { knowledgeFiles(withText, ["notes.txt"]); } catch (err){ code = (err as { code?: unknown }).code; }
  ok("and both are typed refusals a page can word", code === "knowledge-not-a-note", String(code));
  try { knowledgeFiles(withText, ["absent"]); code = null; } catch (err){ code = (err as { code?: unknown }).code; }
  ok("the missing one too", code === "no-such-path", String(code));
}

function typing(){
  const loose = project("name: example\nknowledge: [notes]\n",
                        { "notes/a.md": "---\ntype: recipe\n---\n\n# A\n" });
  const payload = readBase(HELD, loose).payload;
  ok("a base with no vocabulary keeps the type its note wrote",
     payload.notes[0].type === "recipe", payload.notes[0].type);
  /* The tool has no better word for it and does not invent one. */
  ok("and the chip carries the type itself as its label",
     payload.groups.recipe.label === "recipe", JSON.stringify(payload.groups));

  const strict = project("name: example\nknowledge: [notes]\n"
                         + "types:\n  - {id: note, label: Заметки}\ndefault: note\n",
                         { "notes/a.md": "---\ntype: recipe\n---\n\n# A\n" });
  rejects("a base that declared a vocabulary still refuses a type outside it",
          () => readBase(HELD, strict), "recipe");
}

/* A title taken from the folder instead would read the folder's name, which
   agrees with the README only until one of the two is renamed: a corpus may
   keep its README in a declared path, such as `kb/README.md`. */
function titling(){
  const root = project("name: example\nknowledge: [kb]\n",
                       { "kb/README.md": "# Настоящее имя\n", "kb/a.md": "# A\n" });
  ok("the title comes from a README of a declared path, not from the folder",
     readBase(HELD, root).payload.title === "Настоящее имя", readBase(HELD, root).payload.title);
}

/* What the page calls itself. Not the folder — a third word, neither the base's
   identity nor this machine's word for it (ADR-0007) — because the page keeps a
   person's choices under it and titles a base without a README by it. The
   folder here is `kbdd-XXXXXX` and the base says `example`, so answering with
   the wrong one of the two cannot pass. */
function naming(){
  const root = project("name: example\nknowledge: [kb]\n", { "kb/a.md": "# A\n" });
  ok("a page is named by what its base calls itself, not by the folder",
     readBase(HELD, root).payload.id === "example", readBase(HELD, root).payload.id);
  ok("and a base without a README is titled by that name too",
     readBase(HELD, root).payload.title === "example", readBase(HELD, root).payload.title);
  const bare = project("knowledge: [kb]\n", { "kb/a.md": "# A\n" });
  ok("a base that declares no name is named by its folder, the one word left",
     readBase(HELD, bare).payload.id === basename(bare), readBase(HELD, bare).payload.id);
}

/* Declaring a path without opening the file.
 *
 * The list is the one thing a freshly connected project has to be told, and
 * without this the only way to tell it is to find `.kbdd/data/base.yaml` and
 * edit it. So the same discipline the registry line has: the entry goes in as text
 * and the rest of the file is left alone, because it is hand-written and full of
 * comments a YAML round trip would eat (ADR-0006).
 */
const CONFIG = `# Что база знает о себе.

name: example

# Пути, которые инструмент читает как заметки.
knowledge: []

# Комментарий, который правка не имеет права съесть.
language: ru
`;

function declaring(){
  const first = declareKnowledge(CONFIG, "docs", "x");
  ok("the first path turns the empty list into a block",
     parseBase(first, "x").knowledge.join() === "docs", first);
  ok("and the comments are all still there",
     first.split("\n").filter((l) => l.trim().startsWith("#")).length
     === CONFIG.split("\n").filter((l) => l.trim().startsWith("#")).length, first);

  const both = declareKnowledge(first, "README.md", "x");
  ok("the second goes in after the first, not before it",
     JSON.stringify(parseBase(both, "x").knowledge) === '["docs","README.md"]',
     JSON.stringify(parseBase(both, "x").knowledge));
  ok("and nothing below the list moved",
     both.includes("# Комментарий, который правка не имеет права съесть.\nlanguage: ru"), both);

  ok("taking one of two out leaves the other",
     JSON.stringify(parseBase(undeclareKnowledge(both, "docs", "x"), "x").knowledge)
     === '["README.md"]');
  /* The state a fresh base starts in is also the state it comes back to. A key
     left standing with nothing under it parses the same, but the next hand that
     opens the file should see the shape it saw before. */
  ok("taking the last one out leaves exactly the file that was there",
     undeclareKnowledge(first, "docs", "x") === CONFIG,
     JSON.stringify(undeclareKnowledge(first, "docs", "x")));

  /* A project that declared nothing at all, rather than declaring nothing
     explicitly — the tool has to be able to open somebody else's arrangement. */
  const bare = declareKnowledge("name: example\n", "docs", "x");
  ok("a config with no 'knowledge' key at all gets the block written for it",
     parseBase(bare, "x").knowledge.join() === "docs", bare);

  /* Paths come from a picker, but a folder is named by whoever made it, and a
     colon in a plain scalar is a mapping. Written wrong it would not fail here —
     it would fail later, in a file nobody was looking at. */
  const odd = declareKnowledge(CONFIG, "notes: drafts", "x");
  ok("a path a plain scalar would mangle is quoted, and reads back as written",
     parseBase(odd, "x").knowledge.join() === "notes: drafts", odd);
  ok("and it can be taken out again by the same name",
     undeclareKnowledge(odd, "notes: drafts", "x") === CONFIG, odd);
  /* A folder whose name YAML reads as something other than a string. */
  for (const word of ["null", "true", "123"]){
    const named = declareKnowledge(CONFIG, word, "x");
    let read: string[] = [];
    try { read = parseBase(named, "x").knowledge; } catch { read = []; }
    ok(`a folder called ${word} reads back as its name`, read.join() === word, named);
    ok(`and comes out again: ${word}`, undeclareKnowledge(named, word, "x") === CONFIG);
  }

  rejects("rejects: a path already declared",
          () => declareKnowledge(first, "docs", "x"), "already declared");
  rejects("rejects: a path from outside the project",
          () => declareKnowledge(CONFIG, "/etc", "x"), "from the project's root");
  rejects("rejects: a path that climbs out of it",
          () => declareKnowledge(CONFIG, "../elsewhere", "x"), "climbs out");
  /* The root is not a folder of knowledge: an allowlist of everything is the
     list of exclusions written the other way round (ADR-0001). Written as './'
     it would trim down to the empty path, and the base would read its whole
     project with broken paths. */
  for (const root of ["./", ".", "./."])
    rejects(`rejects: the project root as knowledge, written '${root}'`,
            () => parseBase(`name: example\nknowledge: ['${root}']\n`, "x"), "is the whole project");
  rejects("rejects: declaring the root through the edit too",
          () => declareKnowledge(CONFIG, "./", "x"), "is the whole project");
  rejects("rejects: taking out one that was never declared",
          () => undeclareKnowledge(CONFIG, "docs", "x"), "is not declared here");
  /* Written on one line, a list cannot take a line. Said out loud rather than
     guessed at: an insertion into `[a, b]` produces a file that is neither. */
  rejects("rejects: a list already written on one line",
          () => declareKnowledge("name: example\nknowledge: [docs]\n", "more", "x"),
          "written on one line");
}

/* The same two edits as acts on a base rather than on a string, which is where
 * the rest of the rules are: what the disk is asked and when, what a path made of
 * nothing means, and what comes back.
 *
 * Written twice — once inside the HTTP handler, once in the agent shell — the
 * copies diverge. Asked here of the rule itself, so that neither shell is where
 * a mutation has to be caught.
 */
const config = (root: string) => readFileSync(join(root, BASE_FILE), "utf8");
const config_ = config;

/* An edit that may be refused, as a value rather than as an exception.
 *
 * A bare call turns every mutation that makes the rule throw into a stack trace
 * where a named failure belongs — and takes every check below it down as well,
 * so the run says «this file died» instead of which rule stopped holding. */
const tried = <T>(run: () => T): { got?: T; no?: string } => {
  try { return { got: run() }; }
  catch (trouble){ return { no: (trouble as Error).message }; }
};

function changing(){
  const root = project("name: example\nknowledge: []\n", { "docs/a.md": "# A\n" });

  const after = tried(() => declare(HELD, root, "docs"));
  ok("declaring answers with the list it just made",
     after.got?.knowledge.join() === "docs", after.no ?? JSON.stringify(after.got));
  ok("and the file says the same, so the answer is not a story about it",
     parseBase(config(root), BASE_FILE).knowledge.join() === "docs", config(root));

  /* A declared path that is not there stops the base being built at all, so it
     is refused while somebody is looking rather than left to break the page. */
  const before = config(root);
  rejects("a path the disk has not is refused",
          () => declare(HELD, root, "nowhere"), "no 'nowhere' in this base");
  ok("and that refusal leaves the config alone", config(root) === before, config(root));

  /* Asked about one path, answered about one, rather than falling through to
     the core, which is asked about a list and says so. */
  rejects("no path at all is refused in those words",
          () => declare(HELD, root, ""), "path is missing");
  rejects("and so is a path made of nothing but space",
          () => declare(HELD, root, "   "), "path is missing");

  /* The order between the model and the disk, and it is the model first: a path
     that climbs is refused before `join` asks the disk about somewhere else. */
  rejects("a path that climbs out never reaches the disk",
          () => declare(HELD, root, "../elsewhere"), "climbs out");
  rejects("and neither does one that starts at the root",
          () => declare(HELD, root, "/etc"), "from the project's root");

  /* Undeclaring asks the disk nothing, and must not: the commonest reason to
     take a line out is that what it named has gone. */
  rmSync(join(root, "docs"), { recursive: true, force: true });
  const off = tried(() => undeclare(HELD, root, "docs"));
  ok("a path is taken out though what it named is no longer there",
     off.got?.knowledge.length === 0, off.no ?? config(root));
}

/* A list the way many formatters write it, with its items at the margin, is
   valid YAML. An item added at two spaces under it makes a file that does not
   parse; written before it is read back, it would fail every command on the
   base after it. The item takes the indent the list has, and what is
   written has been read back first. */
function shapesOfAList(){
  for (const [shape, config] of [["at the margin", "name: example\nknowledge:\n- notes\n"],
                                 ["at four spaces", "name: example\nknowledge:\n    - notes\n"]]){
    const root = project(config, { "notes/a.md": "# A\n", "docs/b.md": "# B\n" });
    const after = tried(() => declare(HELD, root, "docs"));
    ok(`a path is declared under a list ${shape}`,
       after.got?.knowledge.join() === "notes,docs", after.no ?? JSON.stringify(after.got));
    ok(`and the file reads back the same (${shape})`,
       tried(() => parseBase(config_(root), BASE_FILE)).got?.knowledge.join() === "notes,docs", config_(root));
    const off = tried(() => undeclare(HELD, root, "notes"));
    ok(`and a path is taken out of it (${shape})`, off.got?.knowledge.join() === "docs", off.no ?? config_(root));
  }
  /* A shape no line edit foresees — an item written as a folded scalar, whose
     text is on the next line — is refused, and the file is left as it was. */
  const odd = "name: example\nknowledge:\n  - >-\n    notes\n";
  const root = project(odd, { "notes/a.md": "# A\n", "docs/b.md": "# B\n" });
  rejects("an edit that would not read back is refused", () => declare(HELD, root, "docs"), "would not read back");
  ok("and the file is left as it was", config_(root) === odd, config_(root));
}

/* A symbolic link inside declared knowledge can lead out of the base, and what
 * lies there is somebody else's: it must not reach the page, the snapshot or an
 * agent. Such a link is not read and is named, so a base holding one does not
 * leak and does not turn red without a word either. A link that stays inside
 * the base is read as any note is. */
function linkingOut(){
  const root = project("name: example\nknowledge:\n  - kb\n", { "kb/a.md": "# A\n" });
  const away = temporary("kbdd-away-");
  mkdirSync(join(away, "deep"));
  writeFileSync(join(away, "secret.md"), "# Чужое\n", "utf8");
  writeFileSync(join(away, "deep/d.md"), "# Тоже чужое\n", "utf8");
  symlinkSync(join(away, "secret.md"), join(root, "kb/secret.md"));
  symlinkSync(join(away, "deep"), join(root, "kb/deep"));
  symlinkSync(join(away, "gone.md"), join(root, "kb/gone.md"));
  symlinkSync(join(root, "kb/a.md"), join(root, "kb/alias.md"));
  symlinkSync(away, join(root, "linked"));

  const walked = knowledgeFiles(root, ["kb"]);
  ok("a link inside declared knowledge that leads out of the base is not read",
     JSON.stringify(walked.files) === '["kb/a.md","kb/alias.md"]', JSON.stringify(walked));
  ok("and is named, folder, note or link to nothing alike",
     JSON.stringify(walked.outside) === '["kb/deep","kb/gone.md","kb/secret.md"]', JSON.stringify(walked));
  const declaredLink = knowledgeFiles(root, ["linked", "linked/deep"]);
  ok("a declared path that is itself a link out, or lies under one, is not read either",
     declaredLink.files.length === 0
       && JSON.stringify(declaredLink.outside) === '["linked","linked/deep"]', JSON.stringify(declaredLink));

  const baseRead = readBase(HELD, root);
  ok("so nothing from outside reaches the payload",
     !JSON.stringify(baseRead.payload).includes("чужое"), JSON.stringify(baseRead.payload.notes.map((n) => n.path)));
  ok("and the read says what it did not read",
     JSON.stringify(baseRead.outside) === '["kb/deep","kb/gone.md","kb/secret.md"]', JSON.stringify(baseRead.outside));

  const linkedRoot = join(temporary("kbdd-linked-"), "base");
  symlinkSync(root, linkedRoot);
  ok("a base reached through a link of its own still reads its notes",
     JSON.stringify(knowledgeFiles(linkedRoot, ["kb"]).files) === '["kb/a.md","kb/alias.md"]');

  /* Declaring is a client naming a path, and the disk is asked as it is for a
     read or a write: a link out would declare what the walk then skips. */
  const before = config(root);
  rejects("a path through a link out of the base is not declared",
          () => declare(HELD, root, "linked"), "does not resolve inside the base");
  ok("and that refusal leaves the config alone", config(root) === before, config(root));
}

/* The base's own data files are held to the rule its notes are. A graph, a
 * schema or a layout read through a link out of the base is YAML from somebody
 * else's folder, and it reaches the page and the snapshot as the notes would.
 * A data folder that is such a link, or a single file in one, is not read and is
 * named; a link that stays inside the base is read as any file is. The
 * declaration is the one data file without which there is no base, so through a
 * link out it is refused rather than skipped. */
function dataLinkingOut(){
  const away = temporary("kbdd-away-");
  const graph = (id: string, title: string) => `id: ${id}\ntitle: ${title}\nnodes:\n  - {id: n, label: N}\n`;
  writeFileSync(join(away, "g.yaml"), graph("g", "Чужой граф"), "utf8");
  writeFileSync(join(away, "layout.json"), '{"nodes": {"a": [4242, 4242]}}', "utf8");
  const elsewhere = temporary("kbdd-elsewhere-");
  writeFileSync(join(elsewhere, "base.yaml"), "name: elsewhere\nknowledge: [kb]\n", "utf8");

  const folder = project("name: example\nknowledge: [kb]\n", { "kb/a.md": "# A\n" });
  symlinkSync(away, join(folder, `${DATA}/graphs`));
  const linkedFolder = readBase(HELD, folder);
  ok("a data folder that is a link out of the base is not read",
     linkedFolder.graphs.length === 0 && !JSON.stringify(linkedFolder.payload).includes("Чужой"),
     JSON.stringify(linkedFolder.graphs));
  ok("and is named", JSON.stringify(linkedFolder.outside) === `["${DATA}/graphs"]`,
     JSON.stringify(linkedFolder.outside));

  const file = project("name: example\nknowledge: [kb]\n", {
    "kb/a.md": "# A\n",
    [`${DATA}/graphs/own.yaml`]: graph("own", "Свой"),
    "shared/other.yaml": graph("other", "Свой тоже"),
  });
  symlinkSync(join(away, "g.yaml"), join(file, `${DATA}/graphs/g.yaml`));
  symlinkSync(join(file, "shared/other.yaml"), join(file, `${DATA}/graphs/alias.yaml`));
  mkdirSync(dirname(join(file, MAP_LAYOUT)), { recursive: true });
  symlinkSync(join(away, "layout.json"), join(file, MAP_LAYOUT));
  const linkedFile = readBase(HELD, file);
  ok("a data file that is a link out of the base is not read; one that stays inside is",
     JSON.stringify(linkedFile.graphs.map((g) => g.id)) === '["other","own"]'
       && !JSON.stringify(linkedFile.payload).includes("Чужой"),
     JSON.stringify(linkedFile.graphs.map((g) => g.id)));
  ok("the layout through a link out is not read either",
     JSON.stringify(linkedFile.payload.layout.nodes) === "{}", JSON.stringify(linkedFile.payload.layout));
  ok("and both are named", JSON.stringify(linkedFile.outside) === `["${DATA}/graphs/g.yaml","${MAP_LAYOUT}"]`,
     JSON.stringify(linkedFile.outside));

  const declaration = project("name: example\nknowledge: [kb]\n", { "kb/a.md": "# A\n" });
  rmSync(join(declaration, BASE_FILE));
  symlinkSync(join(elsewhere, "base.yaml"), join(declaration, BASE_FILE));
  rejects("a declaration through a link out of the base is refused",
          () => readBase(HELD, declaration), "does not resolve inside the base");
}

/* The one base whose knowledge is not a person's to declare: the connections
 * base comes with the tool, and so does what it reads (ADR-0006). The screen
 * and the agent shell refuse it by one rule: kept in one shell alone, the
 * refusal would leave the other open.
 */
function theListItself(){
  const root = project("name: connections\nknowledge: []\n", { "docs/a.md": "# A\n" });
  /* A base of that name that is not the list, made first: the question is which
     base sits at the root the registry is held at, not what a base calls itself
     (ADR-0007). Compared by name, this one would be refused too — and it is an
     ordinary project of somebody's that happens to have chosen the word. */
  const said = tried(() => declare(HELD, root, "docs"));
  ok("a base merely called `connections` declares knowledge like any other",
     said.got?.knowledge.join() === "docs", said.no ?? config(root));

  const list = project("name: connections\nknowledge: []\n", { "docs/a.md": "# A\n" });
  HELD = list;
  try {
    rejects("the base the registry is held at is refused its knowledge",
            () => declare(HELD, list, "docs"), "comes with the tool");
    rejects("and refused taking one out again",
            () => undeclare(HELD, list, "docs"), "comes with the tool");
  } finally { HELD = REGISTRY; }
  ok("and nothing was written to it", parseBase(config(list), BASE_FILE).knowledge.length === 0,
     config(list));
}

/* By the rule of the place the base sits in, which is the one predicate that
 * answers «by whose rule is this read» (ADR-0006).
 *
 * A base kept in the machine's own folder names its neighbours by path, and read
 * by a project's rule that is an error — reported as a neighbour nobody touched,
 * which would be the wrong sentence for it. The registry itself never
 * gets this far, so this is the case that keeps the predicate honest.
 */
function byWhoseRule(){
  const own = join(MACHINE, "kept-where-the-machine-keeps-its-own");
  mkdirSync(join(own, "docs"), { recursive: true });
  mkdirSync(dirname(join(own, BASE_FILE)), { recursive: true });
  writeFileSync(join(own, BASE_FILE),
                "name: oddly-placed\nknowledge: []\nbases:\n"
                + `  elsewhere: ${join(MACHINE, "somewhere-else")}\n`, "utf8");
  writeFileSync(join(own, "docs/a.md"), "# A\n", "utf8");
  const said = tried(() => declare(HELD, own, "docs"));
  ok("a base in the machine's own place is read by the machine's rule",
     said.got?.knowledge.join() === "docs", said.no ?? config(own));
  rmSync(own, { recursive: true, force: true });
}

/* Asked of the build rather than of `readLayout`: what happens to the
   arrangement when a path stops being knowledge. */
function forgetting(){
  const root = project("name: example\nknowledge:\n  - notes\n  - docs\n",
                       { "notes/a.md": "# A\n", "docs/b.md": "# B\n",
                         [MAP_LAYOUT]: JSON.stringify({ nodes: { a: [10, 20], b: [30, 40] } }) });
  ok("both notes are arranged while both paths are declared",
     JSON.stringify(readBase(HELD, root).payload.layout.nodes)
     === JSON.stringify({ a: [10, 20], b: [30, 40] }),
     JSON.stringify(readBase(HELD, root).payload.layout.nodes));

  const config = join(root, BASE_FILE);
  writeFileSync(config, undeclareKnowledge(readFileSync(config, "utf8"), "docs", BASE_FILE), "utf8");
  const after = readBase(HELD, root).payload;
  ok("a note whose path is no longer declared is gone from the map",
     after.notes.every((n) => !n.path.startsWith("docs/")),
     JSON.stringify(after.notes.map((n) => n.path)));
  ok("and its position goes with it, rather than sitting in the payload forever",
     JSON.stringify(after.layout.nodes) === JSON.stringify({ a: [10, 20] }),
     JSON.stringify(after.layout.nodes));
}

reading();
/* A line the tool adds to a base's own file takes the base language, the
   same as the text of a new base does (ADR-0019). */
function language(){
  const said = (lang: string) => declareKnowledge(`name: example\nlanguage: ${lang}\n`, "docs", "x");
  ok("a Russian base gets the comment in Russian",
     said("ru").includes("# Пути, которые инструмент читает как заметки."), said("ru"));
  ok("an English base gets it in English",
     said("en").includes("# The paths the tool reads as notes.") && !/[а-яё]/i.test(said("en")), said("en"));
  /* A base language the tool has no words for gets English, and a region does
     not hide a dictionary it has. */
  ok("a German base gets it in English",
     said("de").includes("# The paths the tool reads as notes.") && !/[а-яё]/i.test(said("de")), said("de"));
  ok("a Russian base with a region gets it in Russian",
     said("ru-RU").includes("# Пути, которые инструмент читает как заметки."), said("ru-RU"));
}

declaring();
language();
shapesOfAList();
changing();
linkingOut();
dataLinkingOut();
theListItself();
byWhoseRule();
forgetting();
typing();
titling();
naming();
report();
