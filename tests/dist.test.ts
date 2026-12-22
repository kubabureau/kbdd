/* The package as it is installed.
 *
 * scripts/dist.ts builds into a folder of this suite's, at the place an
 * installed package lives — `node_modules/kbdd` under a project — and the
 * command is run from there. That place is the whole point: node strips types
 * beside the sources and refuses to inside node_modules, so the working copy
 * passing says nothing about the package. Its dependencies are the working
 * copy's, linked in, so the suite needs no network; anything the build reached
 * for beyond them — a development dependency, a file left in the repository —
 * is not there to be found, as it would not be after an install.
 *
 *     node tests/dist.test.ts */
import "./machine-guard.ts";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PAGE_SCRIPTS, prebuilt } from "../shell/assemble.ts";
import { ok, report, ROOT, temporary } from "./harness.ts";

/* Through the symlinks macOS puts in front of the temporary directory: node
   names the module it started by its real path, and the question mcp.ts asks
   below is answered only when the path it was started by is that one. */
const scratch = realpathSync(temporary("kbdd-dist-"));
const project = join(scratch, "project");
const installed = join(project, "node_modules", "kbdd");
execFileSync("node", [join(ROOT, "scripts/dist.ts"), installed], { cwd: ROOT, stdio: "pipe" });

interface Manifest { name: string; bin: Record<string, string>; dependencies: Record<string, string>; license: string;
                   publishConfig?: { access?: string };
                   scripts?: Record<string, string>; files?: string[]; private?: boolean;
                   [field: string]: unknown }
const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")) as Manifest;
for (const dep of Object.keys(manifest.dependencies))
  symlinkSync(join(ROOT, "node_modules", dep), join(project, "node_modules", dep), "dir");

/* What the package carries. */
const bin = join(installed, manifest.bin.kbdd);
ok("the package's command is a file it carries", existsSync(bin), manifest.bin.kbdd);
ok("and one node can start without stripping anything", bin.endsWith(".js")
   && readFileSync(bin, "utf8").startsWith("#!/usr/bin/env node"), manifest.bin.kbdd);
/* MIT asks that its notice travel with every copy (ADR-0023), and the package is a
   copy that leaves the repository; the manifest's word alone grants nothing. */
const licence = join(installed, "LICENSE");
ok("the package carries the text of its licence", existsSync(licence), installed);
ok("and the manifest names the licence that text grants", manifest.license === "MIT"
   && existsSync(licence) && readFileSync(licence, "utf8").startsWith("MIT License"), manifest.license);

/* An installer reads the changelog of the version it installed and of the new
   one, to learn what the update does to the bases (ADR-0021). npm packs only
   what `files` names, beyond a few files of its own, so the name is checked too. */
ok("the package carries its changelog", existsSync(join(installed, "CHANGELOG.md")), installed);
ok("and the manifest names it, so npm packs it", (manifest.files ?? []).includes("CHANGELOG.md"),
   JSON.stringify(manifest.files));

/* The package is published, so it is not private, and it carries what the
   registry shows beside it: where the code lives, where to report a fault, who
   wrote it, and the words it is found by. They are the root's, written once. */
const root = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Manifest;
ok("the package can be published", manifest.private === undefined, String(manifest.private));

/* npm refuses the bare name `kbdd` as too like the package `add`, so the package
   lives under the organization's scope; the command it installs keeps its name. */
ok("the package is named under the organization's scope", manifest.name === "@kubabureau/kbdd", manifest.name);
ok("and is published public, which a scoped package is not by default",
   manifest.publishConfig?.access === "public", JSON.stringify(manifest.publishConfig));
ok("and still installs the command kbdd", Object.keys(manifest.bin).join() === "kbdd", JSON.stringify(manifest.bin));
const DESCRIBING = ["description", "author", "repository", "homepage", "bugs", "keywords"];
for (const field of DESCRIBING)
  ok(`and carries the root's ${field}`, root[field] !== undefined
     && JSON.stringify(manifest[field]) === JSON.stringify(root[field]), JSON.stringify(manifest[field]));

