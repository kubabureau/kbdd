/* The demo bases in `examples/` stay green, and stay what they are there to show.
 *
 *     node tests/examples.test.ts
 *
 * They are bases like any other, read by the same command, so a change to the
 * tool can turn them red without anyone opening them. A demo that fails its own
 * `kbdd check` on a fresh clone is worse than no demo: it is the first thing a
 * stranger runs.
 *
 * Each run gets a machine of its own. The two bases name each other, and the
 * registry is what answers for a name (ADR-0007); the machine the tests share
 * connects the fixtures, not these.
 */
import "./machine-guard.ts";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parseBase } from "../core/base.ts";
import { childFailure, ok, report, ROOT, temporary } from "./harness.ts";

const CLI = join(ROOT, "shell/cli.ts");
const LIBRARY = join(ROOT, "examples/tool-library");
const HANDBOOK = join(ROOT, "examples/volunteer-handbook");

interface Seen { out: string; code: number | null }

const check = (base: string, home: string): Seen => {
  try {
    return { out: execFileSync("node", [CLI, "check", base],
                               { cwd: ROOT, encoding: "utf8", env: { ...process.env, KBDD_HOME: home } }),
             code: 0 };
  } catch (err){
    const failed = childFailure(err);
    return { out: (failed.stdout ?? "") + (failed.stderr ?? ""), code: failed.status };
  }
};

/* A machine that connects both examples, as the two `kbdd connect` lines of
   examples/README.md leave it. */
const connected = temporary("kbdd-examples-");
mkdirSync(join(connected, "connections/.kbdd/data"), { recursive: true });
writeFileSync(join(connected, "connections/.kbdd/data/base.yaml"),
  "name: connections\ntypes:\n  - {id: index, label: Indexes}\ndefault: index\n"
  + `knowledge: []\nbases:\n  tool-library: ${LIBRARY}\n  volunteer-handbook: ${HANDBOOK}\n`, "utf8");

/* And a machine that connects nothing: a fresh clone, before the stranger has
   connected anything. */
const bare = temporary("kbdd-examples-bare-");

for (const [name, root] of [["tool-library", LIBRARY], ["volunteer-handbook", HANDBOOK]] as const){
  const both = check(root, connected);
  ok(`${name} is green with its neighbour connected`, both.code === 0, both.out);
  /* Green with an «unchecked» line would mean the links into the neighbour were not
     checked at all, and the demo of a neighbour shows nothing. */
  ok(`${name} checks every link into its neighbour`, !both.out.includes("unchecked"), both.out);

  const alone = check(root, bare);
  ok(`${name} is green on a fresh clone, with nothing connected`, alone.code === 0, alone.out);
}

/* The examples are public, and a link into a base nobody can see leads nowhere
   for every reader. A link whose name is not declared is already broken; what
   is left is a declaration, so each base declares exactly the other one. */
const neighbours = (root: string) =>
  parseBase(readFileSync(join(root, ".kbdd/data/base.yaml"), "utf8"), root).bases;
ok("the library declares the handbook and nothing else",
   JSON.stringify(neighbours(LIBRARY)) === JSON.stringify({ handbook: "volunteer-handbook" }),
   JSON.stringify(neighbours(LIBRARY)));
ok("the handbook declares the library and nothing else",
   JSON.stringify(neighbours(HANDBOOK)) === JSON.stringify({ library: "tool-library" }),
   JSON.stringify(neighbours(HANDBOOK)));

/* What the demo is for, beyond being green: a closed decision and a diagram in
   each base. `check` holds their form; this holds that they are still there. */
const decisions = join(LIBRARY, "decisions");
ok("the library keeps a superseded decision",
   readdirSync(decisions).some((file) => /^status: superseded$/m.test(readFileSync(join(decisions, file), "utf8"))));
for (const [name, root] of [["tool-library", LIBRARY], ["volunteer-handbook", HANDBOOK]] as const)
  ok(`${name} keeps a diagram`, readdirSync(join(root, ".kbdd/data/graphs")).some((f) => f.endsWith(".yaml")));

report();
