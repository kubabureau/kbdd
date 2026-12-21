---
type: adr
id: ADR-0006
status: accepted
updated: 2026-12-21
---

# ADR-0006 — One machine keeps many bases in a connections base

## Context

A person keeps more than one base: a project of their own, the analysis of another system, a base that somebody shares with them. The work on them is one piece of work: connect a base, see where the bases touch, go into one, correct a note, come back.

Two facts belong to no base. The first is where the other bases lie on this disk. A path from one machine in a versioned file is a red `kbdd check` for the next person who clones the repository. The second is a statement about a pair of bases: that they touch, and how. Such a statement belongs to the pair.

A browser page cannot do this work from a file. Two of the three browser engines refuse a page access to a folder, so a page opened from a file cannot write a note back.

## Options considered

**A registry in a file of its own format.** Not taken: a new format, a new place and a new command to edit it, for a list of strings.

**Each base declares all the others, with their places.** Not taken: connecting one project edits every base, a declared neighbour stops meaning "I link there", and a place on one machine gets into a versioned file.

**A server for each base.** Not taken: isolation at the price of a distributed system. A view of several bases makes the processes ask each other for their data, and two processes that watch one disk see each other's writes.

**A native application.** It has an icon and a native folder picker. Not taken: it needs a toolchain, a build for each platform and a signature, and it gives little more than a local server gives.

**An extension of an editor.** The file system and the history are ready. Not taken: the map becomes a view inside someone else's application, and no page remains that can be given to a person without that editor.

**An atlas for each base, or an atlas with no base behind it.** Not taken. The atlas answers one question, what is connected here and where the bases touch, and one screen answers it. Without a base behind it, the notes about pairs have nowhere to be.

**The tool runs `git init` in the machine's place, or says nothing about it.** Neither is taken. To start a repository in a person's home directory decides a question that is theirs. To say nothing takes the choice away: nobody decides about what they do not know.

**One connections base that comes with the tool, one local server, one atlas.** Taken.

## Decision

**The connections base is the registry.** Its `bases:` maps a connection word to an absolute path, and that list is what is connected on this machine. It is the only file in which an absolute path is allowed. To connect is to add a line; a second key, `read-only:`, is [ADR-0012](ADR-0012-read-only-connection.md).

**The connections base comes with the tool and lives in the machine's place**, `~/.kbdd/connections`, or under `KBDD_HOME`. The tool makes it on the first run that needs it. Inside, it is a project like any other, `~/.kbdd/connections/.kbdd/`, so the rule of [ADR-0001](ADR-0001-a-base-is-a-project.md) has no exception. It is not a line of its own list, and it is a base: `kbdd bases` lists it and a sweep checks it.

**It holds what belongs to pairs of bases:** notes about them, written by hand, and measurements, which are numbers computed again into a generated block at each build. There is one connections base, not one for each pair: a note names what it connects through its links. A second one (`kbdd serve <registry>`) is divided from the first by who may read it, never by pair.

**All three shells edit the list through one module, `shell/connections.ts`.** A rule that only the server keeps means that connecting a base needs a browser. The file is edited as text: a line is added, and the comments of the file stay.

**One server holds every open base, and the base is a parameter:** `/<word>` over HTTP, an argument in the CLI and in MCP. The registry is durable; which bases are open is state of the running process. The connections base is always open.

**The application is a page on `127.0.0.1`:** `/` is the connection screen, `/<word>` is a base page, `/atlas` is the atlas. The page has no folder picker, so the server lists folders, one at a time, and never above the ceiling.

**There is one atlas.** It draws the connections base: its own notes, and each connected base collapsed into one node with its boundary notes around it. A neighbour's note is read there, not edited; to edit it, a person dives into its base. An edit always reaches the base the note belongs to. The atlas is a screen of the server, and the tool builds no atlas file: a file has no server behind it, so it cannot write, and a collapsed base in it has no screen to open. A page that is a file is the page of one base or a snapshot ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)).

**The server is local and has no authentication, no accounts and no synchronisation.** `--host` answers on another address, and then the network is the whole boundary. There is no filter by source address: it is weaker than the network and invites trust. A request from a page of another site is refused before it is read, and so is a request to a name that is neither an address nor `localhost`.

**The tool recommends versioning the machine's place and never does it.** The recommendation is information: what lies there is written by hand and kept nowhere else. It is given in the terminal by the run that makes the connections base, and as one line on the connection screen, which says where the registry lies and whether it is under git. The absence of git is not an error, and `kbdd check` does not know about it. The recommendation is about the machine's place only: whether a project is versioned is the person's business.

## Consequences

- A path of this machine cannot get into a versioned file: a path in a project's `bases:` is refused.
- The connection screen, the command line and the MCP tools can do the same things with the list.
- The tool builds no search over the notes of all bases: no index, and no MCP tool that finds a note by its text. The value of a connection between two bases is that it is checked, not that it is found.
- The registry stays a list of paths. It holds no statuses, no tags and no settings of a base, and the application is not an editor: no file tree and no history, which is git's.
- What the machine's place holds is in no project's history. A person who does not version it loses it with the folder.
- The recommendation is prose in code, and prose in code ages. It is kept short for that reason.

## Links

- [ADR-0007](ADR-0007-links-across-bases.md) — how a base names a neighbour without naming a place
- [ADR-0009](ADR-0009-check-reports-the-fault.md) — one question to every connected base
- [ADR-0018](ADR-0018-a-snapshot-is-the-selection.md) — the pages that are files: the page of one base and a snapshot