const files = readdirSync(installed, { recursive: true, encoding: "utf8" });
const shellTs = files.filter((f) => f.startsWith("shell/") && f.endsWith(".ts"));
ok("the node side ships as JavaScript only", !shellTs.length, JSON.stringify(shellTs));
const configs = files.filter((f) => f.endsWith("tsconfig.json"));
/* They extend the root's, which does not travel. */
ok("and no tsconfig goes with the sources", !configs.length, JSON.stringify(configs));

const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8")) as
  { packages: Record<string, { version: string; hasInstallScript?: boolean; dependencies?: Record<string, string> }> };
const loose = Object.entries(manifest.dependencies)
  .filter(([dep, version]) => version !== lock.packages[`node_modules/${dep}`]?.version);
ok("the dependencies are the versions the lock holds", !loose.length, JSON.stringify(loose));

/* The page is built with the release, so the package carries it built and
   needs no bundler (ADR-0016). An install script is what npm asks a person to
   allow by name, and esbuild carries one: no package the command installs may
   carry one, its dependencies' dependencies included. */
ok("esbuild is not a dependency of the package", !("esbuild" in manifest.dependencies),
   JSON.stringify(manifest.dependencies));
const reached = new Set<string>();
const reach = (dep: string) => {
  if (reached.has(dep)) return;
  reached.add(dep);
  for (const next of Object.keys(lock.packages[`node_modules/${dep}`]?.dependencies ?? {})) reach(next);
};
Object.keys(manifest.dependencies).forEach(reach);
const scripted = [...reached].filter((dep) => lock.packages[`node_modules/${dep}`]?.hasInstallScript);
ok("and nothing it installs runs an install script", !scripted.length, JSON.stringify(scripted));
for (const entry of PAGE_SCRIPTS)
  ok(`the package carries the script of the page ${entry} built`, existsSync(prebuilt(installed, entry)), entry);
/* React is the larger part of each page's script, and both pages carry it: it
   goes once, beside them, and is joined to each when a page is made. */
const vendored = existsSync(prebuilt(installed, "vendor"))
  && PAGE_SCRIPTS.every((entry) => !readFileSync(prebuilt(installed, entry), "utf8").includes("__kbddVendor="));
ok("and carries React once, beside the pages, not inside each", vendored, JSON.stringify(files.filter((f) => f.startsWith("bundles/"))));
/* npm shows the README as the package's page, and front matter there reads as
   text: the root README writes none, and the copy in the package starts at
   its heading. */
const readme = readFileSync(join(installed, "README.md"), "utf8");
ok("the packaged README starts at its heading, with no front matter",
   readme.startsWith("# ") && readme.includes("npm i -g @kubabureau/kbdd"), readme.slice(0, 80));
/* The package is a copy of React too, so the notices MIT asks for go with it. */
const third = join(installed, "THIRD-PARTY-NOTICES");
ok("and the full licences of what it embeds, beside its own",
   existsSync(third) && readFileSync(third, "utf8").includes("Copyright (c) Meta Platforms, Inc. and affiliates."),
   JSON.stringify(files.filter((f) => !f.includes("/"))));
/* npm packs LICENSE by its name alone, and this file only when `files` names it. */
ok("and the manifest names the notices, so npm packs them", (manifest.files ?? []).includes("THIRD-PARTY-NOTICES"),
   JSON.stringify(manifest.files));
const sources = files.filter((f) => /^(core|templates)\/.*\.tsx?$/.test(f));
ok("and not the sources it was built from", !sources.length, JSON.stringify(sources.slice(0, 5)));

/* What it does, run from where it is installed. On a machine of the suite's
   own: the connections base is made on the first run that needs one. */
const env = { ...process.env, KBDD_HOME: join(scratch, "home") };
const run = (cli: string, args: string[]) => {
  const done = spawnSync("node", [cli, ...args], { cwd: project, env, encoding: "utf8" });
  return { code: done.status, out: done.stdout + done.stderr };
};
const fixture = (side: string) => {
  const at = join(scratch, side);
  cpSync(join(ROOT, "tests-e2e/one-note-fixture"), at, { recursive: true });
  return at;
};

const base = fixture("installed");
const built = run(bin, ["build", base]);
ok("the installed command builds a base", built.code === 0, built.out.slice(0, 400));
ok("and nothing in it was refused for being TypeScript",
   !built.out.includes("ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING"), built.out.slice(0, 400));
