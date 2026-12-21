---
type: adr
id: ADR-0008
status: accepted
updated: 2026-12-21
---

# ADR-0008 — A link nothing can check is not called broken

## Context

A base and its neighbour are separate repositories ([ADR-0007](ADR-0007-links-across-bases.md)). A person clones one of them without the other, and then nothing on that machine can say whether a link into the neighbour lands.

If `kbdd check` prints such a link with the words it uses for a typo in a file name, red means two things: "you wrote a broken link" and "you do not have this project here". The first is a defect. The second is a circumstance. While they look the same, a person either corrects what is not broken or learns not to see red. The second result is worse, and no edit repairs it.

## Options considered

**A soft link, marked by its writer.** The writer marks a link as optional. Not taken, for two reasons. The writer does not know who clones what, and the mark gives up the check for ever and for everybody, also on the machine where both bases lie side by side. And it is the mention-as-text that [ADR-0007](ADR-0007-links-across-bases.md) refuses, handed out one link at a time.

**The neighbour's place in the project's `bases:`.** Not taken: only the connections base knows about the machine ([ADR-0006](ADR-0006-one-machine-many-bases.md)), and a path in a versioned file is red for everybody who clones without that folder.

**No check of links across bases.** The cheapest. Not taken: it is the mention again, for every link.

**Red for a name that nothing answers to.** Silence becomes a shout. Not taken: "this neighbour is not connected here" and "it is connected under a name that does not match" look the same in the data, and the first is a fresh clone on another machine.

**A third answer.** Taken.

## Decision

**Whether a link can be checked is a property of the machine and the moment, not of the link.** When the neighbour is on this machine, the link is checked as a local one. When it is not, there is nothing to check with, and `kbdd check` says so.

**`kbdd check` has a third answer beside green and red: `unchecked`.** It names the note and the target, and it does not raise the exit code. With a raised code, an incomplete clone can never be green.

**A missing neighbour and a broken link are told apart in words.** "Leads nowhere" is only for a link that is checked and not found. For an unchecked link, `kbdd check` on the command line says what the tool knows: nothing is connected under that name, or two bases are, or a connected base cannot be read. The notice at a save and the title in the reader use shorter words: the base is not on this machine.

**Only the prefix of another base gets the third answer.** A link inside its own base is green or red. There is no optional link.

**The reader dims such a link and gives it a title.** The title names the base and the reason, and there are two reasons: the base is not open on the server, or it is not on this machine. The link stays a link and does not become text.

**The same rule holds for a whole base.** A connected base whose folder is not on this disk is `absent`, not red ([ADR-0009](ADR-0009-check-reports-the-fault.md)). A base that is on this disk and cannot be read is a different thing: it is silence, not absence, and it is not green.

## Consequences

- The exit code of `kbdd check` means "nothing bad among what can be checked here", not "everything agrees". The commit hook of a base stands on this meaning.
- Where both bases are connected, nothing changes: a note renamed in one base fails the other. On such a machine the count of `unchecked` is zero. Any other number there means that the registry lacks a base, not that a link is soft.
- Links can rot while `kbdd check` is green on a machine without the neighbour. This is accepted: an incomplete clone is for reading, and the work is done where both bases are.
- The short words are less exact than the tool's knowledge. A neighbour that is on the machine and declares another name reads as "not on this machine" in a save notice and in the reader; only the command line says which of the cases it is.
- A page opened from a file opens no link into a neighbour: it has no server behind it, for the same reason that it cannot write.

## Links

- [ADR-0007](ADR-0007-links-across-bases.md) — the link that is checked when it can be
- [ADR-0009](ADR-0009-check-reports-the-fault.md) — the exit codes and the words for a base
