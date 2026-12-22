/* Tests for how a page's script is assembled.
 *
 *     node tests/bundle.test.ts
 *
 * esbuild does the assembling, and three properties are guaranteed by the
 * format itself: a name declared in two modules cannot collide, because each module has
 * its own scope; an import nobody exports is an error; and assigning to an
 * import is not legal ESM. The last two are checked against esbuild rather than
 * trusted - a bundler swapped for another bundler should have to show that it
 * still refuses what this one refuses.
 *
 * The rest is about the artefact rather than the modules: it opens from a file,
 * so nothing may survive the bundle that needs a loader.
 */
import "./machine-guard.ts";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { scripts, styles, TOOL } from "../shell/assemble.ts";
import { packagesOf, vendor } from "../shell/bundler.ts";
import { childFailure, ok, report, ROOT, temporary } from "./harness.ts";

async function refuses(name: string, files: Record<string, string>, expect: string){
  const dir = temporary("bundle-");
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  try {
    await scripts("entry", dir);
  } catch (err){
    const message = (err as Error).message;
    ok(name, String(message).includes(expect), `message was: ${message}`);
    return;
  }
  ok(name, false, "accepted");
}

async function guarantees(){
  await refuses("refuses: an import nobody exports",
    { "entry.ts": 'import { missing } from "./other.ts";\nconsole.log(missing);\n',
      "other.ts": "export const present = 1;\n" }, "No matching export");
  await refuses("refuses: a module writing to a binding it does not own",
    { "entry.ts": 'import { count } from "./other.ts";\ncount = 2;\n',
      "other.ts": "export let count = 1;\n" }, "Cannot assign to import");
  await refuses("refuses: an import of a file that is not there",
    { "entry.ts": 'import { a } from "./gone.ts";\nconsole.log(a);\n' }, "Could not resolve");

  // The same name at the top of two modules is not a collision: under plain
  // concatenation both would become properties of window, and `open` in the
  // reader would shadow the browser's own.
  const dir = temporary("bundle-");
  writeFileSync(join(dir, "entry.ts"),
    'import { value } from "./other.ts";\nconst same = "entry";\nwindow.__probe = same + value;\n');
  writeFileSync(join(dir, "other.ts"), 'const same = "other";\nexport const value = same;\n');
  ok("the same top-level name in two modules is not a collision",
     (await scripts("entry", dir)).includes("__probe"));
}

/* The cache may not answer for a source that has changed since.
 *
 * It exists so that one `build` run does not assemble the same module graph
 * four times. The server is the other caller, and the harder one: it lives for
 * days and rebuilds a page on every request, and a bundle kept past its sources
 * makes a page that is half live — with the stale half being the half nothing
 * says anything about. */
async function rebuilds(){
  const dir = temporary("bundle-");
  const write = (file: string, text: string) => writeFileSync(join(dir, file), text);
  const entry = (word: string) =>
    `import { value } from "./other.ts";\nwindow.__probe = "${word}" + value;\n`;

  /* What the bundle does, not how esbuild spelt it: folded, `"one" + value`
     is written as one literal. */
  const probe = (text: string) => {
    const window: { __probe?: string } = {};
    new Function("window", text)(window);
    return window.__probe;
  };
  write("entry.ts", entry("one"));
  write("other.ts", 'export const value = "A";\n');
  const first = await scripts("entry", dir);

  write("entry.ts", entry("two"));
  const second = await scripts("entry", dir);
  ok("a changed entry is built again, not answered out of the cache",
     probe(first) === "oneA" && probe(second) === "twoA", second.slice(-200));

  /* The one the entry\'s own folder would miss if the fingerprint were taken
     over a directory: the shipped scripts import `core/`, which is somewhere
     else entirely, and a stale link parser looks exactly like a working one. */
  write("other.ts", 'export const value = "B";\n');
  const third = await scripts("entry", dir);
  ok("a change anywhere in the graph counts, not only in the entry",
     probe(second) === "twoA" && probe(third) === "twoB", third.slice(-200));
}

/* Every file under a directory, so a walk can be asked for twice. */
function walkInto(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)){
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walkInto(full, out);
    else out.push(full);
  }
  return out;
}

/* React is real and minified on its own: as a separate script it weighs a
   third of what it weighs left as it is. The page's own modules stay readable. */