const checked = run(bin, ["check", base]);
ok("and checks the base it built as in step", checked.code === 0 && checked.out.includes("ok"),
   checked.out.slice(0, 400));

/* The package's page is the one built with it, the working copy's is bundled
   from the sources now. One that differs from the other means the release
   built it from other sources, or another way. The project holds no esbuild:
   only the package's own dependencies are linked into it. */
const spa = run(bin, ["spa", base]);
const source = fixture("source");
const fromSource = run(join(ROOT, "shell/cli.ts"), ["spa", source]);
const page = (at: string) => readFileSync(join(at, ".kbdd/kb.html"), "utf8");
ok("the kb.html it makes is the one the working copy makes",
   spa.code === 0 && fromSource.code === 0 && page(base) === page(source),
   `${spa.code} ${fromSource.code}: ${spa.out.slice(0, 300)}`);

/* The bundle carries no test hooks, so a page with them is built from source,
   which the package cannot do. It says so rather than naming a module the
   person never installed. */
const hooked = spawnSync("node", [bin, "spa", base], { cwd: project, env: { ...env, KBDD_TEST_HOOKS: "1" }, encoding: "utf8" });
ok("a page with test hooks is refused by the package, naming the working copy",
   hooked.status !== 0 && hooked.stderr.includes("working copy"), `${hooked.status}: ${hooked.stderr.slice(0, 300)}`);

/* mcp.ts listens when it is the module node started, and asks by comparing
   its own address with node's. Folded into the bundled cli.js it would be,
   and would answer every request twice. */
const asked = spawnSync("node", [bin, "mcp"], {
  cwd: project, env, encoding: "utf8", timeout: 10000,
  input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize",
                          params: { protocolVersion: "2025-06-18", capabilities: {},
                                    clientInfo: { name: "test", version: "0" } } }) + "\n",
});
const answers = asked.stdout.split("\n").filter((line) => line.includes('"id":1'));
ok("`mcp` from the package answers a request once", answers.length === 1, asked.stdout + asked.stderr);
ok("and names the version the package's manifest holds",
   JSON.parse(answers[0] ?? "{}").result?.serverInfo?.version
     === JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version, answers[0]);

/* The folder is an argument, and the build starts by emptying it. A folder
   that holds something other than an earlier build is refused and left. */
const elsewhere = join(scratch, "elsewhere");
mkdirSync(elsewhere);
writeFileSync(join(elsewhere, "keep.md"), "# Своё\n");
const refused = spawnSync("node", [join(ROOT, "scripts/dist.ts"), elsewhere], { cwd: ROOT, encoding: "utf8" });
ok("a folder holding something else is not emptied", refused.status === 2
   && readdirSync(elsewhere).join() === "keep.md", `${refused.status}: ${refused.stderr}`);

/* The repository is not the package. Packed from the root, npm would take the
   whole tracked tree — tests, the base, the fixtures — and a `bin` that names
   TypeScript, which node will not run from `node_modules`. So the root refuses
   to be packed or published, and says what to pack instead; the built folder,
   which carries none of the root's scripts, packs. */
/* npm and the node it starts write a compile cache to the temp dir; pointed at
   a folder of this suite's, it goes when the suite does. */
const npmTemp = temporary("kbdd-npm-");
const npmEnv = { ...process.env, TMPDIR: npmTemp, TMP: npmTemp, TEMP: npmTemp };
const rootPack = spawnSync("npm", ["pack", "--dry-run"], { cwd: ROOT, encoding: "utf8", env: npmEnv });
ok("the repository root refuses to be packed, and names the build to pack instead",
   rootPack.status !== 0 && rootPack.stderr.includes("scripts/dist.ts"), `${rootPack.status}: ${rootPack.stderr.slice(-300)}`);
ok("the built package carries none of the root's scripts", manifest.scripts === undefined,
   JSON.stringify(manifest.scripts));
const builtPack = spawnSync("npm", ["pack", "--dry-run", installed], { cwd: ROOT, encoding: "utf8", env: npmEnv });
ok("and the built folder still packs from the root, as the README says",
   builtPack.status === 0, `${builtPack.status}: ${builtPack.stderr.slice(-300)}`);

report();
