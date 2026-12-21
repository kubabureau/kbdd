/* Tests for the walk past the declaration: what a project holds on disk.
 *
 *     node tests/walk.test.ts
 *
 * The screen and the agent ask it on every step into a folder, so a folder of
 * installed dependencies or build output must not be walked: it is the tool's
 * that made it, never the project's knowledge, and in a real project it is
 * most of the disk. And a path a client names is asked of the disk too, since
 * only the disk knows where a symbolic link leads.
 */
import "./machine-guard.ts";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { folders, leadsOutside, underCeiling, within } from "../shell/walk.ts";
import { ok, report, temporary } from "./harness.ts";

const root = temporary("kbdd-walk-");
const put = (rel: string, text = "# x\n") => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, "utf8");
};
put("docs/a.md");
put("docs/deep/b.md");
put("docs/node_modules/pkg/README.md");
put("node_modules/pkg/README.md");
put("node_modules/pkg/CHANGELOG.md");
/* The Cache Directory Tagging Standard: the tool that made a folder of build
   output says so with this file, which is how cargo marks `target/`. */
put("target/CACHEDIR.TAG", "Signature: 8a477f597d28d172789f06886806bc55\n");
put("target/doc/c.md");
/* A folder that only shares a name with build output is the project's own. */
put("vendor/d.md");

const here = within(root, "");
const entry = (name: string) => here.entries.find((e) => e.name === name);
ok("a folder of the project is counted whole", entry("docs")?.notes === 2, JSON.stringify(here.entries));
ok("installed dependencies are not offered", entry("node_modules") === undefined, JSON.stringify(here.entries));
ok("nor is a folder tagged as a cache", entry("target") === undefined, JSON.stringify(here.entries));
ok("a folder named like one, untagged, is offered and counted", entry("vendor")?.notes === 1,
   JSON.stringify(here.entries));
const docs = within(root, "docs");
ok("dependencies deeper down are not offered either",
   !docs.entries.some((e) => e.name === "node_modules"), JSON.stringify(docs.entries));

/* The screen's walk over the disk passes the same folders by, by the same
   rule: no project lives in installed packages or in a tagged cache. */
const offered = folders(root, root, () => null).entries.map((e) => e.name);
ok("the screen's walk does not offer installed dependencies", !offered.includes("node_modules"), JSON.stringify(offered));
ok("nor a folder tagged as a cache", !offered.includes("target"), JSON.stringify(offered));
ok("and still offers a folder named like one", offered.includes("vendor") && offered.includes("docs"), JSON.stringify(offered));

/* Compared by the spelling of the path, the ceiling would let a symbolic link
   under it to a folder above it show the walk, and give connect, what
   lies above. It is asked of the real path. */
{
  const ceiling = temporary("kbdd-ceiling-");
  const above = temporary("kbdd-above-");
  mkdirSync(join(above, "private"));
  symlinkSync(above, join(ceiling, "up"));
  const walked = folders(join(ceiling, "up"), ceiling, () => null);
  ok("a link under the ceiling to a folder above it is not walked",
     walked.at === ceiling && !walked.entries.some((e) => e.name === "private"), JSON.stringify(walked));
  ok("and the ceiling is asked of the real path", !underCeiling(join(ceiling, "up"), ceiling)
     && underCeiling(join(ceiling, "up", "..", "x"), ceiling) === underCeiling(join(ceiling, "x"), ceiling));
}

/* A path the string rule lets through can still lead out of the base on disk:
   a symbolic link inside the project to a folder outside it. Asked of the real
   paths, before a client's read or write. */
const project = temporary("kbdd-real-");
const away = temporary("kbdd-away-");
mkdirSync(join(project, "kb"));
writeFileSync(join(project, "kb/a.md"), "# A\n");
writeFileSync(join(away, "secret.md"), "# S\n");
symlinkSync(away, join(project, "kb/out"));
symlinkSync(join(away, "gone.md"), join(project, "kb/dangling.md"));
symlinkSync(join(project, "kb/a.md"), join(project, "kb/alias.md"));
const leadsOut = (root: string, path: string) => leadsOutside(root, path) !== null;
ok("a note of the base stays inside", !leadsOut(project, "kb/a.md"));
ok("so does a note not written yet, in a folder not made yet", !leadsOut(project, "kb/new/b.md"));
ok("and a link that leads to another note of the base", !leadsOut(project, "kb/alias.md"));
ok("a path through a link to a folder outside leads out", leadsOut(project, "kb/out/secret.md"));
ok("and so does a new file under it", leadsOut(project, "kb/out/new.md"));
ok("a link to nothing leads out: a write through it would land outside", leadsOut(project, "kb/dangling.md"));
const linkedRoot = join(temporary("kbdd-linked-"), "base");
symlinkSync(project, linkedRoot);
ok("a base reached through a link of its own is still itself", !leadsOut(linkedRoot, "kb/a.md"));

/* The view walks the disk too, and a link out of the base must not let it list
   somewhere else: asked through one, it answers with the root, as it does for
   `..`. Nor does it offer or count what lies behind such a link. */
const through = within(project, "kb/out");
ok("the walk is not taken through a link out of the base", through.at === "" && through.parent === null,
   JSON.stringify(through));
const kb = within(project, "kb");
ok("a link out is not offered beside the notes",
   JSON.stringify(kb.entries.map((e) => e.name)) === '["a.md","alias.md"]', JSON.stringify(kb.entries));
ok("nor counted in its folder", within(project, "").entries.find((e) => e.name === "kb")?.notes === 2,
   JSON.stringify(within(project, "").entries));
writeFileSync(join(project, "kb/real.md"), "# R\n");
ok("the folder still says what lies in it", within(project, "").entries.find((e) => e.name === "kb")?.notes === 3);

ok("the refusal is typed, so a page says it in its words",
   leadsOutside(project, "kb/out/secret.md")?.code === "path-resolves-outside");

report();
