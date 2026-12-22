---
type: meta
updated: 2026-12-22
---

# kbdd — repository context

A tool that keeps notes and their diagrams in agreement with one source of truth. The repository holds two things, and they must not be confused: **the tool's code** — `core/`, `shell/`, `templates/` — and **its own base**, a second corpus, in `kb/`.

The tool is installed as a command, on a machine and not in a project ([ADR-0016](kb/02-decisions/ADR-0016-the-package-carries-the-page-built.md)). Paths to the projects it serves are not here and must not be.

**It serves more than one base.** The corpus comes as an argument, and everything the tool knows about a base is declared in that base's `.kbdd/data/base.yaml`. A constant that knows about a particular base is a defect. Strictness is something a base opts into, not something the tool brings ([ADR-0001](kb/02-decisions/ADR-0001-a-base-is-a-project.md)): if the base has declared its types, a type outside the list fails the build; if it has not, a type is whatever is written.

## The command is the working copy

If `kbdd` was installed with `npm link`, it is a symlink to `shell/kbdd.js` here, not a copy: a launcher in plain JavaScript that checks the node version against `engines` and then loads `shell/cli.ts`, because a node too old to strip types fails on `cli.ts` before a line of it runs. An edit in `core/` or `shell/` changes the command at once and in every project, not after some installation. So something broken here shows up not as red tests here but as a red `kbdd check` in another repository, where nobody touched anything.

The symlink points, by name, to the file named in `bin` of `package.json`. Renaming that file breaks `kbdd` in every project at once, until `npm link` is run here again. The `post-merge` hook says so when a merge changes `bin`.

The package as it is installed without a link is a separate folder: `npm run dist` (`scripts/dist.ts`) builds the node part into JavaScript in `dist/`, builds the pages' scripts into `dist/bundles/` and puts the HTML templates and styles beside them, with its own `package.json`, `README.md`, `CHANGELOG.md`, `LICENSE` and `THIRD-PARTY-NOTICES`. esbuild and React are development dependencies: the package reads its built page and needs no bundler, while the working copy bundles the page from source through `shell/bundler.ts` ([ADR-0016](kb/02-decisions/ADR-0016-the-package-carries-the-page-built.md)). Node does not strip types inside `node_modules`, so without a build the package does not run. The root `bin` is not switched to `dist/` for the package's sake: `npm link` follows it, and every edit would wait for a build. `tests/dist.test.ts` runs the built package from the `node_modules` of a temporary project.

Which bases the tool keeps is known to the connections base in `~/.kbdd/connections` — the only place where absolute paths are allowed ([ADR-0006](kb/02-decisions/ADR-0006-one-machine-many-bases.md)). All three shells can edit this list — the command, the connection screen and the MCP tools — and they share one rule, in `shell/connections.ts`: what it means to connect, on what grounds to refuse and in what order to write. A rule that only the server keeps means that connecting a base needs a browser, and on a machine with no server running, a text editor.

There is no need to ask a person for a path: `bases` names what is connected — with one word in both shells, the command and the MCP tool. It prints three cases: a base with its name and count; one named here and absent from disk (`absent`); and one lying here unreadable (`unreadable`) — the last under the word it is connected by, because that is the word the person will look for it by. It writes nothing and exits 0: it is a listing, not a check. `kbdd bases --json` prints the MCP tool's answer instead, the same text: each base with its word, its declared name, its root, its declared knowledge, the neighbours it declares (`neighbours`, the map of its `bases:`), the language it declares (`language`, `en` when it declares none) and whether it is connected read-only (`read_only`). Both shells take the rows from `listing()` in `shell/connections.ts`, so a hook with no MCP session reads what an agent reads.

## Commands

```bash
kbdd build     # rebuild the base's built artefacts
kbdd check     # exit 1 on drift, a broken link or an unmet required part; 2 when it cannot read
kbdd spa       # the page of the whole base (kb.html); outside build and check
kbdd bases     # what is connected here: name, note count, path; --json for a script
kbdd init      # make a base in an empty folder: [folder] [--name name] [--language tag]
kbdd connect   # name a base on this machine: [folder] [--as name] [--read-only]
kbdd disconnect # remove a line from the registry; nothing changes on disk
kbdd serve     # the app on 127.0.0.1:4321: / — connection, /<base>, /atlas
kbdd mcp       # the same base, for an agent; not started by hand
```

