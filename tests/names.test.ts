/* The folder is not a name.
 *
 *     node tests/names.test.ts
 *
 * A base has three words: what it calls itself (`name:`), the word this machine
 * connected it under, and the folder it sits in (ADR-0007). The third easily
 * stands in for the other two — in the agent's `check`, in the id of a built
 * page, in the atlas's name for its own base — and each time through a
 * `basename(` somebody reaches for because it is at hand. A review does not
 * catch them.
 *
 * So every `basename(` in the tool's code is on the list below with its reason,
 * or this fails. A new one is not forbidden; it has to say why the folder is the
 * right word there. And an entry whose line is gone fails too, because a list
 * that only grows stops being read — the same argument the module map makes.
 *
 * What this does not catch, said here so nobody takes it for more: another
 * spelling. `split("/").pop()` or `path.parse(root).name` reach the same word
 * past it. The mistake is careless rather than clever, and this is a tripwire
 * for the careless kind.
 */
import "./machine-guard.ts";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { ok, report, ROOT } from "./harness.ts";

const FALLBACK = "a base that declares no name has no other word, and the folder is the one left";
const REGISTRY = "the registry's word is its folder by construction — `connected` keys it so — "
  + "and it is the file about this machine, where a word of the machine belongs (ADR-0006)";
const WHERE = "where a config sits, in a message: the folder is what a person looks for on disk";

/* [file, a fragment of the line, why the folder is the right word there]. A
   fragment rather than a line number, so that moving code does not break this
   and changing the call does. */
const KNOWN = [
  ["shell/cli.ts", "found.declares ?? basename(call.root)", FALLBACK],
  ["shell/read-base.ts", "base.name ?? basename(root)", FALLBACK],
  ["shell/connections.ts", "`/${basename(path)}`",
   "an artefact's file name for `.gitignore`, not a base's name at all"],
  ["shell/connections.ts", "`${basename(root)}/${BASE_FILE}`", WHERE],
  ["shell/serve/held.ts", "`${basename(root)}/${BASE_FILE}`", WHERE],
  ["shell/connections.ts", "nameFromFolder(basename(resolve(where)))",
   "a name proposed for a folder about to become a base, derived from it on purpose "
   + "and offered for the person to change"],
  ["shell/connections.ts", "word === basename(registry)", REGISTRY],
  ["shell/serve/held.ts", "add(basename(registry), registry)", REGISTRY],
  ["shell/serve/held.ts", "registryName = basename(registry)", REGISTRY],
  ["shell/registry.ts", "[basename(registry)]", REGISTRY],
  ["shell/connections.ts", "name === basename(registry)", REGISTRY],
  ["shell/connections.ts", "own !== basename(resolve(registry))", REGISTRY],
  ["shell/paths.ts", "rest.push(basename(at))",
   "a segment of a path not on disk yet, put back after the real path; not a base's name at all"],
];

/* Comments name `basename(` too — this file's do. Blanked rather than removed,
   so that a line number still points at the line. */
const code = (text: string) => text
  .replace(/\/\*[\s\S]*?\*\//g, (comment: string) => comment.replace(/[^\n]/g, " "))
  .replace(/\/\/[^\n]*/g, " ");

function everyUseSaysWhy(){
  const unexplained: string[] = [];
  const used = new Set();
  for (const layer of ["core", "shell"]){
    for (const name of readdirSync(join(ROOT, layer), { recursive: true, encoding: "utf8" })){
      if (!/\.(m?js|tsx?)$/.test(name)) continue;
      const file = `${layer}/${name}`;
      code(readFileSync(join(ROOT, file), "utf8")).split("\n").forEach((line: string, i: number) => {
        if (!line.includes("basename(")) return;
        const known = KNOWN.find(([at, fragment]) => at === file && line.includes(fragment));
        if (known) used.add(known);
        else unexplained.push(`${file}:${i + 1}: ${line.trim()}`);
      });
    }
  }
  ok("every use of a folder's name in the tool says why the folder is the word there",
     unexplained.length === 0, unexplained.join(" | "));
  const gone = KNOWN.filter((entry) => !used.has(entry)).map(([at, fragment]) => `${at}: ${fragment}`);
  ok("and the list keeps no reason for a line that is no longer there",
     gone.length === 0, gone.join(" | "));
}

everyUseSaysWhy();
report();
