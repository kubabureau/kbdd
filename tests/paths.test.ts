/* Where the tool's own things live, and the rule that one module knows it.
 *
 *     node tests/paths.test.ts
 *
 * The layout lives in `.kbdd/` (ADR-0001). A layout written down in
 * six files moves in six commits and disagrees with itself in between, so the
 * rule is not «paths.ts exists» but «nothing else writes one», and that is what
 * the scan below holds.
 */
import "./machine-guard.ts";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BUILT, BASE_FILE, KBDD, MAP_LAYOUT_FILES, inside, isBase } from "../shell/paths.ts";
import { ok, report, temporary } from "./harness.ts";

const TOOL = fileURLToPath(new URL("..", import.meta.url));

function project(config: string, files: Record<string, string> = {}){
  const root = temporary("kbdd-");
  mkdirSync(dirname(join(root, BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), config, "utf8");
  for (const [rel, text] of Object.entries(files)){
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text, "utf8");
  }
  return root;
}

function recognising(){
  const root = temporary("kbdd-");
  ok("a folder with nothing in it is not a base", !isBase(root));
  ok("and one with the tool's place in it is", isBase(project("name: example\n")));
  ok("what is inside the tool's place is the tool's to write",
     inside(".", `${KBDD}/kb.html`) && inside(".", BASE_FILE));
  ok("and a note of the project is not",
     !inside(".", "README.md") && !inside(".", "notes/one.md"));
  ok("nor is anything above it", !inside(".", "../elsewhere.md"));
}

/* Every file of a tree with the moment it was last written, so a build can be
   asked what it touched rather than trusted about it. */
const snapshot = (root: string, rel = ""): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })){
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, snapshot(root, path));
    else out[path] = statSync(join(root, path)).mtimeMs;
  }
  return out;
};

/* The invariant of ADR-0001, and the reason it is written as one: «leave no
 * mess» is either something a test can fail on or it is an intention.
 *
 * Asked of a project the tool has just been pointed at — no graphs, no
 * measures — because that is the case the decision is about: `data/`
 * landing beside somebody's sources and `.gitconfig`, and their documents
 * becoming knowledge by a guess.
 *
 * One behaviour does write outside `.kbdd/`: a generated block is rewritten
 * inside a note the project declared (ADR-0002). It writes into a file a
 * project handed over by name, never near a file the tool found by itself.
 */
const built = (root: string) => {
  const before = snapshot(root);
  execFileSync("node", [join(TOOL, "shell/cli.ts"), "build", root], { stdio: "ignore" });
  return Object.entries(snapshot(root))
    .filter(([path, at]) => before[path] === undefined || before[path] !== at)
    .map(([path]) => path);
};

function notSoiling(){
  const bare = project("name: example\n", { "notes/a.md": "# A\n" });
  ok("a project that declared nothing gets the tool's own place and nothing else",
     built(bare).every((path) => path.startsWith(`${KBDD}/`)),
     built(bare).filter((path) => !path.startsWith(`${KBDD}/`)).join(", "));

  /* And the other half of the rule: what a project declared may be written
     into (ADR-0001). The note is the one the graph names, and it is written
     because the project put it in `knowledge:` — not because the tool went
     looking. */
  const declared = project("name: example\nknowledge: [notes]\n", {
    "notes/a.md": "# A\n",
    "src/main.js": "// theirs\n",
    [`${KBDD}/data/graphs/g.yaml`]:
      "id: g\ntitle: Схема\ntarget_note: notes/a.md\ndirection: TD\n"
      + "nodes:\n  - {id: x, label: X}\n  - {id: y, label: Y}\n"
      + "edges:\n  - {from: x, to: y}\n",
  });
  const touched = built(declared);
  ok("a build writes into the tool's place and into what the project declared",
     touched.every((path) => path.startsWith(`${KBDD}/`) || path.startsWith("notes/")),
     touched.join(", "));
  ok("and the declared note is written, so the rule is not vacuous",
     touched.includes("notes/a.md"), touched.join(", "));
  ok("while what the project never named is left alone",
     !touched.includes("src/main.js"), touched.join(", "));
}

function naming(){
  ok("the layout files are the ones a page may write, both of them",
     MAP_LAYOUT_FILES.length === 2 && MAP_LAYOUT_FILES.every((path) => path.endsWith(".json")),
     JSON.stringify(MAP_LAYOUT_FILES));
  ok("an artefact is named per kind, not per caller",
     JSON.stringify(Object.keys(BUILT).sort())
     === JSON.stringify(["spa"]));
}

/* Comments say these words all the time — this file's own do. What is scanned is
   the code, so they come out first. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");

const WRITTEN: [RegExp, string][] = [
  [/["'`]data\//, "a path under data/"],
  [/base\.yaml/, "the base file"],
  [/kb\.html/, "a built artefact"],
];

function alone(){
  const found = [];
  for (const layer of ["core", "shell"]){
    for (const name of readdirSync(join(TOOL, layer), { recursive: true, encoding: "utf8" })){
      if (!/\.(m?js|tsx?)$/.test(name)) continue;
      if (name === "paths.ts") continue;
      const text = code(readFileSync(join(TOOL, layer, name), "utf8"));
      for (const [pattern, what] of WRITTEN)
        if (pattern.test(text)) found.push(`${layer}/${name}: ${what}`);
    }
  }
  ok("no module but paths.ts writes down where the tool's things live",
     found.length === 0, found.join(" | "));
}

recognising();
naming();
notSoiling();
alone();
report();