`build` and `check` take `--all`: the same command, given to every connected base instead of one. A quantifier, not another command — the lines are the same ([ADR-0009](kb/02-decisions/ADR-0009-check-reports-the-fault.md)). `kbdd check` prints the fault, not the work done: a green base is one line with counts, and only a red one expands. A reading of the neighbours that is behind them is a notice under the word `stale`, not drift: a neighbour changed and the base did not ([ADR-0024](kb/02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)). The worst exit code met wins: 2 — could not read, 1 — the base is red. `absent` affects nothing.

“Could not read” covers a neighbour too. A link into a base that is on this machine and cannot be parsed is not “absent”: a missing neighbour is an answer, while an unreadable base nearby is silence, and the base that would have declared the name being sought is exactly the one that did not answer. Such a base is printed with the word `unanswered`, counted under the same word and costs 2. Once one base is silent, all unresolved names at once become unsettled — so the marker lines of links still have one form, and the header tells them apart.

The base is the argument after the command: **a path, the word it is connected by here, or the name it declares for itself**; with no argument, the working folder is taken. The disk answers first, so that a word connected earlier does not hide the folder underfoot; the declared name answers last, because `kbdd check` prints exactly that name, and what it prints must work when typed back in. A clash between a local word and another base's declared name is settled in favour of the local one: a person on this machine chose it.

**`disconnect` has the reverse order, and this is not an oversight.** There the question is not “which base did you mean” but “which line in the registry should go”, and a folder of the same name underfoot has nothing to do with that line: with the disk first, `disconnect foo` would disconnect the line that names the folder — silently, and the wrong one. A path and a declared name are still accepted, and one root connected twice is refused rather than guessed.

`serve` takes no base. It has `--host <address>` (answer from outside; there is no password, and the address itself serves as the boundary), `--port` (default 4321; a port in use stops it with one line and 2) and, as the last argument, another registry; a word that names a base connected here is refused. Its own routes `/atlas`, `/bases`, `/events`, `/folders` and `/inside` answer before a base, so `connections.ts` refuses these words as connection words (`ROUTES`), and a test holds the list to the server's routes. A flag belongs to the verbs the table `FLAGS` in `shell/cli.ts` names; on any other verb it is refused.

From the environment: `KBDD_HOME` — where the machine keeps the tool's own things, which the tests substitute; `KBDD_CEILING` — the ceiling of the folder walk; `KBDD_OPENER` — the program that shows a folder; `KBDD_NO_RELOAD=1` — the server does not tell pages to reload, for the tests that are not about reloading; `KBDD_TEST_HOOKS=1` — the page is built with `window.__kbdd`, for the browser tests.

**`npm run` works here, and it is something else.** These are development scripts that call `node shell/cli.ts`; they build this repository's base. A project the tool serves has no `package.json` at all, so an error message that suggests `npm run build` to it is a defect: the advice of `kbdd check` names `kbdd build <name>`.

## Tests

The run and its layers are scripts in `package.json`. From a clean clone: `npm ci && npx playwright install chromium`. Only someone who runs the browser tests needs the second command; the build makes do with the first.

The browser tests read a page through `window.__kbdd`, which is built in only when `KBDD_TEST_HOOKS=1`: `npm run test:e2e` sets it, and a spec run by hand needs it too, for the fixtures and for `playwright test`.

The boundary between the layers is whether a real browser is needed. Label placement relies on measuring text, the marquee and the chips on real mouse events, and neither exists outside a browser. The list of suites is the contents of the folder: an added `*.test.ts` joins the run by itself, and the failure of one does not cancel the rest, because a run that stops at the first failure hides the extent of the breakage.

A temporary folder is taken through `temporary()` from `tests/harness.ts` (in the browser suites, `scratch()` from `tests-e2e/helpers.ts`): both are removed when the process exits. Each unit suite runs with its own `TMPDIR`, and anything left in it fails the suite: manual cleanup leaks, and a leak that nobody counts comes back. The browser layer has no such check — only the cleanup.

The tests own their own machine: `tests-e2e/machine/`, with a registry written by `make-machine.ts`, and `KBDD_HOME` points at it. The folder holds absolute paths of the machine it is made on, so it is generated and git ignores it. A suite leaves the machine as it found it: `tests/harness.ts` restores the registry on exit, and `tests/all.ts` fails a suite after which something in the machine has changed.