async function vendored(){
  const dir = temporary("react-");
  writeFileSync(join(dir, "entry.ts"), 'import { mount } from "./view.tsx";\nmount();\n');
  writeFileSync(join(dir, "view.tsx"),
    'import { createRoot } from "react-dom/client";\n'
    + "function Hello(){ return <b>hi</b>; }\n"
    + 'export function mount(){ createRoot(document.body).render(<Hello />); }\n');
  const out = await scripts("entry", dir);
  ok("a page with React carries the vendor", out.includes("__kbddVendor"));
  /* Once as a statement of its own. React's CommonJS modules carry the
     directive inside their function bodies, and there it stays. */
  const directives = out.split("\n").filter((line) => line.trim() === '"use strict";');
  ok("and is strict once, at the top", out.startsWith('"use strict";\n') && directives.length === 1,
     `${directives.length}: ${out.slice(0, 80)}`);
  ok("its own modules stay named and readable", out.includes("// view.tsx") && out.includes("function Hello()"));
  const path = join(temporary("parse-"), "bundle.js");
  writeFileSync(path, out);
  let parses = true;
  try { execFileSync(process.execPath, ["--check", path]); } catch { parses = false; }
  ok("and parses as a classic script", parses);

  /* MIT asks that the copyright and permission notice travel with every copy,
     and a page — a snapshot or `kb.html` — is handed over as one file, with no
     LICENSE beside it. So the full text of each embedded package's licence is
     in the chunk, not a pointer to a file that is not there. */
  const flat = (text: string) => text.replace(/\s+/g, " ").trim();
  const chunk = flat(await vendor());
  for (const pkg of ["react", "react-dom", "scheduler"]){
    const licence = flat(readFileSync(join(TOOL, "node_modules", pkg, "LICENSE"), "utf8"));
    ok(`the vendor carries the licence of ${pkg} whole`, chunk.includes(licence), pkg);
  }
  ok("and keeps React's own licence headers", chunk.includes("@license React"));

  /* The licence of a package lies beside that package, wherever the installer
     put it: under pnpm a package sits in `node_modules/.pnpm/<name>@<version>/node_modules/<name>/`. */
  const found = packagesOf([
    "node_modules/.pnpm/react@19.2.0/node_modules/react/index.js",
    "node_modules/@scope/pkg/lib/x.js",
    "node_modules/react-dom/node_modules/scheduler/index.js",
  ]);
  ok("a package is found under the last node_modules of its path, with its own folder",
     found.get("react") === "node_modules/.pnpm/react@19.2.0/node_modules/react"
     && found.get("@scope/pkg") === "node_modules/@scope/pkg"
     && found.get("scheduler") === "node_modules/react-dom/node_modules/scheduler"
     && found.size === 3, JSON.stringify([...found]));

  /* The tool runs from any folder: `kbdd serve` from a person's home, a test
     from its temporary project. The licences are found beside the packages
     whatever the working folder is. */
  // The root: a relative path from there does not fold back into the tool by chance.
  const elsewhere = "/";
  let fromAnywhere = "";
  try {
    fromAnywhere = execFileSync(process.execPath, ["-e",
      `import(${JSON.stringify(join(TOOL, "shell", "bundler.ts"))}).then(async (m) => `
      + `process.stdout.write(String((await m.vendor()).includes("Meta Platforms"))))`],
      { cwd: elsewhere, encoding: "utf8" });
  } catch (err){ fromAnywhere = String((err as Error).message).slice(0, 300); }
  ok("the vendor is built with its licences from any working folder", fromAnywhere === "true", fromAnywhere);

  /* The page's own modules are kbdd's code under kbdd's licence, and they
     travel the same way. So every page's script carries kbdd's LICENSE whole
     and once: in the page's own part, so a page with no React carries it too. */
  const own = flat(readFileSync(join(TOOL, "LICENSE"), "utf8"));
  const times = (text: string) => flat(text).split(own).length - 1;
  for (const entry of ["boot", "connection-screen"])
    ok(`the page ${entry} carries kbdd's own licence whole, once`, times(await scripts(entry)) === 1,
       String(times(await scripts(entry))));
  const plain = temporary("plain-");
  writeFileSync(join(plain, "entry.ts"), 'document.title = "no React here";\n');
  const bare = await scripts("entry", plain);
  ok("and so does a page with no React", !bare.includes("__kbddVendor") && times(bare) === 1, bare.slice(-300));

  /* The connection screen is React, and carries it: the price of being
     React. It is served by the local server only and never written to
     a file. */
  ok("the connection screen carries the vendor: it is React", (await scripts("connection-screen")).includes("__kbddVendor"));

  /* The pages themselves, and not only the scratch one: a scratch folder sits
     outside the repository's tsconfig.json, so it cannot show esbuild reading
     `strict` from there and writing the directive a second time. */
  for (const entry of ["boot", "connection-screen"]){
    const lines = (await scripts(entry)).split("\n").filter((line) => line.trim() === '"use strict";');
    ok(`${entry} is strict once`, lines.length === 1, String(lines.length));
  }
}

