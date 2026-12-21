---
type: adr
id: ADR-0017
status: accepted
updated: 2026-12-21
---

# ADR-0017 — The page is one application of planes, and it opens from a file

## Context

A Mermaid diagram inside a note is awkward to read as a view of a whole base: the automatic layout is dense, a node does not open, and there is no search. A person wants the whole base as one map, a search that filters the nodes as they type, and a note that opens in a reader beside the map.

One map is not the only way to look at the same notes. The surroundings of one note, the decisions in order, a table of entities: each is another view of one base. If the page is one map application with shared mutable state, each new view is an edit to the same files, and work on one view touches every other.

A base is also shown to a person who has no tool. Such a person gets a file.

## Options considered

**A ready reader: a static site with a graph view, a hosted publishing service, a self-hosted wiki, an editor's own graph.** Each covers reading a base. Not taken: the tool holds the data and the rules of a link already, so its page is one more renderer of them, and the result must be one file that opens with no server and no network.

**Scripts as a module graph that the browser resolves.** Not taken: the page must open from a file, with no server and no network.

**One map application; each new view added to its state.** Not taken, for the reason in the context.

**The seam as a React context, or as a bus of named events.** Not taken: a plane is not always React, so a context gives two ways to one state; and no compiler checks a string that names an event.

**A store library for the shared state.** Not taken: the shared state is two fields, and the ritual makes an agent load three files for one change. The question comes back when the page gets undo, which needs a history of that state.

**Each plane listens to the keyboard.** Not taken: the order of Esc, which is menu, then plane, then reader, is a rule. With two listeners it rests on the order in which they register.

**Module singletons with an `init()` for the map.** The smaller change. Not taken: state stays hidden in imports, and a map that is mounted a second time does the same work a second time.

**Factories for the map's subsystems, such as `createRender(deps)`, put together in `mount`.** Not taken: on the map almost every subsystem needs almost every other, so `deps` is one bag in five places, and the order of creation in `mount` is a new convention to keep.

**The map hidden, not taken down, when another plane shows.** Not taken: `unmount` is then never shown to work, and a hidden map computes again at every save and every change of the filter.

**A centre and an address parameter of the plane's own, for the surroundings.** Not taken: the address then holds two states with two histories of moves, and `host` learns to hold a plane's state. The centre is the note that the reader shows.

**The surroundings as a graph of one note with rings around it.** Not taken: it is close to the map, and the pull to borrow the map's code breaks the rule that planes do not import each other. The less the second plane is like the first, the more it tests the contract.

**The plane contract as a public extension point.** Not taken yet: a contract derived from one example is wrong. It becomes public when more planes stand behind it.

**Planes behind one seam, in a page built into one file.** Taken.

## Decision

**The base page is the tool's own application:** the base map, a filter over the notes, and a reader that shows a note and, on a served page, saves it.

**The page is one file with one flat script.** `kb.html` opens from a file with no server and makes no network request. The served page is the same page; the server builds its payload at each request.

**A plane is one way the page shows the same notes.** It has two halves: `project(payload)`, a pure function in the domain that makes the plane's model, and `mount(el, model, host)`, which draws into an element the page gives and returns `Mounted`, with a mandatory `unmount`. The contract is `templates/page/plane.ts`. It does not require React: a plane brings its own rendering.

**The only seam between the page and a plane is `host`** (`templates/page/host.ts`): the notes, the filter, the events "open" and "show", the note the reader shows, the status line. `host` is a plain object with typed events.

**A plane gets `PlaneHost`, without the page's writers.** Only the page saves a note, sets the filter and changes the note being read. A plane that reaches for these does not compile.

**The filter belongs to the page and survives a change of plane.** It answers "what am I looking at", not "how is it drawn". The selection belongs to the map: it holds the positions of nodes, and an export takes them ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)).

**The page keeps each plane's model for as long as it lives.** A plane that is taken down and shown again gets the same object, so it can tie its memory of the session to it. Without this, a map taken down goes back to the arrangement of the build and runs its layout again.

**There are two planes.** The base map is an island of imperative code ([ADR-0015](ADR-0015-rings-typescript-react.md)): one state object, `MapState`, which `mount` makes, and free functions over it, each of which narrows the type to the part it touches. One `AbortController` removes every listener. The surroundings of a note are React with a root of their own: three columns, with the notes that link to the centre on one side and the notes it links to on the other.

**The map keeps its camera and its selection in a `WeakMap` keyed by the model.** They are state of the view and have no place in the domain's model, and a plane module holds nothing at import.

**The keyboard belongs to the page.** One handler runs the chain, and a plane answers a question, `escape()` or `selectAll()`. It does not listen to keys itself.

**The reader's state is a store beside `host`, not inside it.** Tabs are none of a plane's concern. One module, `templates/page/address.ts`, writes the address, `?note=` and `?plane=`: a reader that writes `?note=` by itself drops the plane.

**A plane asks `host` for the DOM that is not its own**, and never reaches into the page's frame. A plane that fails to stand says so in its place and in the status line, and the page goes on.

## Consequences

- `MapState` can grow into a bag that every function takes whole. Only the narrowed types hold that back.
- A new plane is a projection, a component and one line of registration. An agent that works on it loads the contract and the plane's own files.
- Tests hold the boundary. A plane module is declared with `plane:` on the module map; `tests/architecture.test.ts` is red when anything imports into it except the same plane and `templates/page/planes.ts`; `tests/purity.test.ts` is red when a plane module does or holds anything at import.
- A page opened from a file is read-only: it has no server to write to. The map keeps a draft in the browser ([ADR-0005](ADR-0005-map-layout-in-the-repository.md)).
- The page embeds the text of every note it shows. `kb.html` of a whole base is not a file to send; a snapshot is ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)).
- The payload is internal: one build writes it and the script that reads it ([ADR-0021](ADR-0021-versions.md)).
- The page is not an editor: it has no collaborative editing, no history of versions and no synchronisation. Git and editors do these.

## Links

- [How the tool is built](../00-meta/architecture.md) — the page's modules on the module map
- [Design language](../00-meta/design-language.md) — the styles of the page