Run one suite with `KBDD_HOME=tests-e2e/machine node tests/<suite>.test.ts` (make the machine once with `KBDD_HOME=tests-e2e/machine node tests-e2e/make-machine.ts`). Every test entry point refuses to start without `KBDD_HOME`, or with it on the real `~/.kbdd` (compared as real paths): a suite run by hand without it would connect its temporary bases into the real registry. The guard is `tests/machine-guard.ts`, the first import of every suite, of `tests/all.ts` and of `make-machine.ts`, and Playwright's `globalSetup`; `tests/machine-guard.test.ts` holds that each entry point imports it first. A new test entry point imports it first too.

**Flaky tests here come from load, not chance.** On an idle machine the browser run can be green with a defect in it, and the same defect turns runs red when the cores are busy. So a suspicion is checked by a run in a loop under load, not by a rerun — a rerun goes over a quiet machine and hides exactly what is being sought. `retries` is not set up for the same reason; the argument is written in `playwright.config.ts`.

## Structure

Four Onion rings, and every import arrow points inward ([ADR-0015](kb/02-decisions/ADR-0015-rings-typescript-react.md)): **domain** — `core/`, rules without DOM or files, so esbuild bundles it for the browser and node imports it for the build: one set of rules on both sides, not two implementations that have to match. **infrastructure** — `shell/paths`, `walk`, `assemble`, `bundler`, `rpc`, `atomic`: the outside world, with no knowledge of bases. **application** — `shell/built`, `connections`, `knowledge`, `notes`, `registry`, `read-base`: the use cases. **adapters** — `shell/cli` (with its launcher, `shell/kbdd.js`), `serve` (with `shell/serve/`), `mcp` and the page (`templates/js/`, `templates/page/`, `templates/planes/`, `templates/connection-screen/`); they do not import each other, and the server and the page are each one adapter of several files. Infrastructure sits deeper than the application ring: there are no ports, application code calls files directly, and this is a named incompleteness. A folder is a place, not a ring; a module's ring is written on the module map (`.kbdd/data/entities/kbdd.yaml`), and a new module gets its ring there too. `templates/` is the source of the artefacts, by layer.

There are three shells — CLI, server and MCP — and none of them holds a rule of its own. What they share lives in four modules, and all four are data, with no printing and no exit code: `shell/built.ts` — what a base must be, `shell/connections.ts` — what is connected on this machine and what that changes, `shell/knowledge.ts` — what a base reads as knowledge and what that changes, `shell/notes.ts` — what a note must meet before it is written, for the agent's write and the page's save alike. `connections.ts` and `knowledge.ts` sit side by side rather than in one module: the registry is a file about the machine, the config is the project's statement about itself, and they differ both in owner and in reading rule. Printing is the CLI's business, the list for the agent is MCP's; the answer is one and is computed once. A refusal is raised as an exception: it must stop the write, and what to turn it into — a 400, a line on stderr or an error result of a tool — is the shell's decision.