async function shipped(){
  const entries = { "the base page": "boot" };
  for (const [what, entry] of Object.entries(entries)){
    const out = await scripts(entry);
    ok(`${what} bundles`, out.length > 200);
    ok(`${what} keeps its modules named in the output`, out.includes(`// templates/js/${entry}.ts`));
    ok(`${what} carries no module syntax into the browser`,
       !out.includes("\nimport ") && !out.includes("\nexport "));
    ok(`${what} is strict`, out.startsWith('"use strict";'));

    const path = join(temporary("parse-"), "bundle.js");
    writeFileSync(path, out);
    let parses = true;
    let why = "";
    try { execFileSync(process.execPath, ["--check", path]); }
    catch (err){ parses = false; why = String(childFailure(err).stderr || err).slice(0, 200); }
    unlinkSync(path);
    ok(`${what} parses as a classic script`, parses, why);
  }

  /* The base page carries the domain's parser, not a copy of it. */
  const reader = await scripts("boot");
  ok("the base page renders markdown with the domain's parser",
     reader.includes("// core/markdown.ts") && reader.includes("// templates/js/markdown.ts"));

  // The source of an artefact must not be ignored by git, or a clean clone
  // cannot build it. A bare file name in .gitignore, meant for a generated
  // page, matches a template of the same name too and keeps the template
  // out of the repository.
  const sources = [...walkInto(join(TOOL, "templates"), []),
                   ...walkInto(join(TOOL, "core"), [])].map((f) => relative(ROOT, f));
  let ignored = "";
  try { ignored = execFileSync("git", ["check-ignore", ...sources.sort()], { cwd: ROOT }).toString(); }
  catch { ignored = ""; }  // git exits 1 when nothing matches, which is the good case
  ok("no source of an artefact is hidden from git", !ignored.trim(), ignored.trim());

  /* A source file is text, and one stray NUL byte is enough to stop it being
     treated as such: grep skips the file without a word, an editor's search
     finds nothing, and the module goes on running exactly as before. The failure
     is not that the code breaks — it is that every tool for looking at the code
     starts lying, and nothing says so. Cheap to check, impossible to notice. */
  const binary: string[] = [];
  for (const dir of ["core", "shell", "templates", "tests", "tests-e2e"]){
    const files: string[] = [];
    walkInto(join(TOOL, dir), files);
    for (const full of files)
      if (readFileSync(full).includes(0)) binary.push(relative(ROOT, full));
  }
  ok("every source of the tool is text, with no byte that hides it from grep",
     !binary.length, JSON.stringify(binary));

  ok("styles are still a declared list, because the cascade is order",
     styles("spa").indexOf("==== styles/tokens.css ====")
     < styles("spa").indexOf("==== styles/reset.css ===="));
}

/* The browser tests' view of a page is built in for them alone: a
   person and a snapshot's recipient get no debugging API. `KBDD_TEST_HOOKS=1`
   asks for it, as the browser suite's script does. */
async function hooksForTestsOnly(){
  const had = process.env.KBDD_TEST_HOOKS;
  const hook = /__kbdd\b(?!Vendor)/;
  const counts = /\brenders\+\+/;
  try {
    delete process.env.KBDD_TEST_HOOKS;
    const people = await scripts("boot");
    ok("a page bundle for people carries no test hook", !hook.test(people));
    /* What only the hook reads is not done either: the root counts its
       renders for the browser tests, and for nobody else. */
    ok("nor counts the root's renders", !counts.test(people));
    process.env.KBDD_TEST_HOOKS = "1";
    const tests = await scripts("boot");
    ok("and one built for the tests does", hook.test(tests));
    ok("and counts them", counts.test(tests));
  } finally {
    if (had === undefined) delete process.env.KBDD_TEST_HOOKS; else process.env.KBDD_TEST_HOOKS = had;
  }
}

await hooksForTestsOnly();
await guarantees();
await rebuilds();
await shipped();
await vendored();
report();
