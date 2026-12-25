# Contributing to kbdd

How to install the tool from source, which checks a change must pass, how the branches flow and how the code is laid out. [README.md](README.md) is for a person who uses the tool; this file is for a person who changes it. [CLAUDE.md](CLAUDE.md) holds the full conventions: it is written for a coding agent, and reads as well for a person. The words of the repository are in [CONTEXT.md](CONTEXT.md).

Faults and questions go to the [issues](https://github.com/kubabureau/kbdd/issues). A vulnerability does not: [SECURITY.md](SECURITY.md) says how to report one in private.

## Branches and pull requests

The repository follows GitFlow. `develop` is the default branch: work goes on a `feature/<name>` branch from `develop`, and its pull request goes into `develop`. Only `release/X.Y.Z` and `hotfix/X.Y.Z` branches reach `main`. After a release, `main` is merged back into `develop`, and a tag `vX.Y.Z` marks each release.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), and one commit holds one logical change.

Before a pull request: `npm run lint`, `npm run typecheck`, `npm test` and `kbdd check`, which the git hooks also run. CI runs the linter, the typecheck, the unit suites and `kbdd check` on Linux and macOS for every push and pull request to `develop` and `main` (`.github/workflows/ci.yml`). Its browser job fails the run like the others: the browser tests are sensitive to load, and a red run there is a defect to find, not to retry. A change that a base can feel is written in `CHANGELOG.md` under `## [Unreleased]`, in the form its head describes.