The tables of modules are in [CONTRIBUTING.md](CONTRIBUTING.md#structure), and the module map is drawn in [how the tool is built](kb/00-meta/architecture.md).

**The page is planes behind one seam** ([ADR-0017](kb/02-decisions/ADR-0017-the-page-is-planes.md)). The only seam between the page and a plane is `host` (`templates/page/host.ts`): the notes, the filter, the events “open” and “show”, `reading` — which note the reader shows — and the status. A plane is not handed all of it, but the type `PlaneHost`, without the page's writers: only the page itself can save a note, set the filter and change the note being read, and a plane that reaches for them does not compile. A plane is `project(payload)` in domain and `mount(el, model, host)`, which returns `Mounted` with a mandatory `unmount`; the contract is `templates/page/plane.ts`.

The React root (`templates/page/root.tsx`) keeps each plane's model for as long as the page lives, mounts the active one and draws the switcher: a plane taken down and shown again gets the same model and can tie its session memory to it. The same root also draws everything around the plane — the bar, the bottom line, the menu, the reader — through portals into the frames of `base.html` (`templates/page/chrome.tsx`), each part behind its own error boundary. The reader's state is the store `templates/page/reader.ts`, next to `host` rather than inside it: tabs are none of a plane's concern; the keys, the history and the map talk to the store, not to the markup. The page writes the DOM outside the island by hand in one place: `templates/page/reader-view.tsx` sets the classes of the reader's frame (`#reader.open`, `body.editing`, `body.place-*`) and `--reader-scale`. The address — `?note=` and `?plane=` — is written by one module, `templates/page/address.ts`.

There are two planes. The map is an instance: its modules in `templates/planes/map/` are free functions over one `MapState`, which `mount` creates together with its markup and its listeners on one `AbortController`; the graph, the layout and the node filter are in `core/planes/map.ts`. A note's surroundings are React with their own root, in `templates/planes/surroundings/`; their rules are in `core/planes/surroundings.ts`. Plane modules are declared on the module map with `plane:`, and `architecture.test.ts` goes red if anything imports into them except the same plane and `templates/page/planes.ts`; `tests/purity.test.ts` goes red if a plane module does or holds anything on import, and it runs TSX through esbuild, because node does not know JSX.

A plane asks `host` for DOM that is not its own (`corner`, `inset`, `inPanel`); the free space next to an open reader is the page's CSS variable `--plane-free-right`. The keyboard belongs to the page (`templates/page/keys.ts`), as do the rules over key presses (`templates/page/guards.ts`): Esc goes along the chain menu → plane → reader, and the plane answers a question rather than listening to keys itself; the plane asked is the one in place at that moment. The same goes for selection: the page refuses it outside its panels, except in a plane that has declared `selectable`.

**The connection screen is two portable parts**: “Bases” and “Add”, in `templates/connection-screen/`, over the stores `roster`, `knowledge`, `folders` and the status line (`status-line.ts`), with one server client, `client.ts`, injected into them. The parts do not know the screen's markup — `screen.tsx` sets it — so moving them into a side panel or onto another page means mounting them somewhere else. The walk takes an answer only to its own latest question, and the knowledge panel closes when its base has left the list.

## What must not break

**A new module is declared on the module map.** `core/`, `shell/` and the page (`templates/js/`, `templates/page/`, `templates/planes/`, `templates/connection-screen/`) are described in `.kbdd/data/entities/kbdd.yaml` together with the import edges, and `architecture.test.ts` checks them against the real `import` statements, including `import "./x.ts"` without names. A missing module and an invented edge both fail: a module map that is merely a subset of the code is the same lie, told quietly. A plane module gets `plane:`; nothing imports into it except the same plane and `templates/page/planes.ts`, and the module itself reaches the page only through the page's services.

**One module writes paths inside a project.** Everything the tool puts into a base is known to `shell/paths.ts`, and `paths.test.ts` fails if anyone else has written a path. A layout written in six files moves in six commits and in between argues with itself.

**A write into a base asks `writable()` first.** A base may be connected read-only on this machine, kept under `read-only:` in the connections base ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)). `writable()` in `shell/registry.ts` is the first call of every use case that writes into a base, and `tests/read-only.test.ts` counts every write call in `shell/`: a new one fails until it is named there with its guard.

**The tool writes into its own place and into declared knowledge, and nowhere else.** Its own place is `.kbdd/`. In declared knowledge it is limited: `kbdd build` changes only the generated blocks between the markers, and a note is written only when a person or an agent asks to save it; the note belongs to the project and lies where it was put. A write outside both is refused with `outside-knowledge` before a file changes ([ADR-0001](kb/02-decisions/ADR-0001-a-base-is-a-project.md)).

**Source and derivative are kept apart.** `.kbdd/data/` is the truth; the rest is built from it and thrown away ([ADR-0002](kb/02-decisions/ADR-0002-data-is-the-source.md)). Do not edit between the markers `kbdd:begin` / `kbdd:end`: the next build overwrites it.

**The build creates no note.** The generator inserts blocks into notes but does not create files. A non-existent `target_note` is an error, not a reason to create a stub.

**The payload's shape is written in one place.** `core/payload.ts` holds the types of what the page receives, and `PAYLOAD_VERSION`; `spa.ts` and `compose.ts` return these types, and a mismatch turns `typecheck` red. A field removed, renamed or changed in meaning — the version goes up; an added field leaves it alone. Read the shape there, not in the build. The payload is internal: one build writes it and the script that reads it, so it is not a contract with clients and not a face of the version, until a plane from outside may read it ([ADR-0021](kb/02-decisions/ADR-0021-versions.md)).

**Node coordinates do not live in YAML.** A map layout arranged by hand is in `.kbdd/data/map/layout.json`, a machine file that the page itself writes when a node is moved ([ADR-0005](kb/02-decisions/ADR-0005-map-layout-in-the-repository.md)).

