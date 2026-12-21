---
type: adr
id: ADR-0001
status: accepted
updated: 2026-12-21
---

# ADR-0001 — A base is a project: the tool keeps to `.kbdd/` and reads declared knowledge

## Context

kbdd opens projects that are arranged without it: a repository with sources, settings and notes, in an order that is the project's own. Two things in such a project are not the tool's to decide: where files go, and which files are knowledge.

The root of a project belongs to the project. A tool file beside the sources is clutter that the project does not ask for. A tool that reads every markdown file it finds makes notes out of licences, change logs and vendored documents.

The notes stay ordinary markdown files of the project. A person reads them on a code host, edits them in any editor and keeps them in the same git history as the rest of the project. The file tree, the editor and the history exist in other tools, and kbdd does not build them again.

## Options considered

**A list of exclusions.** The tool reads everything except the folders on a list. Not taken: a deny-list in someone else's project is always one folder behind the project. It is complete only until the next folder a person makes, and each new folder becomes knowledge by itself.

**The whole base inside `.kbdd/`, the notes included.** The boundary is clear, and nothing has to be declared. Not taken: the notes go into a hidden folder and stop being a part of the project that is read on a code host and edited in an editor.

**The rule "the tool writes only inside `.kbdd/`", with a list of exceptions.** A generated block lies inside a note, so the rule needs exceptions from its first day. Not taken: a list of exceptions grows, and it says nothing about the next case.

**A second way to recognise a base**, such as "if there is no `.kbdd/`, look here also". Not taken: two ways to recognise one structure are compatibility that nobody decides to build.

**A required vocabulary of note types.** Not taken: a project that has notes before it has kbdd has types of its own, and a required declaration asks the project to be written again for the tool.

**`.kbdd/` for the tool, the notes in the project, the knowledge declared.** Taken.

## Decision

**A base is a project, and a project is a folder that has `.kbdd/` in it.** That is the one test (`isBase` in `shell/paths.ts`).

**`.kbdd/` holds everything the tool makes for itself:** `data/`, the source of truth ([ADR-0002](ADR-0002-data-is-the-source.md)); the map layout ([ADR-0005](ADR-0005-map-layout-in-the-repository.md)); the built page `kb.html`. `.kbdd/` is versioned, because it is not a cache. Only the built page is ignored, by the `.kbdd/.gitignore` that the tool writes when it makes a base.

**Knowledge is declared, not excluded.** `knowledge:` in `.kbdd/data/base.yaml` lists folders and files, as paths from the project's root. The tool reads these as notes, and nothing else in the project. An empty list is an empty base, and that is the correct first state of a project. A path that is absolute, that climbs out with `..`, or that names the whole root is refused: the whole root is the list of exclusions written the other way round. A symbolic link inside declared knowledge that leads out of the base is not followed; `kbdd check` names it with `out`.

**One list answers for reading and for writing.** A path outside declared knowledge is a file of the project, not a note. The page does not show it as a note, the MCP tool `note` does not read it, the server's file watcher does not follow it, and no write lands there.

**The tool writes into its own place and into what the project names, and nowhere else.** Its own place is `.kbdd/`. What the project names is its declared knowledge. There the tool is limited: `kbdd build` changes only the generated blocks between markers ([ADR-0004](ADR-0004-diagrams-are-mermaid.md)) and creates no file, and a note is written only when a person or an agent asks to save it.

**The tool does not guess what is knowledge.** Which folders hold notes is a question about what the project's words mean. The tool shows what is on disk, and a person, or the person's agent, declares ([ADR-0013](ADR-0013-memory-for-an-agent-loop.md)).

**With one exception, the tool brings no rule of its own to a project.** The vocabulary of note types is optional, and strictness is something a base opts into. A base that declares `types:` gets a build that fails on a type outside the list, with the note's name: a type changed in silence loses what only that type requires. A base that declares none gets each note's type as it is written. The same scheme holds for what a note must carry ([ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md)).

**One rule is the tool's own, in every base: a link leads somewhere.** `kbdd check` is red for a link to a note that is not there, and a save that writes such a link is refused with `broken-links`. A base does not opt into this rule and cannot opt out. The reason is the form of a link: it is a relative path, so a note that moves breaks every link into it, and that trade is safe only with a check.

**A base may declare its name in `name:`.** A neighbour links to the base by this name ([ADR-0007](ADR-0007-links-across-bases.md)), and it is the word offered when the base is connected. A base that declares no name is called by its folder on its page and in `kbdd check`, and no neighbour can link into it. How the base is addressed on one machine is that machine's answer ([ADR-0006](ADR-0006-one-machine-many-bases.md)).

## Consequences

- One module, `shell/paths.ts`, knows every path the tool uses inside a project. `tests/paths.test.ts` fails when another module writes one, and it asks a build what it touched: "do not litter" is an invariant that a test can fail on, not an intention.
- A write outside `.kbdd/` and outside declared knowledge is refused with `outside-knowledge` before a file changes.
- A new project starts with zero notes, and the list is filled by a person or with the MCP tool `declare`. That is a working state, not a stub.
- The rule is only as strong as the declared list. The list is the project's statement about itself; a line added there to make a build pass is the list of exclusions again.
- A project that has broken links before it has kbdd is red until the links are corrected. This is the one place where the tool asks a project to change.
- The tool reads one layout and has no code that reads a second.

## Links

- [Conventions](../00-meta/conventions.md) — how this base uses the vocabulary and the declared knowledge