A decision about how the tool is built is an ADR in [the tool's own base](kb/README.md), written by [the conventions](kb/00-meta/conventions.md): the context, the options that are not taken and why. A change that moves the architecture updates the module map and the notes in the same change.

A new rule or guard is proved by a mutation: break the rule in the code, and see its test go red. A green test shows that the code passes the test, not that the rule holds.

## Install from source

A clone needs more than the package does:

- **Node 22.18 or newer**, with its `npm`. The code is TypeScript, and node runs it without a build step by stripping the types, with no flag from this version on.
- **git**, for the clone and for the git hooks that `npm ci` turns on. On macOS, the first `git` call offers to install the Xcode Command Line Tools.
- **A global npm prefix you can write to**, for `npm link`. [README.md](README.md#installation) says how to get one. Do not run `npm link` with `sudo`.
- **Chromium for Playwright**, only for the browser tests: about 570 MB on disk.

```bash
git clone https://github.com/kubabureau/kbdd && cd kbdd
npm ci        # yaml reads the data; esbuild and React build the page's script
npm link      # the kbdd command on this machine
```

npm 11 may print a warning about install scripts: that those of `esbuild` (and, on `npm link`, kbdd's own `prepare`) are "not yet covered by allowScripts", or lines that start with `npm warn install-scripts`. It is expected: everything still installs and runs.

`npm link` makes `kbdd` a symlink to `shell/kbdd.js` in this working copy, a small launcher that checks the node version and then loads `shell/cli.ts`: an edit here changes the command at once, in every project. So a copy that is the live command moves only forward along `develop`, and the work on a task goes in a `git worktree`.

`npm ci` also turns on the git hooks: `prepare` sets `core.hooksPath` to `.githooks/`. Before a commit: the linter, the typecheck, the unit tests and `kbdd check`, about forty seconds on a fast machine. Before a push: the whole run, the browser layer included, about a minute and a half, and it needs Playwright's Chromium installed first (below). After a merge: `npm ci` if the lock file has changed, and a warning if `bin` has changed (then `npm link` is needed). The setting lives in the clone, not in the repository, so installing is what turns it on; with `npm ci --ignore-scripts` there are no hooks, and an empty `git config core.hooksPath` shows it.

The browser tests install their own Chromium; the system one is not needed:

```bash
npx playwright install chromium
```

## Tests

Two layers, and the boundary between them is whether a real browser is needed.

**The suites in `tests/` check the model and the build**: entity validation, projection, the language layer, link parsing, token parsing, script bundling, the payload, command parsing.

```bash
npm run test:unit                 # all suites at once
KBDD_HOME=tests-e2e/machine node tests/entities.test.ts   # or a single one
```

The list of suites is the contents of the folder, not a constant: an added `*.test.ts` file runs by itself. When a suite fails, the rest still run, because a run that stops at the first failure hides the extent of the breakage.

A suite run alone needs `KBDD_HOME=tests-e2e/machine` (make the machine once with `KBDD_HOME=tests-e2e/machine node tests-e2e/make-machine.ts`, or with `npm run test:unit`). Without `KBDD_HOME`, or with it on your own `~/.kbdd`, every test entry point stops before it writes anything: the tests connect bases, and the registry they would write into is your real one. Each suite imports `tests/machine-guard.ts` first; Playwright loads it in `globalSetup`.

`bundle.test.ts` is built from mutations: esbuild is fed a set of modules broken in exactly one way, and the build must name it. A check that never fires is decoration.

The harness is `tests/harness.ts`: `ok`, `rejects`, `report`, `temporary`, `connect`. There is no framework on purpose, and a suite stays a file that reads from top to bottom.

**Playwright checks what came out**: the base page opened over `file://`, exactly the way a person opens it, and the served screens, the atlas among them, from a server the test starts. Everything that depends on real geometry and real mouse events lives here: label placement (`getBBox` exists only in a browser), the marquee for the filter, chips, tabs, themes, trackpad gestures. Every spec runs in both interface languages.

```bash
npm run test:e2e     # the fixtures build themselves
npm test             # the typecheck, then both layers, one after the other
```

The suites are in `tests-e2e/`, with the fixtures beside them, and `tests-e2e/make-machine.ts` generates the machine with its registry; `KBDD_HOME` points the tests at it, so that they do not touch the real one. The thresholds for label overlaps are written as numbers in `tests-e2e/labels.spec.ts`: they guard against regressions, they are not a target, and they can be raised, but only with a stated reason.

A browser test that fails now and then fails from load, not from chance: it is looked for with the run in a loop on a busy machine, not with a rerun, and `playwright.config.ts` sets no `retries` for that reason.

## The package

The package is built separately. It does not install from source: `npm i -g .` gives the same symlink as `npm link`, and inside `node_modules` node does not strip types (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`). `npm run dist` puts the package, as it is installed, into `dist/`: the node part, built into JavaScript; the pages' scripts, built once with the page's code, the domain and React, in `bundles/`; the HTML templates and styles; and `README.md`, `CHANGELOG.md`, `LICENSE` and `THIRD-PARTY-NOTICES` ([the licence](README.md#licence)). The package needs no bundler: its only dependency is `yaml`, and the working copy bundles the page from source on every build instead ([ADR-0016](kb/02-decisions/ADR-0016-the-package-carries-the-page-built.md)). The package has its own `package.json`, and the root `bin` still points to `shell/kbdd.js` in the working copy, so `npm link` works as before. The dependencies in the package are pinned to the versions in the lock file, because the lock file does not travel with the package.

```bash
npm run dist
npm pack ./dist --pack-destination dist          # dist/kubabureau-kbdd-<version>.tgz; dist/ is ignored by git
npm i -g ./dist/kubabureau-kbdd-<version>.tgz    # on this machine, replaces the npm link symlink
```

The package on npm is this build: on the commit that the tag `vX.Y.Z` marks, `npm ci`, `npm run dist`, then `npm publish ./dist`. The release raises the version in `package.json` and writes its entry in `CHANGELOG.md` in the same change ([ADR-0021](kb/02-decisions/ADR-0021-versions.md)).

The repository root is not the package, and refuses to be one: `npm pack` or `npm publish` run at the root stops with a message that names the right commands. Packed from the root, npm would take the whole tracked tree, tests and fixtures included, with a `bin` that node does not run from `node_modules`.

`tests/dist.test.ts` installs the built package into the `node_modules` of a temporary project and runs it from there: the build, `kbdd check`, kb.html (the same one as from the working copy) and `mcp`.

## Structure

Four Onion rings, and every import arrow points inward ([ADR-0015](kb/02-decisions/ADR-0015-rings-typescript-react.md)). A folder is a place, not a ring: `shell/` holds three of them.

| Ring | Responsibility | Modules |
|---|---|---|
| domain | rules; neither DOM nor files | `core/*.ts` |
| infrastructure | the outside world, with no knowledge of bases | `shell/paths`, `walk`, `assemble`, `bundler`, `rpc`, `atomic` |
| application | use cases: data, without printing or exit codes | `shell/built`, `connections`, `knowledge`, `notes`, `registry`, `read-base` |
| adapters | the way in for a person and an agent; they do not import each other | `shell/cli` (with its launcher, `shell/kbdd.js`), `serve` (with `shell/serve/`), `mcp`, the page `templates/js`, `page`, `planes`, `connection-screen` |

Infrastructure sits deeper than the application ring, not outside it: there are no ports, and application code calls files directly. This is a named incompleteness: a port appears when an outside dependency gets a second implementation. `templates/` is the source of the pages, by layer: `*.html`, `styles/*.css`, `js/*.ts`, `page/*.ts` and `*.tsx`, `planes/*/`, `connection-screen/*.ts` and `*.tsx`.

There are three shells over the rules: the CLI, the server and the MCP shell, which a client calls an MCP server. None of them holds a rule of its own.

| Core module | Responsibility |
|---|---|
| `base.ts` | what a base knows about itself: types, declared knowledge, neighbours, what a note must carry |
| `block.ts` | the generated block inside a note: written between two markers, rewritten in place, read by the same markers |
| `declaration.ts` | the declaration edited as text: a line into or out of `bases:` and `knowledge:`, comments kept; the file a new base starts with |
| `links.ts` | parsing a markdown link: what it means and where it leads |
| `text.ts` | a note's text read into its parts: the front matter, the prose with code and comments cut out, and its sections; one answer for the base map, `kbdd check` and the reader |
| `graph.ts` | a handwritten graph from `.kbdd/data/graphs/` and its validation |
| `refusal.ts` | a refusal said to a person: a code, its parameters and the English sentence; the page says the code in its own words |
| `palette.ts` | the colours a base may name — a preset of the palette or a hex — and how a page paints one |
| `entities.ts` | the domain schema, the entities themselves and the projection of an entity view into a graph |
| `mermaid.ts` | a graph into a block for a note |
| `markdown.ts` | the reader's markdown parser: a note's text in, its HTML out; what it does not know about the base comes as an argument |
| `tokens.ts` | the design tokens read from `tokens.css`, and their audit: a token only the dark theme declares, a token in no group |
| `spa.ts` | notes and map layout into the page's payload |
| `payload.ts` | the shape of the payload the build hands the page, and its version; internal, not a contract with clients ([ADR-0021](kb/02-decisions/ADR-0021-versions.md)) |
| `connection-screen.ts` | the contract between the server and the connection screen: what is asked and what is answered |
| `plane.ts` | the page's filter and the rule for whether a note matches it — one for all planes |
| `planes/map.ts` | the map's projection: the graph from the notes, automatic layout, the map layout file, visible nodes |
| `planes/surroundings.ts` | a note's surroundings: who links to it and whom it links to, by type, with a filter; where to start without a note |
| `measures.ts` | readings about neighbouring bases: computed afresh and overwritten |
| `atlas.ts` | what a collapsed base is, for the build and the page alike: its type, its radius on the map and its body in the reader |
| `compose.ts` | several bases on one map: collapsed neighbours and boundary notes |
| `required.ts` | what a note must carry: presence is checked, not the value |
| `language.ts` | what a base language is (a canonical BCP 47 tag), and which one a base's notes are written in, measured against the declared one |
| `categories.ts` | how a person sorts the bases of this machine: `categories:` read, and the rows of the connection screen |
| `names.ts` | the name a folder offers for a base: one rule for the server and the connection screen |
| `words/` | the interface's words in English and Russian, the rule for which of them serve a base language, and the rule for the language a page opens in |

| Shell module | Responsibility |
|---|---|
| `paths.ts` | where the tool keeps its own things inside a project: the only module that writes a path |
| `read-base.ts` | a base read from the disk into what the core asks for, and its links asked of the disk |
| `assemble.ts` | substitution into templates: styles as a list, scripts as the package carries them or built from source |
| `bundler.ts` | a page's script built from its sources by esbuild: in a working copy and at release |
| `built.ts` | what a base must be, as data: its built artefacts, for `build` and `kbdd check`, without printing |
| `kbdd.js` | the command's entry: the node version checked before any TypeScript loads |
| `cli.ts` | `build`, `check`, `spa`, `bases`, `init`, `connect`, `disconnect`: arguments, printing and the exit code; starts `serve` and `mcp` but does not hold them |
| `serve.ts` | bases over http: who may ask, the routes, the page from files on every request, writing edits, declaring knowledge |
| `serve/held.ts` | the bases a server holds: which the registry names, which are open, where a name a base writes answers |
| `serve/watch.ts` | the server's ears: the disk under every open base, the pages told when what they show changed |
| `mcp.ts` | the base for an agent: evidence, refusals before a write and a rebuild after it |
| `rpc.ts` | JSON-RPC 2.0 over a pipe: framing and replies, without a single piece of knowledge about bases |
| `registry.ts` | which base was meant: a path, a connection word — and which base calls itself that, which is how a neighbour is resolved; and whether this machine writes into it |
| `connections.ts` | what is connected on this machine and what that changes: list, connect, create, disconnect — as data, without printing |
| `notes.ts` | writing a note: what a write must meet before the file changes — for the agent's write and the page's save — and the whole act with its rebuild |
| `knowledge.ts` | what a base reads as knowledge and what that changes: editing the project's config as text, also as data |
| `walk.ts` | what lies on disk: inside a project, and the folders under a ceiling the connection screen walks; the only walk that goes past what is declared |
| `atomic.ts` | a file replaced whole or not at all: written beside itself and renamed into place |

A core module knows neither the DOM nor the file system, so esbuild bundles it for the browser and node imports it for the build: one set of rules on both sides, not two implementations that have to match ([ADR-0015](kb/02-decisions/ADR-0015-rings-typescript-react.md)).

These tables are not the only description: `core/`, `shell/` and the page (`templates/js/`, `page/`, `planes/`, `connection-screen/`) are declared as data in `.kbdd/data/entities/kbdd.yaml`, together with the rings and the import edges, and `tests/architecture.test.ts` checks them against the real `import` statements and checks that no arrow points outward. An architecture diagram that nobody checks lies. The module map is drawn in [how the tool is built](kb/00-meta/architecture.md).

A renderer is a backend that can be exchanged: a second one, such as D2, is one more module beside `core/mermaid.ts`; see [ADR-0004](kb/02-decisions/ADR-0004-diagrams-are-mermaid.md).

## Application layers

`kb.html` is built from `templates/`. The styles are a declared list for each page (`LAYERS` in `shell/assemble.ts`): CSS has no imports, and the cascade makes order part of the meaning, so the tokens must come first. The scripts are ES modules, esbuild bundles them (`shell/bundler.ts`), and only the entry point is declared — each page names it when it calls `scripts()` in `shell/assemble.ts` — so the order is derived from the imports. The working copy bundles them on each build; the installed package reads the bundles `npm run dist` built ([ADR-0016](kb/02-decisions/ADR-0016-the-package-carries-the-page-built.md)).

The module format gives three guarantees that a shared global scope does not: a name declared in two modules cannot clash, because each has its own scope; an import that nobody exports, and an assignment to an imported name, fail the build with the file's name. One flat script goes out, in an IIFE: the artefact must open from a file, without a server ([ADR-0017](kb/02-decisions/ADR-0017-the-page-is-planes.md)).

The page is planes behind one seam. `templates/page/host.ts` holds the notes, the filter and the events between the header bar, the reader and the plane; a plane mounts in `#plane` under the React root and talks to the page only through `host`. The root keeps each plane's model for the whole life of the page, mounts the active one, takes it down on a switch and draws the switcher in the header bar. Which plane and which note are shown is in the address (`?plane=`, `?note=`), and one module writes it, `templates/page/address.ts`. There are two planes. The map is `templates/planes/map/`: `mount` creates an instance — one `MapState`, its own markup, listeners on one `AbortController` — and can take it down entirely; the camera and the selection stay with the plane's model until the next mount. A note's surroundings are `templates/planes/surroundings/`: who links to the note in the reader and whom it links to, in three columns; React with its own root, with the rules in `core/planes/surroundings.ts`. Plane modules are declared on the module map with `plane:`, only `templates/page/planes.ts` reaches them from outside, and `tests/purity.test.ts` makes sure that a plane module does nothing on import.

The same root draws everything around the plane, through portals into the frames of `base.html`, and each part stands behind its own error boundary (`templates/page/region.tsx`): a part that fails says so in its own frame and in the status line, the rest keep working, and the reader tries again at the next note; the menu, which has no frame, reports only in the line. The bar is `bar.tsx`; the reader is `reader-view.tsx`, the body of a note is `note.tsx` (HTML from the markdown parse of `core/markdown.ts`), diagrams in notes are `diagram.tsx`; the menu is `menu-view.tsx`. State is held by stores next to `host`: the reader's in `reader.ts`, the menu's in `menu.ts` (a service the map calls too), the status line's in `status.ts`; `textsize.ts` and `place.ts` remember the text size and the reader's place. The page's rules over key presses — close the menu, leave a field, do not start a selection outside the reader — are in `templates/page/guards.ts`, not in the map. React is minified as a separate script and goes in front of the page's modules in the same file: unminified, it would weigh as much as the page itself, and the page's modules must stay readable.

What comes out is one self-contained file, with each layer in it marked by a comment. The vocabulary of values and the rules are in the [design language](kb/00-meta/design-language.md). There must be no literal colours outside `styles/tokens.css`.

## The pictures in the README

`docs/images/map.png` and `docs/images/atlas.png` are taken by a script, so that they can be taken again after the page changes:

```bash
node scripts/screenshots.ts
```

It serves the two demo bases from a temporary machine's place of its own, so it writes nothing to `~/.kbdd`, and it needs Playwright's Chromium. Its camera moves are tuned by eye for the demo bases as they are: look at the pictures before committing them. The connection screen is never in a picture, because it lists the folders of the home directory of whoever takes it.
