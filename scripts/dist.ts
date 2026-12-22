/* The package as it is installed, put together in dist/.
 *
 *     npm run dist                  then   npm pack ./dist
 *     node scripts/dist.ts <folder> elsewhere — the test builds into its own
 *
 * Node strips types beside the sources and refuses to inside node_modules
 * (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING), so an installed copy needs
 * JavaScript where the working copy runs TypeScript (ADR-0015).
 *
 * dist/ is a package of its own, with its own package.json, rather than a
 * folder the root package.json points its `bin` into. The root's `bin` is what
 * `npm link` follows: a linked `kbdd` is `shell/kbdd.js` of the working copy.
 * Pointing it at a build makes every edit wait for one, and running without a
 * build is what the working copy is for.
 *
 * What goes in:
 *
 *   shell/   the node side, bundled by esbuild from shell/kbdd.js, the launcher
 *            that checks the node version, and shell/cli.ts. Split, so the
 *            modules cli.ts imports on demand — serve, mcp — stay their own
 *            files: mcp.ts asks whether it is the entry by comparing its own
 *            address with the one node started, and folded into cli.js it
 *            would answer yes and listen twice. The pieces sit in shell/ next
 *            to cli.js, because assemble.ts finds templates/ one folder above
 *            its own.
 *   bundles/ the pages' scripts, built here once with the page's code and the
 *            domain it imports, and React, minified once for both (ADR-0016). The command reads them
 *            and builds nothing, so the package needs no bundler, and the
 *            sources of the page and the domain stay behind.
 *   templates/
 *            the HTML templates and the style layers, which the command fills
 *            and joins as they are: they need no bundler. */
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PAGE_SCRIPTS, prebuilt } from "../shell/assemble.ts";
import { asksVendor, notices, pagePart, vendor } from "../shell/bundler.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = resolve(process.argv[2] ?? join(ROOT, "dist"));

interface Manifest {
  name: string; version: string; description: string; type: string; license: string;
  keywords: string[]; author: string; homepage: string;
  repository: { type: string; url: string }; bugs: { url: string }; publishConfig: { access: string };
  private?: boolean; bin: Record<string, string>; dependencies: Record<string, string>;
  engines: Record<string, string>;
}

const node = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Manifest;

/* Made afresh, so a module dropped from the source does not ship from the last
   build. Only an empty folder or an earlier build of this package is removed:
   the folder is an argument, and a mistyped one is not something to empty. */
if (existsSync(OUT) && readdirSync(OUT).length){
  const before = join(OUT, "package.json");
  const ours = existsSync(before) && (JSON.parse(readFileSync(before, "utf8")) as { name?: string }).name === node.name
    && existsSync(join(OUT, "shell", "cli.js"));
  if (!ours){
    console.error(`${OUT} is not empty and holds no earlier build of ${node.name}; not removing it`);
    process.exit(2);
  }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
await build({
  /* The launcher is the command and loads cli.js after its version check; cli
     stays an entry of its own so that load finds it by name. */
  entryPoints: { "shell/kbdd": join(ROOT, "shell/kbdd.js"), "shell/cli": join(ROOT, "shell/cli.ts") },
  outdir: OUT,
  chunkNames: "shell/[name]-[hash]",
  bundle: true, splitting: true, format: "esm", platform: "node",
  target: `node${node.engines.node.replace(/^>=/, "")}`,
  /* What is installed beside the package is loaded from beside it, not copied
     into it. esbuild is not installed beside it: shell/bundler.ts loads it on
     its first build, which the package never reaches, so the import stays
     a dynamic one nobody calls. */
  packages: "external",
  logLevel: "warning",
});

/* Without the test hooks, whatever the environment says: a person's page has
   no debugging API, and the browser suite builds its own pages from source. */
mkdirSync(dirname(prebuilt(OUT, PAGE_SCRIPTS[0])), { recursive: true });
for (const entry of PAGE_SCRIPTS){
  const page = await pagePart(join(ROOT, "templates", "js", `${entry}.ts`), ROOT, false);
  writeFileSync(prebuilt(OUT, entry), page);
  // React once, beside the pages that ask for it, not inside each of them.
  if (asksVendor(page)) writeFileSync(prebuilt(OUT, "vendor"), await vendor());
}
const TEMPLATES = join(ROOT, "templates");
for (const name of readdirSync(TEMPLATES).filter((n) => n.endsWith(".html")))
  cpSync(join(TEMPLATES, name), join(OUT, "templates", name));
cpSync(join(TEMPLATES, "styles"), join(OUT, "templates", "styles"), { recursive: true });
// npm shows the README as the package's page, and front matter there reads as
// text. The root README writes none (the conventions of the base), so the copy
// is the file as it is, and the package's test holds that it starts at its heading.
cpSync(join(ROOT, "README.md"), join(OUT, "README.md"));
// MIT asks that its notice travel with every copy, and the package is one (ADR-0023).
cpSync(join(ROOT, "LICENSE"), join(OUT, "LICENSE"));
// The package is a copy of what its page embeds too, and those notices go with it.
writeFileSync(join(OUT, "THIRD-PARTY-NOTICES"), await notices());
// An installer reads it between two versions to learn what an update does to the bases (ADR-0021).
cpSync(join(ROOT, "CHANGELOG.md"), join(OUT, "CHANGELOG.md"));

/* The dependencies at the versions the lock holds, not the ranges the root
   names. `yaml` is the only one: React is bundled into the page at build and
   is not installed with the package (ADR-0016). The lock does not travel with
   a package, and a range lets an install take a newer `yaml` than the tests
   ran: the parser that reads every base is then a copy nobody has tested. A
   tool installed by command is an application, and gets what was tested. */
const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8")) as
  { packages: Record<string, { version: string }> };
const pinned = Object.fromEntries(Object.keys(node.dependencies).map((dep) => {
  const held = lock.packages[`node_modules/${dep}`];
  if (!held) throw new Error(`${dep} is a dependency the lock does not hold: run npm install`);
  return [dep, held.version];
}));

/* The root's manifest less what only the working copy uses: scripts, the
   development dependencies, and a `bin` that names a TypeScript file. What the
   registry shows beside the package — where the code lives, where a fault is
   reported, who wrote it, the words it is found by — is the root's, written once. */
const { name, version, description, keywords, author, homepage, repository, bugs, publishConfig, type, license, engines } = node;
const manifest: Manifest = {
  name, version, description, keywords, author, homepage, repository, bugs, publishConfig, type, license,
  ...(node.private ? { private: true } : {}),
  bin: { kbdd: "shell/kbdd.js" },
  dependencies: pinned, engines,
};
writeFileSync(join(OUT, "package.json"),
              JSON.stringify({ ...manifest, files: ["shell/", "bundles/", "templates/", "CHANGELOG.md", "THIRD-PARTY-NOTICES"] }, null, 2) + "\n");
console.log(`${OUT} — ${name} ${version}`);
