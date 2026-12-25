---
type: index
updated: 2026-12-22
---

# kbdd — the tool's own base

This base holds the decisions about how the tool is built, the rules by which the base is kept, and the notes on how the tool is used. It is the second corpus of the repository: the code lies one level up, and the notes lie here.

The base is also a working example. It is kept with the tool it describes, and `kbdd check` is green on it.

## What the base reads

The base declares five paths as knowledge in `.kbdd/data/base.yaml`: this folder, and four files at the repository's root. `README.md` says how to install and use the tool. `CONTRIBUTING.md` says how to install it from source, how its code is laid out and which checks a change must pass. `SECURITY.md` says what the tool guards and how to report a vulnerability. `CLAUDE.md` holds the conventions for a change; it is written for a coding agent, and reads as well for a person.

There is one data layer: the module map, `.kbdd/data/entities/kbdd.yaml`, with its vocabulary in `.kbdd/data/schema/kbdd.yaml`. A test checks it against the sources, because an architecture diagram that nobody checks lies. Everything else is notes.

## Entry points

- [Conventions](00-meta/conventions.md) — how the base is kept: types, frontmatter, decisions, links, the glossary rule
- [Decisions](02-decisions/decisions.md) — the ADRs on the tool
- [How the tool is built](00-meta/architecture.md) — the modules and their imports: the module map, drawn
- [Diagrams as data](00-meta/diagrams-as-data.md) — what a person edits, what the build generates, and what `kbdd check` compares
- [Entities and views](00-meta/entities-and-views.md) — typed things and the diagrams drawn over them
- [Working with a base through MCP](00-meta/working-with-mcp.md) — the shell for an agent: what to ask and how to read a refusal
- [The MCP contract](00-meta/mcp-contract.md) — what a client of the shell may rely on
- [Design language](00-meta/design-language.md) — the tokens, the style layers and the principles of the pages

## Structure

```
kb/
  README.md        this note
  00-meta/         the rules of the base, and how the tool is used and built
  02-decisions/    the ADRs, and their index
.kbdd/
  data/base.yaml   what the base declares about itself: name, knowledge, types, required parts
  data/entities/   the module map
  data/schema/     the vocabulary of the module map
  data/map/        the layout of the base map, which the page writes
```

A note is found by a link, not by the number of its folder.

`.kbdd/` lies at the repository's root, because the base is the whole project and not this folder ([ADR-0001](02-decisions/ADR-0001-a-base-is-a-project.md)). `kbdd spa` writes the page of the whole base to `.kbdd/kb.html` on demand, and git ignores that file ([ADR-0018](02-decisions/ADR-0018-a-snapshot-is-the-selection.md)).

## How it is built

The tool takes a base as an argument, so this base is built with the same commands as any other. From the repository's root no argument is needed: the working folder is taken.

```bash
kbdd build    # rebuild the generated block of the module map
kbdd check    # exit 1 on drift, a broken link or an unmet required part; 2 when it cannot read
```

The base declares its name, `kbdd-public`, so a machine that has it connected also takes `kbdd check kbdd-public`.

## What the base requires of a note

The base declares two demands in `required:`, and `kbdd check` holds both ([conventions](00-meta/conventions.md)):

- a note with the status `superseded` or `resolved` has a last section «Closed by» that names the note that closed it, and that note links back;
- an ADR with the status `proposed` has a section «What to learn».

## Links into other bases

This base declares no neighbour: a link into a base it does not declare fails `kbdd check` as broken ([ADR-0007](02-decisions/ADR-0007-links-across-bases.md)). This is a decision of this base, not an omission.