**All code is TypeScript, in syntax that node can erase** ([ADR-0015](kb/02-decisions/ADR-0015-rings-typescript-react.md)). That is domain (`core/*.ts`), all of `shell/` — infrastructure, application and the node shells — the whole page (`templates/js/`, `templates/page/`, `templates/planes/`, `templates/connection-screen/`, TSX), the tests of both layers and `scripts/`. The only JavaScript in the repository is `eslint.config.js` and the launcher `shell/kbdd.js`, which must parse on a node that strips no types. There is no build step for working: node strips the types itself, so `tsconfig.json` allows only erasable syntax — no `enum`, no `namespace`, no parameter properties in constructors — and imports carry the `.ts` extension. An import of a type alone is `import type`: a plain import of something that does not exist at run time fails when the module loads. `typescript` is pinned to version 6: version 7 is native, without the old JS API, and `typescript-eslint` cannot read it.

**Each ring is checked with what it may touch, and no more.** The check is `npm run typecheck`. The root `tsconfig.json` checks domain alone, and its `lib` holds only ES: a rule that reaches for `process` or `document` goes red here, not on the side where they turn out to be missing. The page is checked by its own `templates/tsconfig.json`, with DOM and JSX, which domain does not have; the shell by its own `shell/tsconfig.json`, with node types pinned to the major version of the lower bound of `engines`; the unit tests by `tests/tsconfig.json`, with node and DOM both, because they query page modules without a browser; the browser tests by `tests-e2e/tsconfig.json`; the repository's own scripts by `scripts/tsconfig.json`, which are on no ring and not on the module map. What the page hands the browser tests in `window.__kbdd` is described in `tests-e2e/window.d.ts` with the page's own types (`Exposed` from `boot.ts`, `MapDebug`, `SurroundingsDebug`): a field that a plane has stopped handing out turns the spec red in `typecheck`, not in the run.

**The application's scripts are plain ES modules, and esbuild bundles them.** The order is declared nowhere; it is derived from the imports, and only the entry point is declared. One flat script goes out: `kb.html` must open from a file, without a server. React goes into it as a separate minified chunk before the page's modules (`shell/bundler.ts`): unminified, it weighs as much as the whole page, and the page's modules stay unminified, because their markers show what got into the artefact. The page's own part ends with the full text of kbdd's `LICENSE`. The chunk keeps React's licence headers and ends with the full licence texts of the packages in it, and the package carries the same texts as `THIRD-PARTY-NOTICES` ([ADR-0023](kb/02-decisions/ADR-0023-mit.md)). The connection screen carries React too; only the local server serves it.

## Language

Everything is written in English: the notes of the base, this file, the README and the other files at the root, code, file names, identifiers, schema fields, commits, and the comments in code and in YAML.

**Strings in code fall into two kinds** ([ADR-0019](kb/02-decisions/ADR-0019-words-and-languages.md)). What goes into an artefact — interface text, section labels — lives in `core/words/`, in English and in Russian, both first-class: a person reads it. What goes to the terminal — CLI messages and errors — is in English, like the code. Data that the CLI prints back stays as it is in the data. Translating a string literal along with the comment next to it is a mistake in both directions.

