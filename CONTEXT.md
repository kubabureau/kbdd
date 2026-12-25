# kbdd — glossary

The words this repository uses for its own things, one meaning each. Code, notes and docs take their names from here; a new domain word comes here first.

A term names what the thing is or holds, not the technology behind it. It takes a qualifier only when grep finds its bare word already meaning something else in kbdd's code, in a tool it depends on, or in a base it reads. Inside its own module a name stays short; a name that crosses modules follows this list. The rule and its reasons are in [the conventions](kb/00-meta/conventions.md#the-glossary).

| Term | Meaning |
|---|---|
| base | A project whose notes kbdd reads: a folder with `.kbdd/data/base.yaml` in it (ADR-0001). |
| note | One markdown file of a base. |
| declared knowledge | The files a base declares as its notes in `knowledge:`; everything else in the folder is not read. Not "knowledge base": the thing that holds notes is a base. |
| file of the project | A file in the base's folder outside its declared knowledge. A note may link to one: the link is valid, and the reader shows it as a file, not as a note or a broken link. |
| declare | To state something in `base.yaml` rather than leave the tool to infer it: types, required parts, declared knowledge, neighbours. |
| neighbour | Another base that this base names in `bases:`, so that a note can link into it as `name:path.md`. |
| own base | The base a page belongs to. In the atlas it is the one in the middle, with its neighbours drawn around it; a note the page saves goes to it, unless the note is a neighbour's. |
| connection | A base registered on this machine under a name, with its path. |
| connection word | The word a base is connected under on this machine: the key of its line in the registry's `bases:`, and its address on the server, `/<word>`. Not the name the base declares; the two may differ, and a neighbour is linked by the declared name (ADR-0007). In code, a connection's `name`, `registryName()` and `connectedAs`. |
| machine's place | The folder where the tool keeps this machine's own things: `~/.kbdd`, or `KBDD_HOME` when it is set. It holds the connections base (ADR-0006). In code, `MACHINE`. |
| absent base | A connected base whose folder is not on this disk. A circumstance, not a fault: `kbdd check` and `kbdd bases` mark it `absent`, the MCP answer carries `absent: true`, and it costs no exit code (ADR-0008, ADR-0009). |
| unreadable base | A connected base that is on this disk and cannot be read. The CLI marks it `unreadable` and the MCP answer carries why in `error`; it costs exit code 2 (ADR-0009). |
| unanswered base | A base that is read, but some of whose links cannot be told, because another connected base is unreadable. `kbdd check` marks it `unanswered` and counts it apart from ok and red; it costs exit code 2 (ADR-0009). `silent` in code. |
| sweep | The same question asked of every connected base: `--all` of `build` and `check`, and the MCP `check` with no base (ADR-0009). Each base answers, or is absent, or is unreadable. `sweep` in `shell/built.ts`. |
| connections base | The one base that knows where every connected base lies on this machine (`~/.kbdd/connections`); also called the registry (ADR-0006). |
| read-only connection | A connection that the connections base lists under `read-only:`. Every tool reads the base; every tool that writes into it refuses with `base-read-only`. A property of this machine, not of the base: the same base checked out elsewhere stays writable (ADR-0012). Bare "read-only" is also a page opened from a file, which has no server to write to. |
| category | A person's word for a group of bases on this machine, such as tools or work, kept under `categories:` in the connections base. In a category a **project** holds one or more bases, and a **side** is the word for one of them among the others. A way to look at the list: nothing resolves, checks or writes by it (ADR-0027). |
| connection screen | The server's front page, at `/`: the bases connected on this machine, and the way to add one. |
| roster | What the server tells the connection screen about the bases: each connection with whether it is open, its count of notes and its read-only mark, how the registry sorts them (`filed`), and the paths the screen writes from (`Roster` in `core/connection-screen.ts`). |
| open base | A base the server holds open and serves at `/<word>`. Which bases are open is state of the running server, not of the disk; the connections base is always open (ADR-0006). In code, `open`. |
| walk | The folder listing the server gives the connection screen, one folder at a time, to choose a folder to connect or to declare as knowledge (`folders` and `within` in `shell/walk.ts`). The page has no folder picker (ADR-0006). |
| ceiling | The top folder of the walk: `KBDD_CEILING`, else the home directory. The walk goes no higher, and the server connects or makes no base above it. Not the home directory the screen writes `~` for. |
| atlas | The drawn graph of the connections base: one base with its neighbours drawn around it, each neighbour collapsed to its boundary notes. |
| collapsed base | A neighbour on the atlas, drawn as one node with its boundary notes around it. Pressing it dives into the base. |
| dive | Going from the atlas into a base: the base's page, opened on a note (`templates/js/dive.ts`, ADR-0006). |
| own address | The connection word of the own base, where an atlas sends its writes: `ownAddress` in the payload (ADR-0018). |
| boundary note | A note that links into another base. |
| base map | The drawn graph of one base: nodes are notes, edges are links. The interface calls it «Map», and its plane id is `map`. |
| module map | The map of kbdd's own modules and their imports, `.kbdd/data/entities/kbdd.yaml`, drawn in `kb/00-meta/architecture.md`; `tests/architecture.test.ts` checks it against the code. A term for kbdd's developers. |
| map layout | Where the nodes of a base map stand, kept in the repository in the layout file (ADR-0005). Bare "layout" is also CSS layout and the automatic layout of a graph. |
| map draft | The arrangement of a base map that a browser keeps in localStorage, for a page that cannot write the layout file, and the moves a person makes over a snapshot. Laid over the map layout, and never written into the base (`templates/planes/map/drafts.ts`). |
| plane | One way the page shows the same notes: the base map, the surroundings. The filter belongs to the page and survives a change of plane. |
| surroundings | The plane of one note: the note in the middle, the notes that link to it on one side, the notes it links to on the other. |
| base page | The page that shows one base: the built `kb.html` or the served one. |
| payload | The data a base page is built from: its notes, groups, map layout and the rest, typed in `core/payload.ts` with `PAYLOAD_VERSION`. Internal: one build writes the payload and the script that reads it (ADR-0021). |
| host | The one seam between the page and a plane (`templates/page/host.ts`): the notes, the filter, the events «open» and «show», the note being read, the status. A plane gets `PlaneHost`, without the page's writers. Not a network host. |
| island | A plane that is not React and keeps its state out of React: the map, mounted into the page's React root (ADR-0015). |
| reader | The panel of a page that shows one note: its tabs, its text, its source. Not the page, the person or a program that reads a file. |
| person | The human who reads a page and acts in it. What the page keeps in the browser — the interface language, the text size, where the reader stands — is the person's choice. |
| shell | One of the three ways into the tool: the CLI, the server (`kbdd serve`) and the MCP shell (`kbdd mcp`). A shell holds no rule of its own. The MCP shell is what an MCP client calls an MCP server: the README says "MCP server" to a person who uses the tool, and the base and the code say "MCP shell". Not the command-line shell a person types in. |
| client | A program that consumes what kbdd gives out: an agent over MCP, a script over the CLI, a page that reads a payload it was not built with. |
| hand | Whose act a change is: a person's, from the command line, a page or the connection screen, or an agent's, through the MCP tools. A few acts are refused to an agent's hand: lifting a read-only mark, and declaring or writing a hidden path or an instruction file of an agent (ADR-0012). `Hand` in `core/base.ts`. |
| instruction file of an agent | A file an agent reads as its own instructions when it opens a project, such as `CLAUDE.md` or `AGENTS.md`; the list is `AGENT_INSTRUCTIONS` in `core/base.ts` (ADR-0012). |
| artefact | A page the tool builds from a base: `kb.html` and a snapshot, and no other. The atlas is a screen of the server, not an artefact. |
| built artefact | A file that `build` writes into a base and `kbdd check` compares with what it is built from: a note into which the build writes a generated block. The word says "built" so that it is not taken for a page. |
| served | Opened from the tool's server (`kbdd serve`) rather than from a file. A served page can write to its base through the server (`templates/js/server.ts`); a page opened from a file has nowhere to write. |
| snapshot | A self-contained page of the notes a person selected, built by the Export action on a served page (ADR-0018). A page opened from a file is not a snapshot unless Export made it. |
| design token | A custom property in `templates/styles/tokens.css`, the one file that holds the values of the pages. `core/tokens.ts` reads the tokens, and `tests/tokens.test.ts` audits them. |
| `kbdd check` | The command that says whether a base is consistent: links lead somewhere, notes carry what the base requires, built artefacts are in sync. The term is the command's whole name: bare "check" is also the typecheck and checking in general. The CLI verb and the MCP tool keep the name `check`. |
| broken | A link that `kbdd check` could verify and that leads nowhere: to no file, or to a section its note does not have (ADR-0025). |
| place | What a heading is as the target of a link: the id the reader gives it, from its text or from the id it writes for itself as `{#id}`. The section a link names after `#` is looked for among the places of the note (ADR-0025). Not the "machine's place", which is a folder. |
| image | What a note shows with `![alt](src)`: loaded from the web, from the note itself or from a file of the project. Not a link: no edge on the map, and nothing for `kbdd check` to verify (ADR-0026). |
| unchecked | A link into a neighbour whose name no base connected here declares; `kbdd check` cannot verify it, marks it `unchecked`, and does not fail on it (ADR-0008). |
| drift | A difference between a built artefact and the files of its own base that it is built from. A stale reading is not drift. |
| required part | What a base demands a note of a given type or status carry: a section or a label, declared under `required:` of `base.yaml` (ADR-0010). Bare "required" is also a required argument or field. |
| section id | The machine name of a required section, declared as `id` beside `section:` under `required:`; a client finds the section by it in a base of any language. Links and anchors still go by the heading (ADR-0010). |
| closer | The note named under «Closed by» in a superseded or resolved note. |
| entity | A typed thing with attributes and relations, declared in `.kbdd/data/entities/` against the base's schema (ADR-0003). |
| entity view | A query over entities that draws a diagram, declared under `views:` of an entities file (ADR-0003). Bare "view" is also a React part (`*-view.tsx`) and the map's camera; a way the page shows a base is a page or a plane. |
| measurement | A number a base computes about its neighbours, declared in `.kbdd/data/measures/` and written into a generated block of a note at each build (`core/measures.ts`). |
| stale reading | A measurement's block in a note that holds what the neighbours gave at the last build and no longer give: a neighbour changed, and the base did not. `kbdd check` names the note under `stale` as a notice and does not fail on it; `kbdd build` refreshes it (ADR-0024). Bare "stale" is also a provenance state, and bare "reading" is also the note the reader shows. |
| provenance | How sure a statement is: verified, proposed, disputed or stale. |
| base language | The language a base is written in, declared in `language:` of `base.yaml` as a canonical BCP 47 tag such as `en`, `ru` or `de` (default `en`). It declares the base in full: the language of its notes, and of the text the tool writes into the base. It may be a language the tool has no words for; the tool then writes and opens the page in English (ADR-0019). `kbdd check` gives a notice when most of the notes are in another one, for English and Russian only. In code, `BaseLanguage`. |
| interface language | The language a page speaks now: one of the dictionaries. It starts from the person's kept choice for that page, else from the words for the base language (`wordsFor`: its dictionary, else English), and the switch (EN/RU) changes it; it never changes what the tool writes into a base. In code, `Lang`, `lang()` and the language store are the interface language. |
| words, dictionary | The interface's text in `core/words/`: `en.ts` holds the keys, `ru.ts` is checked against them; `t()` and `sayer` turn a key into a word (ADR-0019). |
| demo base | One of the two bases in `examples/`, about an invented tool library and its volunteer handbook: written for a person who has not used kbdd, not for a test. `tests/examples.test.ts` only keeps `kbdd check` green on them. Not part of the installed package. |
