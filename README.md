---
type: index
updated: 2026-12-21
---

# KBDD

A tool that keeps notes and their diagrams in agreement with one source of truth: the data is in YAML, and from it come mermaid blocks in the notes and an app for reading the base.

It takes a base as an argument and serves more than one ([ADR-0006](kb/02-decisions/ADR-0006-one-machine-many-bases.md)). A base is a folder of markdown notes with a `.kbdd/data/base.yaml` in it. The tool's own base is the second corpus of this repository, in [`kb/`](kb/README.md).

The code lives at <https://github.com/kubabureau/kbdd>; faults and questions go to its [issues](https://github.com/kubabureau/kbdd/issues).

## Quick start

With Node 22.18 or newer (see [Requirements](#requirements)), install the command from npm and make a base of your own:

```bash
npm i -g @kubabureau/kbdd             # the kbdd command
kbdd init ~/notes --name my-notes     # an empty folder becomes a base
kbdd serve                            # then open http://127.0.0.1:4321/
```

To try the two demo bases, with git as well, from the root of a clone:

```bash
npm ci && npm link                    # install the kbdd command
export KBDD_HOME="$(mktemp -d)"       # optional: leave your real registry alone
kbdd connect examples/tool-library && kbdd connect examples/volunteer-handbook
kbdd serve                            # then open http://127.0.0.1:4321/atlas
```

[examples/README.md](examples/README.md) says what the two demo bases show. [Your first base](#your-first-base) says how to make one of your own.

## Requirements

- **Node 22.18 or newer**, with its `npm`. The package from npm needs nothing else; the rest of this list is for a clone. The code is TypeScript, and node runs it without a build step by stripping the types, with no flag from this version on. An older node stops every command with one line that names the version it needs. Get node from a version manager (such as mise, fnm or nvm) or from <https://nodejs.org>.
- **git**, for the clone and for the git hooks that `npm ci` turns on. On macOS, the first `git` call offers to install the Xcode Command Line Tools.
- **A global npm prefix you can write to**, for `npm link` and `npm i -g`. A version manager gives you one. Node from the nodejs.org installer puts the prefix in `/usr/local`, which belongs to root, and `npm link` then fails with `EACCES`. The standard fix, from npm's own documentation, is a prefix in your home folder: `mkdir ~/.npm-global`, `npm config set prefix ~/.npm-global`, and `~/.npm-global/bin` on your `PATH`. Do not run `npm link` with `sudo`.
- **Chromium for Playwright**, only for the browser tests (below): about 570 MB on disk.

## Installation

From npm, the built package:

```bash
npm i -g @kubabureau/kbdd
kbdd --version
```

From a clone, the working copy, to change the tool:

```bash
npm ci        # yaml reads the data; esbuild and React build the page's script
npm link      # the kbdd command on this machine
```

In a clone, npm 11 may print a warning that the install scripts of `esbuild` (and, on `npm link`, kbdd's own `prepare`) are "not yet covered by allowScripts". It is expected: everything still installs and runs. The package from npm installs no package with an install script, and gives no such warning.

`npm ci` also turns on the git hooks: `prepare` sets `core.hooksPath` to `.githooks/`. Before a commit: the linter, the typecheck, the unit tests and `kbdd check`, about forty seconds on a fast machine. Before a push: the whole run, the browser layer included, about a minute and a half, and it needs Playwright's Chromium installed first (below). After a merge: `npm ci` if the lock file has changed, and a warning if `bin` has changed (then `npm link` is needed). The setting lives in the clone, not in the repository, so installing is what turns it on; with `npm ci --ignore-scripts` there are no hooks, and an empty `git config core.hooksPath` shows it.

`npm link` makes `kbdd` a symlink to `shell/kbdd.js` in this working copy, a small launcher that checks the node version and then loads `shell/cli.ts`: an edit here changes the command at once, in every project.

The package is built separately. It does not install from source: `npm i -g .` gives the same symlink, and inside `node_modules` node does not strip types (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`). `npm run dist` puts the package, as it is installed, into `dist/`: the node part, built into JavaScript; the pages' scripts, built once with the page's code, the domain and React, in `bundles/`; the HTML templates and styles; and `README.md`, `CHANGELOG.md`, `LICENSE` and `THIRD-PARTY-NOTICES` (see [Licence](#licence)). The package needs no bundler: its only dependency is `yaml`, and the working copy bundles the page from source on every build instead ([ADR-0016](kb/02-decisions/ADR-0016-the-package-carries-the-page-built.md)). The package has its own `package.json`, and the root `bin` still points to `shell/kbdd.js` in the working copy, so `npm link` works as before. The dependencies in the package are pinned to the versions in the lock file, because the lock file does not travel with the package.

```bash
npm run dist
npm pack ./dist --pack-destination dist          # dist/kubabureau-kbdd-<version>.tgz; dist/ is ignored by git
npm i -g ./dist/kubabureau-kbdd-<version>.tgz    # on this machine, replaces the npm link symlink
```

The package on npm is this build: a release publishes `dist/` under the version that its tag names (see [Contributing](#contributing)).

The repository root is not the package, and refuses to be one: `npm pack` or `npm publish` run at the root stops with a message that names the right commands. Packed from the root, npm would take the whole tracked tree, tests and fixtures included, with a `bin` that node does not run from `node_modules`.

`tests/dist.test.ts` installs the built package into the `node_modules` of a temporary project and runs it from there: the build, `kbdd check`, kb.html (the same one as from the working copy) and `mcp`.

The browser tests install their own Chromium; the system one is not needed:

```bash
npx playwright install chromium
```

## Your first base

Make an empty folder a base with `kbdd init`:

```bash
kbdd init ~/notes --name my-notes   # makes the folder if it is not there
```

It writes `.kbdd/data/base.yaml` and `.kbdd/.gitignore` there, and connects the folder under its name, so that `kbdd serve` shows it. Without `--name`, the name comes from the folder. `--language ru` declares Russian as the base language and writes the comments of `base.yaml` in Russian (the default is English). `kbdd init` refuses a folder that is a base already, and a folder that holds anything but `.git` and `.DS_Store` ([ADR-0022](kb/02-decisions/ADR-0022-kbdd-init.md)).

The new base declares no knowledge yet, so it has no notes. Put your notes in a folder inside it, and name that folder in `base.yaml`:

```yaml
knowledge:            # the paths kbdd reads as notes, from the base's folder
  - notes
```

`knowledge:` names folders and files, not the folder itself: kbdd reads only what is declared ([ADR-0001](kb/02-decisions/ADR-0001-a-base-is-a-project.md)). Then:

```bash
kbdd check my-notes   # prints: ok  my-notes — <n> notes, 0 artefacts
```

**A folder that already holds your notes** is made a base on the connection screen. Run `kbdd serve`, open <http://127.0.0.1:4321/>, walk to the folder and choose "Create a base here"; then declare the folders that hold your notes in the same screen (or with the MCP tool `declare`). Or write `.kbdd/data/base.yaml` there by hand, with a `name:` and the `knowledge:` above, and run `kbdd connect .`.

What else a base may declare — note types and their colours, required sections, neighbours, the language — is in [the conventions](kb/00-meta/conventions.md) and [Data format](#data-format) below; this repository's own [`.kbdd/data/base.yaml`](.kbdd/data/base.yaml) and the [examples](examples/README.md) are working samples.

## Usage

```bash
kbdd build      # rebuild the base's built artefacts
kbdd check      # exit 1 on drift, a broken link or an unmet required part; 2 when it cannot read
kbdd spa        # the page of the whole base (kb.html); outside build and check
kbdd bases      # what is connected here: name, note count, path; --json for a script
kbdd init       # make a base in an empty folder: [folder] [--name name] [--language tag]
kbdd connect    # name a base on this machine: [folder] [--as name] [--read-only]
kbdd disconnect # remove a line from the registry; nothing changes on disk
kbdd serve      # the app on 127.0.0.1:4321: / — connection, /<base>, /atlas
kbdd mcp        # the same base, for an agent; not started by hand
kbdd --help     # the usage; --version prints the version
```

A flag belongs to its command: `kbdd check --name x` is refused, as an unknown flag is.

`build` and `check` take `--all`: the same command, given to every connected base instead of one ([ADR-0009](kb/02-decisions/ADR-0009-check-reports-the-fault.md)). One command serves every base on the machine, so a new version of the tool, or an edit in a linked working copy, can put what is built in every base out of step. The walk over all of them finds this without a visit to each repository:

```bash
kbdd check --all   # 1 if any base is red; 2 if any base cannot be read
kbdd build --all   # rebuild everything connected, without stopping at a failure
```

A base that the registry names but that is not on disk is marked `absent` and does not affect the exit code: on another machine, not everything is connected ([ADR-0008](kb/02-decisions/ADR-0008-unverifiable-is-not-broken.md)).

A symbolic link inside declared knowledge that leads out of the base is not followed: `kbdd check` names it with `out` and it does not affect the exit code. What lies behind it is not this base's, and reading it would put another folder's notes into the page, a snapshot and the MCP tools.

For `build`, `check` and `spa`, the base is the argument after the command: **a path, the word it is connected by here, or the name it declares for itself**; with no argument, the working folder is taken. The disk answers first, so that a word connected earlier does not hide the folder underfoot; the declared name answers last, because `kbdd check` prints exactly that name, and what it prints must work when typed back in. A clash between a local word and another base's declared name is settled in favour of the local one: a person on this machine chose it.

```bash
kbdd check ~/notes       # by path
kbdd check my-notes      # by the word it is connected by, or the name it declares
```

The shell for an agent is not started by hand but by the client that owns it:

```bash
claude mcp add kbdd -- kbdd mcp
```

How to work with a base through the shell: [working with MCP](kb/00-meta/working-with-mcp.md). What the tools take and answer, how they refuse, and what may change between versions: [the MCP contract](kb/00-meta/mcp-contract.md). What a version number promises for a base, the MCP shell and the CLI, and how a change for bases is announced: [ADR-0021](kb/02-decisions/ADR-0021-versions.md) and [the changelog](CHANGELOG.md).

An agent reads text it did not write, and a prompt injected into that text can steer it. So a few acts are a person's, and the MCP tools refuse them to an agent: lifting a read-only mark (below), and declaring or writing a hidden path (a part that starts with a dot) or an instruction file of an agent, such as `CLAUDE.md`, `AGENTS.md` or `GEMINI.md`. Such a file steers every later session. A person still declares these paths in `base.yaml` by hand, or from the connection screen ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)).

### Server

`kbdd serve` takes no base: it serves every base connected on this machine. Its options:

```bash
kbdd serve --port 4500            # another port; the default is 4321
kbdd serve --host 192.168.1.20    # answer on another address of this machine, such as one in a private network
```

If the port is taken — another `kbdd serve`, or another server on 4321 — `kbdd serve` stops with one line that names the port, and exit code 2. Stop the other server, or start this one with `--port`.

A last argument that is not an option names another connections base to serve instead of the machine's: it is a registry, not a base. `kbdd serve` refuses a word that names no base on disk, and a word that names a base connected here, and says that it takes no base.

A base is served at `/<name>`, by the word it is connected under. The server keeps five words for itself — `atlas`, `bases`, `events`, `folders` and `inside` — and refuses them as connection words. A base that declares one of them as its name is connected under a word from its folder.

By default it answers only on `127.0.0.1`.

The server has no password and no accounts: anything that reaches it can edit notes, connect bases and open folders on this machine. The address itself is the boundary: a private network is a boundary, `0.0.0.0` in a café is not. When it starts on anything other than loopback, the server prints each address it answers on, and that there is no password. It answers to an address or to `localhost`, not to another name, and it refuses a request that a page of another site sends.

Three environment variables change a run: `KBDD_HOME` is where the machine keeps the tool's own things (default `~/.kbdd`); `KBDD_CEILING` is the top folder of the walk on the connection screen (default: the home folder); `KBDD_OPENER` is the program that shows a base's folder.

### Connected bases

The list lives in the connections base, `~/.kbdd/connections` (`$KBDD_HOME/connections` when `KBDD_HOME` is set), the only place where absolute paths are allowed ([ADR-0006](kb/02-decisions/ADR-0006-one-machine-many-bases.md)). It is not a person's project: its contents are statements about pairs of projects, and its `bases:` is the list of what is connected. The tool creates it on the first run that needs it, be it `kbdd serve` or `kbdd connect`, and that run recommends versioning the folder: what lies there is written by hand and kept nowhere else. The tool does not run `git init` itself.

`kbdd bases` lists it for a person; `kbdd bases --json` prints the answer of the MCP tool `bases` for a script, with the neighbours and the language each base declares.

The list is edited in three ways under one rule: `kbdd connect`/`kbdd disconnect`, the connection screen and the MCP tools all call one shared module. What it means to connect, and on what grounds to refuse, is written there once; a shell decides only how it looks on screen.

A base can be connected read-only: `kbdd connect <folder> --read-only`, the MCP tool `connect` with `read_only: true`, or the connection screen with "read-only" checked beside Connect. The screen marks such a base "read-only" in its list. Every tool reads such a base, and every tool that writes into it refuses with one refusal, `base-read-only`: a note saved by an agent or on the page, knowledge declared, `kbdd build`, `kbdd spa`. `kbdd check` answers for it, and `kbdd build --all` passes it by as `read-only`. When such a base is out of step with its build, `kbdd check` is red, but does not tell you to run `kbdd build`: it says that the base is read-only here and is rebuilt where it is written. The MCP tool `check` says the same with `read_only` in its answer. The mark is a property of the connection on this machine, kept under `read-only:` in the connections base, not in the base's own `base.yaml`: the same base, checked out by its author, stays writable there ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)). To change it, disconnect the base and connect it again, from the command line or the connection screen. The MCP tools do not lift the mark: `disconnect` refuses such a base, and `connect` refuses to connect it again for writing, under any word or path of the same folder.

Bases link to each other by name, `[contract](neighbour:contracts/example.md)`, where `neighbour` is a word the base declares under `bases:` ([ADR-0007](kb/02-decisions/ADR-0007-links-across-bases.md)), and the name may match nothing on this machine: such a link cannot be verified, but it is not broken ([ADR-0008](kb/02-decisions/ADR-0008-unverifiable-is-not-broken.md)).

## Examples

`examples/` holds two demo bases about an invented neighbourhood tool library: its decisions and policies, and the handbook of its volunteers. They have declared types, links both ways between the two bases, a superseded decision with its «Closed by», and a diagram each. [examples/README.md](examples/README.md) says how to connect and serve them. They are not part of the installed package.

## Structure

Four Onion rings, and every import arrow points inward ([ADR-0015](kb/02-decisions/ADR-0015-rings-typescript-react.md)). A folder is a place, not a ring: `shell/` holds three of them.

| Ring | Responsibility | Modules |
|---|---|---|
| domain | rules; neither DOM nor files | `core/*.ts` |
| infrastructure | the outside world, with no knowledge of bases | `shell/paths`, `walk`, `assemble`, `bundler`, `rpc`, `atomic` |
| application | use cases: data, without printing or exit codes | `shell/built`, `connections`, `knowledge`, `notes`, `registry`, `read-base` |
| adapters | the way in for a person and an agent; they do not import each other | `shell/cli` (with its launcher, `shell/kbdd.js`), `serve` (with `shell/serve/`), `mcp`, the page `templates/js`, `page`, `planes`, `connection-screen` |

Infrastructure sits deeper than the application ring, not outside it: there are no ports, and application code calls files directly. This is a named incompleteness: a port appears when an outside dependency gets a second implementation. `templates/` is the source of the pages, by layer: `*.html`, `styles/*.css`, `js/*.ts`, `page/*.ts` and `*.tsx`, `planes/*/`, `connection-screen/*.ts` and `*.tsx`.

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
| `registry.ts` | which base was meant: a path, a connection name — and which base calls itself that, which is how a neighbour is resolved; and whether this machine writes into it |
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

## Data format

`.kbdd/data/` is the base's source of truth; everything else is built from it and thrown away ([ADR-0002](kb/02-decisions/ADR-0002-data-is-the-source.md)). `base.yaml` is what the project says about itself; `schema/<domain>.yaml` is the vocabulary of types, attributes and relations; `entities/<domain>.yaml` holds the things themselves, their relations and the views; `graphs/<name>.yaml` is a graph written by hand; `measures/<name>.yaml` is a reading computed afresh at every build.

**The base language** is `language:` in `base.yaml`: the language the notes are written in, as a BCP 47 tag such as `en`, `ru`, `de` or `pt-BR`; the default is `en` ([ADR-0019](kb/02-decisions/ADR-0019-words-and-languages.md)). Write the tag in its canonical form: `kbdd check` refuses `EN` or `en-us` and names `en` or `en-US`. kbdd has interface words in English and Russian. The base's pages open in the words for the base language: Russian for `ru` and `ru-RU`, English for `en` and for every language that kbdd has no words for, such as `de`. It also sets the language of the text that kbdd writes into the base's files and artefacts: the `base.yaml` of a new base, the comments that kbdd adds to a `base.yaml` when it declares a neighbour or a knowledge path, the `.gitignore` in `.kbdd/`, the readings tables and the layout file header. For a language that kbdd has no words for, this text is English. `kbdd check` says when most notes are in another language than the declared one; it tells only English from Russian, so for another language it says nothing.

**A base that declares no language is an English base.** A base written in Russian that declares none opens in English, and kbdd writes English text into its files. Add `language: ru` to its `base.yaml`.

**The connections base** declares its language in its own `base.yaml` in the same way. The connection screen opens in this language, and the registry's readings are written in it. kbdd makes a new connections base in English; change its `language:` line to change this.

**The switch (EN/RU)** in the bar and on the connection screen changes the interface language: the language that a person sees. The browser keeps the choice per page. The switch does not change the text that kbdd writes into an existing base. One action uses it: a base that you create from the connection screen declares the interface language of the screen at that time as its base language, because to create a base is to declare its language.

A live example is `.kbdd/data/schema/kbdd.yaml` and `entities/kbdd.yaml`: the module map of the tool itself. The required fields of a handwritten graph are `id` and `title`; the optional ones are `target_note`, `direction`, `layers`, `nodes`, `edges`. Validation is strict and fails with a clear message: an unknown layer, a duplicate node id or an edge to a non-existent node is an error, not something silently ignored.

In detail: [diagrams as data](kb/00-meta/diagrams-as-data.md) and [entities and views](kb/00-meta/entities-and-views.md).

## Licence

kbdd is released under the MIT licence ([ADR-0023](kb/02-decisions/ADR-0023-mit.md)); [LICENSE](LICENSE) holds its text. A built page holds kbdd's own code, so its script carries the full text of `LICENSE`. It also embeds React, so its React chunk ends with the full licence texts of the packages in it: `react`, `react-dom` and `scheduler`. The npm package carries `LICENSE` and, as `THIRD-PARTY-NOTICES`, the same full licence texts of the packages: a page, a snapshot and the package are each a complete copy, and none of them needs a second file.

## Contributing

The repository follows GitFlow. `develop` is the default branch: work goes on a `feature/<name>` branch from `develop`, and its pull request goes into `develop`. Only `release/X.Y.Z` and `hotfix/X.Y.Z` branches reach `main`; each is merged back into `develop`, and a tag `vX.Y.Z` marks each release. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/). Before a pull request: `npm run lint`, `npm run typecheck`, `npm test` and `kbdd check`, which the git hooks also run. A change that a base can feel is written in `CHANGELOG.md` under `## [Unreleased]`, in the form its head describes. [CLAUDE.md](CLAUDE.md) holds the rest of the conventions: it is written for a coding agent, and reads as well for a person.