**To add a word:** put a key in `core/words/en.ts` (the source of the keys) and the same key in `core/words/ru.ts`; use `t('key')` in the page (the host's `t`, or the screen's store's; a React part takes it from `useWords` in `templates/page/words.tsx`, so that it draws again on a switch, and plain DOM code listens to `host.on("lang")`; the interface language a page opens in comes from `startingLang` in `core/words/index.ts`, and nowhere else), or the `sayer` in domain and shell code that writes into a base; in a browser test, use `word('key')` from `tests-e2e/words.ts` and take `test` and `expect` from there too, so that the `en` and `ru` Playwright projects both run the spec. A base declares its base language with `language:` in `base.yaml`: any canonical BCP 47 tag (default `en`). It is `BaseLanguage`, not `Lang`: text written into the base takes `sayer(wordsFor(language))`, the dictionary of the base language or English, not the interface language a person switched to.

**The guards:** the compiler fails when `ru.ts` lacks a key of `en.ts` or has an extra one; ESLint (`no-restricted-syntax` in `templates/**/*.tsx`) fails on JSX text and on `aria-label`, `title`, `placeholder` and `alt` literals; `tests/words.test.ts` scans the code for Cyrillic outside `core/words/ru.ts`; `no-restricted-imports` keeps browser specs from taking `test` straight from Playwright.

A comment here carries a reason, not a retelling of the code: why the code is so now, not what the line does and not how it came to be so.

**The base is written in English, and a note describes the tool as it is**: in the present tense, with no date in its body, no person and no history ([conventions](kb/00-meta/conventions.md)). The labels that `base.yaml` requires are English: «Closed by», «What to learn». A word of another language stays only where a note quotes data: a field value, a heading, the name of a folder. The words of the repository are in [CONTEXT.md](CONTEXT.md): a new domain word goes there first.

## Expectations for the work

Check before claiming it is done: `kbdd check`, `npm test`, `npm run lint`, `npm run typecheck` — and read the resulting diffs. The git hooks from `.githooks/` (turned on by `npm ci`) run all four, but a hook reads the working tree, not the index: `--no-verify` and a partial commit get past it, so run them by hand anyway. Report the problems found, minor and uncertain ones included, with an estimate of severity.

CI (`.github/workflows/ci.yml`) runs the linter, the typecheck, the unit suites and `kbdd check` on Linux and macOS, on the lowest Node that `engines` allows and on the newest long-term one, for every push and pull request to `develop` and `main`. Its browser job fails the run like the others: the browser tests are sensitive to load, and a shared runner is a busy machine, so a red browser run is a defect to find, not to retry.

**A new rule is confirmed by a mutation.** A green test proves that the code passes the test, not that the rule holds. What proves it is the rule broken in the code, with the test turning red. Mutate one thing at a time, and each form of the rule separately: a general check “the field is filled in” lets through every case where it is filled in wrongly. A surviving mutation means one of two things — the test asks the wrong question, or the rule is superfluous — and both answers are worth knowing.

When you mutate something that goes into the built page, rebuild between mutations: the browser test reads the artefact, not the template, and without a rebuild it goes green on the artefact of the build before.

**Roll back with a copy of the file, not with git.** `git checkout` and `git stash` can eat uncommitted work. Before a mutation, make a copy of the file outside the working tree and restore from it. Give the copy a unique name: with two mutations that share a name, one restores its copy over the finished work of the other.

At the end of a task: a short description of the changes, the trade-offs and the good decisions, plus a checklist for checking it independently.

## The tool's own base

It is in `kb/`, the second corpus of this repository. The entry point is [kb/README.md](kb/README.md), the rules for keeping it are the [conventions](kb/00-meta/conventions.md), and the list of decisions is [decisions](kb/02-decisions/decisions.md).

**A note is written with the MCP shell's `save_note`, not with an editor.** Not for convenience: it refuses **before** the file has changed what the build or `kbdd check` would refuse after — a type outside the vocabulary, a link that leads nowhere, a path outside declared knowledge, a required part that the note lacks — and it rebuilds the base itself. One demand is not refused: a closed note (`superseded` or `resolved`) without «Closed by», or whose closer does not link back, is saved with a notice and is red in `kbdd check`, because the note that closes another can be written later. So read `notices` and `check` in each answer. It writes whole files, and that is the boundary: a new note and a clean rewrite are its job; a targeted edit of one paragraph in a long note is the editor's, followed by a rebuild. In detail: [working-with-mcp](kb/00-meta/working-with-mcp.md).

**This file is the exception.** `CLAUDE.md` is an instruction file of an agent, and the MCP tools refuse to write one ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)). It is edited with an editor, and `kbdd check` then checks its links like any note's.

**An accepted ADR is not edited**: it is replaced by a new one, and the old one gets `superseded`. A number is not reused, so the numbers can have gaps.

## Branches and merges

GitFlow. `develop` is the default branch. Work goes on a `feature/<name>` branch from `develop`, and its PR goes into `develop`. Only `release/X.Y.Z` and `hotfix/X.Y.Z` branches reach `main`. After a release, `main` is merged back into `develop`, so that the tag on the merge commit of `main` is reachable from `develop`. Commit messages follow Conventional Commits.

A release is marked with a tag `vX.Y.Z`. It raises the version in `package.json` and writes its entry in `CHANGELOG.md`, with the section `### Bases` that an installer reads; `tests/changelog.test.ts` holds the form ([ADR-0021](kb/02-decisions/ADR-0021-versions.md)).

A release reaches npm from the built package, not from the root: on the commit the tag `vX.Y.Z` marks, `npm ci`, `npm run dist`, then `npm publish ./dist`. The version on npm is the one the tag names, and `tests/dist.test.ts` holds that the built manifest can be published and carries the root's description, author, repository, homepage, bugs and keywords.

**Work in a worktree if your copy is the live command.** If you installed the tool with `npm link`, your local copy is the `kbdd` command of every base you use, so a branch switch or an unfinished edit in it changes the command everywhere. Start a task's branch with `git worktree add` from `origin/develop`, and move the local copy only forward along `develop`, after merges.
