---
type: adr
id: ADR-0015
status: accepted
updated: 2026-12-21
---

# ADR-0015 — Node and TypeScript in four rings, React for the page

## Context

**The model of a base is needed on two sides.** What a note is, how a link resolves, which type is declared: the build and the server ask this, and the page in the browser asks it too. Written in two languages, the model is two implementations with a seam between them, and each seam needs a test that compares the two.

**A page opened from a file cannot do the work.** A page writes to a folder only through the File System Access API. Two of the three browser engines refuse to implement it, so in most browsers such a page writes nothing. Such a page also has no channel to a local process, so it cannot show a base as agents change it.

**The tool is an open project that others extend.** The first priority is module boundaries so clear that work on one module does not touch its neighbours. Agents write much of the code, and a narrow module is context that loads exactly. Extra context is a direct source of mistakes.

**Node runs TypeScript beside the sources with the types stripped, and refuses it inside `node_modules`.**

## Options considered

**The build in one language and the page in another.** Not taken: the seams stay for as long as there are two languages, and a third place that knows the model, such as a server, adds more.

**No server; the page opened from a file is the working form.** Not taken, for the reason in the context.

**Scripts joined in a declared order into one scope.** Not taken: the order is an agreement, not a consequence. A name can be declared two times, a module can write into another module's variable, and nothing shows it.

**A module resolver of the tool's own.** Not taken: it is several hundred lines to understand and test, it reads JavaScript with regular expressions, and it opens no way to a package from npm.

**A full Onion: ports, a container for injection, a repository for each entity.** Not taken: each layer of indirection adds files that an agent reads to understand one call. Context grows.

**JavaScript with types on the contracts only.** Not taken: a large change with no compiler stands on attention, agents write TypeScript with more confidence, and a person who forks the tool expects it.

**A framework only in the plane where it pays.** Not taken: two ways to build interface, with no rule for which one when, confuse an agent, and a tool that keeps gaining panels, forms and tables pays for a component model soon.

**The map in React state.** Not taken: the map is SVG with frequent imperative events, and its labels are placed by measuring text. In React state, each frame of a drag draws the tree again.

**Preact.** The same model at a tenth of the weight. Not taken: agents have far less material on it, and they write its small differences "the React way". It stays a fallback: the code keeps to the React API, and the bundler can put `preact/compat` in its place.

**One language, named rings, TypeScript everywhere, React with the map as an island.** Taken.

## Decision

**The tool is written for Node, and the working form is a local server.** The server holds the files, any browser writes through it, and a stream of events tells a page when its base changes on disk. A page opened from a file stays as the form to hand out ([ADR-0017](ADR-0017-the-page-is-planes.md)).

**The rules are written one time.** `core/` has no DOM and no files, so esbuild bundles it for the browser and node imports it for the build: one set of rules on both sides, not two implementations that must agree.

**Four rings, and every import points inward:**

| Ring | What it holds |
|---|---|
| domain | the rules: `core/` |
| infrastructure | the outside world, with no knowledge of bases: paths, the walk over the disk, assembly, framing |
| application | the use cases: data, with no printing and no exit code |
| adapters | the way in for a person and an agent: the CLI, the server, the MCP shell, the page |

A module's ring is written on the module map, not read from its folder, and `tests/architecture.test.ts` checks the map against the real imports. Adapters do not import each other. The three shells hold no rule of their own: a use case answers with data and throws a refusal, and the shell decides what the refusal becomes.

**One shortfall is named: there are no ports.** The application ring calls the file system directly. A port appears when an outside dependency gets a second implementation, not before. No Onion ritual is taken: no container, no interface for its own sake.

**All code is TypeScript, `strict`, in syntax that can be erased:** no `enum`, no `namespace`, no parameter properties, and imports carry the `.ts` extension. Work needs no build step, because node strips the types. `engines` names the node that does this with no flag. One file of the shell is plain JavaScript, the launcher `shell/kbdd.js`: it must parse on an older node to say which version is needed.

**The page is React, and the map is an island.** The page's frame and its planes are TSX. The map keeps positions, drag, zoom and label placement in its own imperative code, outside React state; React knows that it is mounted, that it is taken down, and the events it sends out. New interface is React.

**The page's scripts are ES modules that esbuild bundles into one flat script.** Only the entry is declared; the order comes from the imports. React goes in as a separate minified chunk before the page's modules, which stay unminified: their markers show what is in the page. Styles stay a declared list, because CSS has no imports and the cascade makes order a part of the meaning.

**Four commitments keep the boundaries:** the payload has one typed shape with a version, in `core/payload.ts`; a contract's type lies apart from its implementation, so an agent loads the contract and not the module behind it; the extension point is the plane ([ADR-0017](ADR-0017-the-page-is-planes.md)); a test holds each boundary.

## Consequences

- At run time the tool needs Node and `yaml`. esbuild, React and TypeScript are for development ([ADR-0016](ADR-0016-the-package-carries-the-page-built.md)).
- The installed package cannot run from sources, so it is built ([ADR-0016](ADR-0016-the-package-carries-the-page-built.md)).
- React is the largest fixed cost of a page, and it goes into every page and every snapshot. As a minified chunk of its own it is about a third of its unminified size. In a small base it is a large part of the file; in a large base the text of the notes outweighs it.
- A drag does not render the React root, however large the base. A browser test holds this property on a map of 1300 notes. It prints the time and does not check it, because time varies under load.
- The browser tests check behaviour through the DOM, not the structure of the code. A change of structure that needs a changed expectation is a change of behaviour.
- A folder is a place, not a ring: `shell/` holds three rings. The folders are not moved into rings, because the move changes every import and every path that the tool reads. It is separate work, and it pays only if a folder that does not match its ring misleads the people and agents who work in it.
- `typescript` is pinned to version 6, because `typescript-eslint` does not read the native version 7.

## Links

- [How the tool is built](../00-meta/architecture.md) — the module map, with each module's ring
- [Diagrams as data](../00-meta/diagrams-as-data.md) — why a diagram of code needs a check
