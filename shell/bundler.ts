/* The page's script built from its TypeScript sources by esbuild: the working
 * copy's way to a page, and the release's way to the bundle the package carries.
 *
 * esbuild is a development dependency (ADR-0016). The installed package reads
 * the bundles `npm run dist` built and never comes here, so esbuild is loaded
 * on the first build and not on import: a static import would fail the
 * package's command on load, where esbuild is not installed.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type * as Esbuild from "esbuild";

/* Loaded once. A package that reaches here has no esbuild, and the error says
   why rather than naming a module the person never installed. */
let loaded: typeof Esbuild | null = null;
async function esbuild(){
  if (loaded) return loaded;
  try { loaded = await import("esbuild"); }
  catch (err){
    throw new Error("the page is built from its sources only in a working copy of kbdd, where esbuild is installed;"
      + " the installed package carries it built", { cause: err });
  }
  return loaded;
}

/* Bundles already built, each kept with a fingerprint of what went into it.
 *
 * The cache is for one run, where every page built in it shares a module graph
 * and building it four times is waste. The server is the other caller, and it
 * outlives its sources, so a cache without a check would lie there. Styles are
 * read on every request, so a page would come back with fresh CSS and the
 * script the server had at startup — half of it live, and nothing saying which
 * half.
 *
 * The fingerprint is taken over esbuild's own account of the graph rather than
 * over the entry's folder, because the page scripts import `core/`, which is not
 * in it. Over content and not mtime: the point is a cache that does not lie,
 * and mtime can lie. */
const cache = new Map<string, { page: string; inputs: string[]; stamp: string | null }>();

const stampOf = (root: string, inputs: string[]) => {
  const h = createHash("sha1");
  try {
    for (const rel of inputs){ h.update(rel); h.update(readFileSync(join(root, rel))); }
  } catch { return null; }   // something the bundle was built from is gone: rebuild and say so
  return h.digest("hex");
};

/* React is the tool's own dependency, so it is found beside the tool, whatever
   root a test bundles from. */
const TOOL = dirname(dirname(fileURLToPath(import.meta.url)));

const NODE_ENV = { "process.env.NODE_ENV": '"production"' };

/* React, minified on its own.
 *
 * The page bundle stays unminified: its module markers are how anybody finds
 * out what went into a page, and `bundle.test` holds them. React left the same
 * way weighs several times what the page's own modules weigh, and minifying
 * each of its files on load takes off only half of that, because a transform
 * does not rename a file's top-level names and wrapping the file to make them
 * local breaks esbuild's reading of CommonJS. So it is built once, minified,
 * into a global, and the page's imports of it are answered from there: a
 * third of its unminified weight. Built once per process.
 *
 * A reinstall does not restart whatever holds this cache: a `kbdd serve` left
 * running across `npm ci` serves the React it built until it is restarted.
 * The cache is not keyed by React's version, because that would not help: the
 * same server holds every other module it loaded before the install as well,
 * so a reinstall under a running server needs a restart either way. */
const VENDOR = ["react", "react-dom", "react-dom/client", "react/jsx-runtime"];
const VENDORED = /^(react|react-dom|react-dom\/client|react\/jsx-runtime)$/;
let vendorText: string | null = null;

export async function vendor(){
  if (vendorText) return vendorText;
  const contents = "globalThis.__kbddVendor = {\n"
    + VENDOR.map((m) => `  ${JSON.stringify(m)}: require(${JSON.stringify(m)}),`).join("\n") + "\n};\n";
  const built = await (await esbuild()).build({
    stdin: { contents, resolveDir: TOOL, loader: "js" },
    // The metafile names its inputs relative to this folder, and the licences
    // are read beside them: from the tool, not from wherever kbdd was started.
    absWorkingDir: TOOL,
    bundle: true, format: "iife", minify: true, legalComments: "eof", define: NODE_ENV, write: false,
    metafile: true,
  });
  vendorNotices = noticesOf(Object.keys(built.metafile.inputs));
  vendorText = `${built.outputFiles[0].text}/*!\n${vendorNotices.replaceAll("*/", "* /")}*/\n`;
  return vendorText;
}

/* The licences of the packages React brings into a page, in full.
 *
 * MIT asks that its copyright and permission notice travel with every copy,
 * and a page — a snapshot or `kb.html` — is handed over as one file, with no
 * LICENSE beside it. The headers esbuild keeps only point at
 * such a file, so the whole text goes into the chunk, and into the package as
 * THIRD-PARTY-NOTICES. The packages are read from what esbuild actually put in,
 * so a dependency React gains is not missed. */
let vendorNotices: string | null = null;

