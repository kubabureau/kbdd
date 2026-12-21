---
type: adr
id: ADR-0016
status: accepted
updated: 2026-12-21
---

# ADR-0016 — The package carries the page already built

## Context

`kbdd serve` and `kbdd spa` put a base's data into a page whose script is bundled from `templates/` by esbuild ([ADR-0015](ADR-0015-rings-typescript-react.md)). A working copy bundles the script at every build, so an edit to the page shows at the next build with no step between.

The installed package has other needs. Node does not strip types inside `node_modules`, so the package cannot run from the TypeScript sources. And esbuild has an install script. npm runs no install script that a person does not allow by name, so a package that depends on esbuild prints a warning at `npm i -g`. The tool works without the script, but a warning on the first command a person types makes the tool look broken.

The page's code changes only with a release. The base's data is the only part of a page that differs between two runs of one installed version.

## Options considered

**esbuild as a dependency, with advice to allow its script.** Not taken: the cost moves to every person who installs the tool, and an install script is the thing npm asks a person to distrust.

**Another bundler at run time, one with no install script.** Not taken: the package still carries a bundler, and the sources it bundles, to build the same bytes on every machine.

**The tool as a dependency of each base.** Not taken: a base is any project, and it need not be a Node project. A `node_modules` there for the tool's sake is the litter that the tool keeps out of a project ([ADR-0001](ADR-0001-a-base-is-a-project.md)).

**A base calls the tool by an absolute path to its CLI.** Nothing has to be installed. Not taken: every project then holds a path of one machine.

**The root of the repository as the package.** Not taken: npm then takes the whole tracked tree, tests and fixtures included, with a `bin` that node does not run from `node_modules`. And a root `bin` that points into the built folder makes every edit of a linked working copy wait for a build.

**The page's script built at release and shipped.** Taken.

## Decision

**A base calls the tool as an installed command, `kbdd`.** The tool is installed on a machine, not in a project: a base holds no `package.json` and no `node_modules`.

**The package is a folder of its own, `dist/`, built by `npm run dist` (`scripts/dist.ts`).** It holds the node part as JavaScript, the HTML templates, the style layers, its own `package.json`, `CHANGELOG.md`, `LICENSE` and `THIRD-PARTY-NOTICES`. The root of the repository refuses `npm pack` and `npm publish` with a sentence that names the right commands.

**`npm run dist` builds each page's script**, the base page's and the connection screen's, with the domain and React, into `bundles/` of the package, without the hooks of the browser tests. The package carries no TypeScript of the page or the domain.

**One seam chooses where a page's script comes from: `scripts()` in `shell/assemble.ts`.** It reads the built bundle when the package carries one, and bundles the sources through `shell/bundler.ts` when it does not, which is the case in a working copy. The presence of the file decides, not a flag: a working copy needs no step before a build, and the package needs no setting. A page with test hooks is always bundled from source.

**`shell/bundler.ts` holds all the code that touches esbuild**, and loads esbuild at its first build, not at import. A static import fails the package's command at load, where esbuild is not installed.

**esbuild, React and react-dom are development dependencies. The package's only dependency is `yaml`**, pinned to the version of the lock file, because the lock file does not travel with the package.

**Styles stay files that the command joins.** That needs no bundler, and the server reads them at every request.

**The root `bin` stays `shell/kbdd.js` in the working copy.** `npm link` follows it, so a linked command is the working copy itself: an edit in `core/` or `shell/` changes the command at once, in every base on the machine.

**A release reaches npm from `dist/`, never from the root:** on the commit that the version tag marks, `npm ci`, `npm run dist`, `npm publish ./dist`.

## Consequences

- `npm i -g` of the package installs no package with an install script and prints no warning.
- The page from the package and the page from a working copy are built by one function. `tests/dist.test.ts` installs the built package into the `node_modules` of a temporary project, runs it there, and holds four things: the two pages are the same byte for byte, esbuild is not a dependency, nothing installed has an install script, and each page's script is in the package.
- A release is the only way a change to the page reaches the package.
- A linked working copy is the live command of every base. Something broken there shows as a red `kbdd check` in another repository, not as a red test here.
- The file that `bin` names is where the link points. When that file gets a new name, `kbdd` stops in every base until `npm link` runs again.
- The package carries `LICENSE`, and its manifest names the licence ([ADR-0023](ADR-0023-mit.md)).

## Links

- [ADR-0021](ADR-0021-versions.md) — what a version of the package promises
