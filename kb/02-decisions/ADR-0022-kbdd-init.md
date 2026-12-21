---
type: adr
id: ADR-0022
status: accepted
updated: 2026-12-21
---

# ADR-0022 — `kbdd init` makes a base in an empty folder

## Context

A base is made in three ways: the button "Create a base here" on the connection screen, a `.kbdd/data/base.yaml` written by hand, or a command. The screen needs a running server and a browser. A file written by hand needs an example, and the person must know which keys a base needs.

Making a base is one act in one module: `create` in `shell/connections.ts` writes `.kbdd/data/base.yaml` and `.kbdd/.gitignore`, and then connects the folder. The registry refuses a bad name before anything is written, so a refused name leaves no folder behind.

A new base declares no knowledge ([ADR-0001](ADR-0001-a-base-is-a-project.md)). Which folders of a person's files are knowledge is a choice that a command cannot make.

## Options considered

**No command; the README shows the file to write by hand.** Not taken: a file written by hand has no comments, no declared language and possibly a typo in the one key that matters, and nothing connects it.

**A command that makes a base in any folder that is not a base.** Not taken: a base made over a folder of notes declares no knowledge, so it shows none of the notes, and `kbdd check` is green over notes that it does not read. The connection screen makes that choice in the same place: a person walks to the folder, makes the base and declares its knowledge from the same list.

**A tool `init` in the MCP shell.** Not taken: making a base is making a folder that a person versions.

**A command that makes a base only where there is nothing yet.** Taken.

## Decision

**`kbdd init [folder] [--name name] [--language tag]` makes a base through `create`**, the function behind the screen's Create. With no folder, it takes the working folder. A folder that does not exist is made.

**The tool makes a base and makes no notes.** It writes `base.yaml` and `.gitignore` inside `.kbdd/` and nothing else. A base of these two files builds, and a person writes the first note.

**It refuses three things:** a folder that is a base (`already-a-base`), a path that is not a folder (`not-a-folder`), and a folder that is not empty (`folder-not-empty`). A folder that holds only `.git` and `.DS_Store` is empty: `git init` before `kbdd init` is the order that a person who versions notes takes, and Finder puts its file into every folder it shows. Any other file, hidden or not, belongs to somebody.

**The name** is `--name`, or a name made from the folder as the screen makes it. It is the name the base declares and the word it is connected under.

**The language** is `--language`: any tag that `language:` takes ([ADR-0019](ADR-0019-words-and-languages.md)), and `en` when it is not given. The new `base.yaml` declares the tag as given, and its comments are in the words for that language.

**The screen's Create takes a folder with files in it**, because the screen then declares the knowledge of the base.

## Consequences

- The base that `kbdd init` makes has zero notes, and the command says so in its last line, with what to do next. A base with nothing declared is green and empty, and nothing else tells the person why.
- The run that makes the connections base, when `kbdd init` is the first command on a machine, also says the recommendation to version the machine's place ([ADR-0006](ADR-0006-one-machine-many-bases.md)).
- `kbdd connect` of a folder that is not a base can name the command that makes one.

## Links

- [ADR-0001](ADR-0001-a-base-is-a-project.md) — what a base is, and why its knowledge starts empty
