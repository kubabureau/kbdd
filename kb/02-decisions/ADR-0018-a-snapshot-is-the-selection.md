---
type: adr
id: ADR-0018
status: accepted
updated: 2026-12-21
---

# ADR-0018 — A snapshot is the selection, built on an action

## Context

A base page embeds the text of every note it shows ([ADR-0017](ADR-0017-the-page-is-planes.md)). That makes one file enough for a person who has neither the tool nor the base. It also raises two questions.

The first is when the file is built. A page of the whole base that every build writes and every `kbdd check` compares goes out of step at each edit of any note and at each change of the page's own code. Every base on a machine is then red for a file that nobody opens, and the full text of each base lies on disk a second time.

The second is what the file holds. A page of the whole base sends everything.

## Options considered

**The page as a built artefact, in `build` and `check`.** The argument for it: a page that lies is worse than no page. Not taken: `kbdd check` speaks of a fault in the base ([ADR-0009](ADR-0009-check-reports-the-fault.md)), and a file that nobody reads is not one.

**No page file at all.** Not taken: there is then no way to show a base to a person without the tool.

**The whole base in the file.** Not taken: the size of the base decides what leaves the machine, not the person.

**The selection with everything it links to.** Not taken: the link graph decides for the person. One link to an internal estimate takes the estimate out.

**An exact copy of the sender's positions at each opening.** The simplest. Not taken: a move by the recipient is then lost at the next opening.

**A draft of the recipient's moves for each exported file.** Not taken: a move does not carry to the next snapshot of the same base.

**The server writes the file at a path the person names.** Not taken: the tool writes into its own place and into declared knowledge ([ADR-0001](ADR-0001-a-base-is-a-project.md)), and a path for a snapshot is neither. The server also needs a dialog of its own to choose the path.

**The selection only, built on an action, saved by the browser.** Taken.

## Decision

**`kbdd build` and `kbdd check` neither build nor check a page.** A page file is a view taken on an action. Two actions make one: Export on a served page, and `kbdd spa` on the command line, which writes the whole base into `.kbdd/kb.html` for a test or for a person who needs all of it. The server builds its page from the sources at each request and reads no built file.

**The selection, and only the selection, goes into a snapshot:** the notes selected on the base map, with their full text and what is drawn in them. Links are kept only between selected notes.

**A link to a note that is not exported is visible and leads nowhere.** It is grey, it cannot be pressed, and its hint says that the document is not included in the export. It does not look broken, because it is not: its target stays with the sender. A link into a neighbour looks the same. The snapshot carries no list of what stays behind: that list is what the person chooses not to send.

**The positions are those of the sender's screen at the moment of export**, also for a node that only the algorithm placed. Among fewer nodes, the algorithm places it elsewhere.

**The recipient's moves lie on top, in the recipient's browser.** Three rules set them apart from the map draft ([ADR-0005](ADR-0005-map-layout-in-the-repository.md)), and each one fails if it is taken away:

- only a moved node is kept. A draft that keeps every node freezes everything the recipient ever opens, and the sender's next arrangement shows nowhere;
- a new arrangement from the sender does not drop the moves. For snapshots, another layout in the next file is the ordinary case;
- the key is the name the base declares, or its folder's name when it declares none, in a space of its own, shared by every snapshot of that base.

The button "Layout" drops the moves of the nodes that this snapshot holds and returns the sender's positions. A move made in another snapshot of the base, on a node that this one does not hold, stays: it is not this page's to forget.

**The browser saves the file.** The server builds the page by the rules of the base map and hands it to the page. The person chooses the place in a save dialog where the browser has one, and gets an ordinary download where it has none. A browser gives the dialog only to a page in a secure context. `127.0.0.1` is one; an address on a local network, which `--host` makes the server answer on, is not, and Export is then a download. The default name is `<name>-kbdd.html`, from the name the base declares, or from its folder when it declares none.

**A page says how fresh it is.** Its bar reads "as of" and the newest `updated` date among its notes, so an old file does not pass for a new one.

**A snapshot speaks the interface language the sender reads in.** The recipient keeps no choice for it, so it opens in what it carries.

**A note's base has a name and an address in separate fields.** The name is the declared name of the base: its identity, which a versioned file may hold. The address is the connection word, by which the server knows where a write goes; the server fills it in. A snapshot has no server, so its notes have no address: "a snapshot has nowhere to write" is a property of the data, not a check in the protocol.

**The source is the base map of one base.** An export from the atlas is not defined. The zoom and the pan are not carried: the snapshot opens fitted to its own nodes.

## Consequences

- What leaves the machine is visible before the export: the selection on the screen is the content of the file.
- A change to the page's code makes no base red. `kbdd check` counts the built artefacts of a base without `kb.html`.
- A test that reads a built page builds it first.
- `.kbdd/kb.html` stays ignored by git.
- Two snapshots of one base with different arrangements mix: the moved nodes stand in the old places and the rest in the new. "Layout" takes the mix apart.
- An edit from the atlas does not depend on unique names. The address for a write is always the connection word, and two clones of one project that declare one `name:` are still two addresses.

## What to check

- Whether Safari as an application gives every local file one `localStorage`. The three browser engines do, from any folder of a profile. If Safari gives each file a store of its own, a move survives a second opening of the same file and does not carry to the next snapshot.

## Links

- [Diagrams as data](../00-meta/diagrams-as-data.md) — which file is safe to send
