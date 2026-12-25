# kbdd

[![CI](https://github.com/kubabureau/kbdd/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/kubabureau/kbdd/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@kubabureau/kbdd?label=npm)](https://www.npmjs.com/package/@kubabureau/kbdd) [![licence](https://img.shields.io/npm/l/@kubabureau/kbdd?label=licence)](LICENSE)

**kbdd checks a folder of markdown notes the way a test suite checks code.** A broken link, a note without a section it must have, or a diagram that differs from its data turns the check red, so the notes that a person and an AI agent work from do not go stale in silence.

![The map of a demo base: fourteen notes joined by their links, and one note open in the reader beside the map](docs/images/map.png)

A **base** is a folder of markdown notes with one file, `.kbdd/data/base.yaml`, that says which files are its notes and what a note must carry. kbdd does three things with a base:

- **`kbdd check` answers whether the base is consistent.** It exits with 1 on a link that leads nowhere, on a note that lacks a part the base requires, and on a diagram that differs from the YAML it is built from. A git hook or a CI job runs it.
- **`kbdd serve` shows every connected base in a browser**: a map of the notes and their links, a reader and a search. `kbdd spa` builds the page of one base as a single HTML file that opens without a server.
- **`kbdd mcp` is an MCP server for an AI agent.** The agent reads the same notes under the same rules, and a write that would break the base is refused before the file changes.

Your notes stay plain markdown files in your own git repository. kbdd has one runtime dependency, has no accounts, sends nothing over the network and calls no AI model.

## See it in a minute

With Node 22.18 or newer:

```bash
npm i -g @kubabureau/kbdd            # the kbdd command
git clone https://github.com/kubabureau/kbdd && cd kbdd
export KBDD_HOME="$(mktemp -d)"      # optional: the trial writes nothing to ~/.kbdd
kbdd connect examples/tool-library
kbdd connect examples/volunteer-handbook
kbdd check tool-library              # prints: ok  tool-library — 14 notes, 1 artefact
kbdd serve                           # then open http://127.0.0.1:4321/atlas
```

The clone is only where the two demo bases lie, in `examples/`: the command comes from npm. The bases are the notes of an invented tool library and the handbook of its volunteers. `/atlas` shows both on one map, and `/tool-library` is one base with its notes.

![The atlas: the two demo bases on one map, each drawn with the notes that link into the other](docs/images/atlas.png)

Then make the check fail. Stop the server, change the address of a link in any note, and run `kbdd check tool-library` again. It names the note and the link, and exits with 1:

```
 DRIFT tool-library — 14 notes, 1 artefact: 1 broken
 DRIFT policies/late-returns.md -> ../decisions/D-003-a-loan-lasts-a-week.md
```

[examples/README.md](examples/README.md) says what else the two demo bases show. [Your first base](#your-first-base) says how to make one of your own.

## Diagrams from data

A diagram that is drawn by hand goes out of date with the first change. In a base, a diagram is data: a YAML file names the nodes and the edges, and `kbdd build` writes the diagram into the note. This is `.kbdd/data/graphs/loan.yaml` of the demo base, shortened:

```yaml
id: loan
title: The life of a loan
target_note: policies/borrowing.md
direction: TD

layers:
  - id: member
    label: The member
    color: '3'
  # … the front desk and the repair bench

nodes:
  - id: book
    label: Book online
    layer: member
    note: decisions/D-005-online-booking.md
  # … seven more nodes

edges:
  - {from: book, to: pickup}
  - {from: book, to: briefing, label: power tool}
  # … eight more edges
```

From the whole file, `kbdd build` writes this Mermaid block into `policies/borrowing.md`, between two markers. GitHub draws it:

```mermaid
flowchart TD
    subgraph member["The member"]
        direction LR
        book["Book online"]
        use["Use for seven days"]
    end
    subgraph desk["The front desk"]
        direction LR
        briefing["Safety briefing, first power tool only"]
        pickup["Pick up"]
        late["Reminder and phone call"]
        return["Return and check"]
        shelf["Back on the shelf"]
    end
    subgraph bench["The repair bench"]
        direction LR
        repair["Repair"]
    end
    book --> pickup
    book -- "power tool" --> briefing
    briefing --> pickup
    pickup --> use
    use --> return
    use -- "day 8" --> late
    late --> return
    return -- "no damage" --> shelf
    return -- "damaged" --> repair
    repair --> shelf
```

`kbdd check` compares the block with the YAML. An edit to one without the other is drift, and the check fails until `kbdd build` runs. In detail: [diagrams as data](kb/00-meta/diagrams-as-data.md) and, for diagrams drawn from typed things and their relations, [entities and views](kb/00-meta/entities-and-views.md).

## What it is not

- **Not an AI tool.** kbdd calls no model and does not reason. Through the MCP server an agent gets evidence and refusals; the agent concludes, and the person decides ([ADR-0013](kb/02-decisions/ADR-0013-memory-for-an-agent-loop.md)).
- **No sync and no cloud.** A base is files in a folder. They travel as the rest of your repository travels, with git; kbdd sends nothing anywhere.
- **No accounts.** The server has no users and no password, and answers only on `127.0.0.1` unless you start it on another address ([Server](#server)).
- **Not a replacement for your editor.** The served page can change the text of a note in a plain text box. The writing stays in the editor you already use.
- **No format of its own for a note.** A link is an ordinary relative markdown link, not a wikilink, and a diagram is a Mermaid block. Without kbdd the notes still read on GitHub and in any editor. The one exception is a link into another base, `name:path.md`, which only kbdd follows.

## Status and platforms

- **Version.** kbdd is at 0.x, and three things that others rely on can still change: what `kbdd check` demands of a base, the commands and flags of the CLI, and the tools of the MCP server. While the version is 0.x, a change that breaks one of them raises the minor number, and every other change raises the patch number, which is how npm reads `^0.8.0`. A change that turns a green base red comes with its migration in the section `### Bases` of [the changelog](CHANGELOG.md) ([ADR-0021](kb/02-decisions/ADR-0021-versions.md)).
- **Node.** 22.18 or newer. An older node stops every command with one line that names the version it needs.
- **Platforms.** kbdd is developed on macOS. For every push and pull request, CI runs the linter, the typecheck, the unit suites and `kbdd check` on macOS and on Linux, each on Node 22.18 and on the newest long-term version. The browser tests run before a push, on the machine of the person who pushes, and in a CI job on Linux. Windows is not tested. The code branches on the platform in one place, the program that shows a folder: `open` on macOS, `explorer` on Windows, `xdg-open` elsewhere.
- **Browsers.** The browser tests run in Chromium.
- **Languages.** The interface speaks English and Russian. A base declares its own language, and its notes can be in any ([Data format](#data-format)).

## Installation

```bash
npm i -g @kubabureau/kbdd
kbdd --version
```

- **Node 22.18 or newer**, with its `npm`. The package needs nothing else, and it installs no package with an install script. Get node from a version manager (such as mise, fnm or nvm) or from <https://nodejs.org>.
- **A global npm prefix you can write to.** A version manager gives you one. Node from the nodejs.org installer puts the prefix in `/usr/local`, which belongs to root, and `npm i -g` then fails with `EACCES`. The standard fix, from npm's own documentation, is a prefix in your home folder: `mkdir ~/.npm-global`, `npm config set prefix ~/.npm-global`, and `~/.npm-global/bin` on your `PATH`. Do not run `npm i -g` with `sudo`.

To change the tool itself, install it from a clone: [CONTRIBUTING.md](CONTRIBUTING.md#install-from-source).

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

`build` and `check` take `--all`: the same command, given to every connected base instead of one ([ADR-0009](kb/02-decisions/ADR-0009-check-reports-the-fault.md)). One command serves every base on the machine, so a new version of the tool can put what is built in every base out of step. The walk over all of them finds this without a visit to each repository:

```bash
kbdd check --all   # 1 if any base is red; 2 if any base cannot be read
kbdd build --all   # rebuild everything connected, without stopping at a failure
```

A link is checked as far as it names: `[x](note.md#heading)` is broken when the note is there and has no such heading, and `kbdd check` says under its lines how many of them lack only the section ([ADR-0025](kb/02-decisions/ADR-0025-a-link-names-its-section.md)).

A base that the registry names but that is not on disk is marked `absent` and does not affect the exit code: on another machine, not everything is connected ([ADR-0008](kb/02-decisions/ADR-0008-unverifiable-is-not-broken.md)).

A reading of the neighbours that is behind them is not drift ([ADR-0024](kb/02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)). A base may hold a measurement, a table of numbers about its neighbours that a build writes into a note; the connections base counts the notes and links of every connected base this way. Such a table changes when a neighbour changes, with no change in the base that holds it. So `kbdd check` names the note with `stale` and the command that refreshes it, `kbdd build <name>`, and it does not affect the exit code. A diagram that differs from the base's own data is drift, as before.

A symbolic link inside declared knowledge that leads out of the base is not followed: `kbdd check` names it with `out` and it does not affect the exit code. What lies behind it is not this base's, and reading it would put another folder's notes into the page, a snapshot and the MCP tools.

For `build`, `check` and `spa`, the base is the argument after the command: **a path, the word it is connected by here, or the name it declares for itself**; with no argument, the working folder is taken. The disk answers first, so that a word connected earlier does not hide the folder underfoot; the declared name answers last, because `kbdd check` prints exactly that name, and what it prints must work when typed back in. A clash between a local word and another base's declared name is settled in favour of the local one: a person on this machine chose it.

```bash
kbdd check ~/notes       # by path
kbdd check my-notes      # by the word it is connected by, or the name it declares
```

### With an AI agent

`kbdd mcp` is an MCP server: it gives an agent the bases connected on this machine, through the same rules as the CLI and the page. The notes of kbdd's own base call it the MCP shell, because it is one of three shells over one set of rules, with the CLI and the server. It is not started by hand but by the client that owns it. For Claude Code:

```bash
claude mcp add kbdd -- kbdd mcp
```

The server speaks over standard input and output, so another MCP client takes the same two words in its own configuration: the command `kbdd` and the argument `mcp`.

How to work with a base through it: [working with MCP](kb/00-meta/working-with-mcp.md). What the tools take and answer, how they refuse, and what may change between versions: [the MCP contract](kb/00-meta/mcp-contract.md).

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

The reader shows the images a note names, `![alt](src)`: from the web, from the note itself (`data:image/`), and from a file of the project, which the server hands the page at `/<name>/file/<path>` and `kb.html` loads from the folder around it ([ADR-0026](kb/02-decisions/ADR-0026-the-reader-shows-images.md)). Any other source shows the image's alt.

By default it answers only on `127.0.0.1`.

The server has no password and no accounts: anything that reaches it can edit notes, connect bases and open folders on this machine. The address itself is the boundary: a private network is a boundary, `0.0.0.0` in a café is not. When it starts on anything other than loopback, the server prints each address it answers on, and that there is no password. It answers to an address or to `localhost`, not to another name, and it refuses a request that a page of another site sends. [SECURITY.md](SECURITY.md) says what else the tool guards and how to report a vulnerability.

Three environment variables change a run: `KBDD_HOME` is where the machine keeps the tool's own things (default `~/.kbdd`); `KBDD_CEILING` is the top folder of the walk on the connection screen (default: the home folder); `KBDD_OPENER` is the program that shows a base's folder.

### Connected bases

The list lives in the connections base, `~/.kbdd/connections` (`$KBDD_HOME/connections` when `KBDD_HOME` is set), the only place where absolute paths are allowed ([ADR-0006](kb/02-decisions/ADR-0006-one-machine-many-bases.md)). It is not a person's project: its contents are statements about pairs of projects, and its `bases:` is the list of what is connected. The tool creates it on the first run that needs it, be it `kbdd serve` or `kbdd connect`, and that run recommends versioning the folder: what lies there is written by hand and kept nowhere else. The tool does not run `git init` itself.

`kbdd bases` lists it for a person; `kbdd bases --json` prints the answer of the MCP tool `bases` for a script, with the neighbours and the language each base declares and the category it is sorted under.

The list is edited in three ways under one rule: `kbdd connect`/`kbdd disconnect`, the connection screen and the MCP tools all call one shared module. What it means to connect, and on what grounds to refuse, is written there once; each of the three decides only how it looks on screen.

A base can be connected read-only: `kbdd connect <folder> --read-only`, the MCP tool `connect` with `read_only: true`, or the connection screen with "read-only" checked beside Connect. The screen marks such a base "read-only" in its list. Every tool reads such a base, and every tool that writes into it refuses with one refusal, `base-read-only`: a note saved by an agent or on the page, knowledge declared, `kbdd build`, `kbdd spa`. `kbdd check` answers for it, and `kbdd build --all` passes it by as `read-only`. When such a base is out of step with its build, `kbdd check` is red, but does not tell you to run `kbdd build`: it says that the base is read-only here and is rebuilt where it is written. The MCP tool `check` says the same with `read_only` in its answer. The mark is a property of the connection on this machine, kept under `read-only:` in the connections base, not in the base's own `base.yaml`: the same base, checked out by its author, stays writable there ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)). To change it, disconnect the base and connect it again, from the command line or the connection screen. The MCP tools do not lift the mark: `disconnect` refuses such a base, and `connect` refuses to connect it again for writing, under any word or path of the same folder.

Many bases can be sorted by hand, under `categories:` in the connections base ([ADR-0027](kb/02-decisions/ADR-0027-a-person-sorts-the-bases.md)):

```yaml
categories:
  tools:
    kite: {public: kite-public, internal: kite-internal}
  personal: [garden, poems]
```

The connection screen then offers a choice of a category, and shows a project as one row with a switch between its bases. The words are yours, and the tool gives them no meaning. `kbdd bases --json` carries them as `category`, `project` and `side`.

Bases link to each other by name, `[contract](neighbour:contracts/example.md)`, where `neighbour` is a word the base declares under `bases:` ([ADR-0007](kb/02-decisions/ADR-0007-links-across-bases.md)), and the name may match nothing on this machine: such a link cannot be verified, but it is not broken ([ADR-0008](kb/02-decisions/ADR-0008-unverifiable-is-not-broken.md)).

## Examples

`examples/` holds two demo bases about an invented neighbourhood tool library: its decisions and policies, and the handbook of its volunteers. They have declared types, links both ways between the two bases, a superseded decision with its «Closed by», and a diagram each. [examples/README.md](examples/README.md) says how to connect and serve them. They are not part of the installed package.

## Data format

`.kbdd/data/` is the base's source of truth; everything else is built from it and thrown away ([ADR-0002](kb/02-decisions/ADR-0002-data-is-the-source.md)). `base.yaml` is what the project says about itself; `schema/<domain>.yaml` is the vocabulary of types, attributes and relations; `entities/<domain>.yaml` holds the things themselves, their relations and the views; `graphs/<name>.yaml` is a graph written by hand; `measures/<name>.yaml` is a reading computed afresh at every build.

**The base language** is `language:` in `base.yaml`: the language the notes are written in, as a BCP 47 tag such as `en`, `ru`, `de` or `pt-BR`; the default is `en` ([ADR-0019](kb/02-decisions/ADR-0019-words-and-languages.md)). Write the tag in its canonical form: `kbdd check` refuses `EN` or `en-us` and names `en` or `en-US`. kbdd has interface words in English and Russian. The base's pages open in the words for the base language: Russian for `ru` and `ru-RU`, English for `en` and for every language that kbdd has no words for, such as `de`. It also sets the language of the text that kbdd writes into the base's files and artefacts: the `base.yaml` of a new base, the comments that kbdd adds to a `base.yaml` when it declares a neighbour or a knowledge path, the `.gitignore` in `.kbdd/`, the readings tables and the layout file header. For a language that kbdd has no words for, this text is English. `kbdd check` says when most notes are in another language than the declared one; it tells only English from Russian, so for another language it says nothing.

**A base that declares no language is an English base.** A base written in Russian that declares none opens in English, and kbdd writes English text into its files. Add `language: ru` to its `base.yaml`.

**The connections base** declares its language in its own `base.yaml` in the same way. The connection screen opens in this language, and the registry's readings are written in it. kbdd makes a new connections base in English; change its `language:` line to change this.

**The switch (EN/RU)** in the bar and on the connection screen changes the interface language: the language that a person sees. The browser keeps the choice per page. The switch does not change the text that kbdd writes into an existing base. One action uses it: a base that you create from the connection screen declares the interface language of the screen at that time as its base language, because to create a base is to declare its language.

A live example is `.kbdd/data/schema/kbdd.yaml` and `entities/kbdd.yaml`: the module map of the tool itself. The required fields of a handwritten graph are `id` and `title`; the optional ones are `target_note`, `direction`, `layers`, `nodes`, `edges`. Validation is strict and fails with a clear message: an unknown layer, a duplicate node id or an edge to a non-existent node is an error, not something silently ignored.

In detail: [diagrams as data](kb/00-meta/diagrams-as-data.md) and [entities and views](kb/00-meta/entities-and-views.md).

## How it is made

kbdd is written with [Claude Code](https://claude.com/claude-code), an AI coding agent, and one person answers for it.

- **The author decides, and the agent writes.** The author decides the architecture, the interfaces, the dependencies and the trade-offs, and reviews every change. The agent writes the code, the tests and the notes.
- **The agent works under written rules.** [CLAUDE.md](CLAUDE.md) holds them, and a person who contributes follows the same file.
- **Each decision is an ADR.** [The decisions](kb/02-decisions/decisions.md) give the context, the options that are not taken and why.
- **A new rule gets a test, and a mutation proves the test.** The rule is broken in the code on purpose, and the test must turn red. A test that stays green asks the wrong question.
- **The architecture is data, and a test checks it.** The module map names every module and every import, and `tests/architecture.test.ts` fails when the map and the code differ ([how the tool is built](kb/00-meta/architecture.md)).
- **The public history starts at version 0.8.0.** The first commit of this repository is that release.

## Security

kbdd runs on your machine with your rights, and its server has no password: [SECURITY.md](SECURITY.md) says what it guards against, what it leaves to you, and how to report a vulnerability in private.

## Contributing

Faults and questions go to the [issues](https://github.com/kubabureau/kbdd/issues). [CONTRIBUTING.md](CONTRIBUTING.md) says how to install the tool from source, how its code is laid out, which checks a change must pass and how the branches flow. The decisions behind the tool, each with the options that were not taken, are in [the tool's own base](kb/README.md): it is kept with kbdd, and `kbdd check` is green on it.

## Licence

kbdd is released under the MIT licence ([ADR-0023](kb/02-decisions/ADR-0023-mit.md)); [LICENSE](LICENSE) holds its text. A built page holds kbdd's own code, so its script carries the full text of `LICENSE`. It also embeds React, so its React chunk ends with the full licence texts of the packages in it: `react`, `react-dom` and `scheduler`. The npm package carries `LICENSE` and, as `THIRD-PARTY-NOTICES`, the same full licence texts of the packages: a page, a snapshot and the package are each a complete copy, and none of them needs a second file.