export async function notices(){
  if (vendorNotices === null) await vendor();
  return vendorNotices as string;
}

/* Each package esbuild put in, with the folder it lies in. The last
   `node_modules/<name>/` of a path names it, so a package nested in another,
   or placed by pnpm under `node_modules/.pnpm/…/node_modules/<name>/`, is
   read from its own folder. */
export function packagesOf(inputs: string[]): Map<string, string> {
  const packages = new Map<string, string>();
  for (const input of inputs){
    const found = [...input.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].at(-1);
    if (found) packages.set(found[1], input.slice(0, found.index + found[0].length - 1));
  }
  return packages;
}

function noticesOf(inputs: string[]){
  const packages = packagesOf(inputs);
  return [...packages.keys()].sort().map((name) => {
    const text = readFileSync(join(TOOL, packages.get(name)!, "LICENSE"), "utf8").trim();
    return `${name}\n\n${text}\n`;
  }).join("\n---\n\n");
}

/* kbdd's own licence, in full, at the end of a page's own part.
 *
 * The page's modules are kbdd's code, and MIT asks of them what it asks of
 * React's: the notice goes with every copy. In the page's part and not in the
 * React chunk, so a page with no React carries it too, and the package's pages,
 * which are built with the release, carry it without reading a file. */
let ownNotice: string | null = null;
function own(){
  ownNotice ??= `/*!\nkbdd\n\n${readFileSync(join(TOOL, "LICENSE"), "utf8").trim().replaceAll("*/", "* /")}\n*/\n`;
  return ownNotice;
}

const fromVendor: Esbuild.Plugin = {
  name: "kbdd-vendor",
  setup(build){
    build.onResolve({ filter: VENDORED }, (args) => ({ path: args.path, namespace: "kbdd-vendor" }));
    build.onLoad({ filter: /.*/, namespace: "kbdd-vendor" }, (args) => ({
      contents: `module.exports = globalThis.__kbddVendor[${JSON.stringify(args.path)}];`,
      loader: "js",
    }));
  },
};
const isVendor = (input: string) => input.startsWith("kbdd-vendor:");

/* A page that imports React reads it from the global the vendor sets, in the
   words `fromVendor` writes. Asked of the page's text rather than of esbuild's
   account of the graph, so the package, which carries the page without that
   account, puts the vendor before the same pages the working copy does. */
export const asksVendor = (page: string) => page.includes("globalThis.__kbddVendor[");

/* A page's whole script: strictness, React when the page asks for it, the page.
   The package carries the two parts apart, so both pages share one copy of
   React (ADR-0016), and joins them here as the working copy does. */
export const joined = (page: string, vendorText: string | null) =>
  '"use strict";\n' + (vendorText === null ? "" : vendorText + "\n") + page;

/* One flat script from `entry`, a TypeScript file under `root`; React, when the
   graph reaches it, comes from the tool's own node_modules. `hooks` builds in the
   browser tests' view of the page, `window.__kbdd`: the page's code reads the
   constant, and esbuild drops what it guards when it is false. */
export async function bundle(entry: string, root: string, hooks: boolean): Promise<string> {
  const page = await pagePart(entry, root, hooks);
  return joined(page, asksVendor(page) ? await vendor() : null);
}

/* The page's own modules and kbdd's licence after them, without React and
   without the strictness line. */
export async function pagePart(entry: string, root: string, hooks: boolean): Promise<string> {
  const key = `${entry}${hooks ? "::hooks" : ""}`;
  const had = cache.get(key);
  if (had && had.stamp && stampOf(root, had.inputs) === had.stamp) return had.page;

  const built = await (await esbuild()).build({
    entryPoints: [entry],
    bundle: true, format: "iife", charset: "utf8", write: false, metafile: true,
    absWorkingDir: root, jsx: "automatic", plugins: [fromVendor],
    define: { ...NODE_ENV, __KBDD_TEST_HOOKS__: hooks ? "true" : "false" },
    /* Syntax only: a branch on a constant that is false goes, with what only it
       uses. Whitespace and names stay, and so do the module markers. */
    minifySyntax: true,
    /* Strictness is written once, by hand, above the vendor and the page alike —
       a banner would land between them. Left to read tsconfig.json, esbuild sees
       `strict` and writes the directive again for the `.ts` modules. */
    tsconfigRaw: { compilerOptions: { alwaysStrict: false } },
  });
  const inputs = Object.keys(built.metafile.inputs).filter((input) => !isVendor(input));
  const page = built.outputFiles[0].text + own();
  cache.set(key, { page, inputs, stamp: stampOf(root, inputs) });
  return page;
}
