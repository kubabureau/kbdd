---
type: adr
id: ADR-0007
status: accepted
updated: 2026-12-21
---

# ADR-0007 — A link across bases names the neighbour by its own name

## Context

Notes of one base cite notes of another: a base of documentation shows its model on the examples of a second base, and the second cites decisions of the first as arguments. A link in a base is a relative path to a `.md` file, and a path does not climb above the root of the base. So a link into another base needs a form of its own.

That form is written into versioned notes and a versioned config. Whatever it names must be true on every machine that clones the base.

## Options considered

**A mention, as text.** Nothing has to be built. Not taken: nothing checks the connection. A note renamed in one base does not fail the other, and after half a year nobody knows which mentions still hold.

**A path above the root, such as `../other/contracts/example.md`.** Not taken: the note knows where the neighbour lies on disk. The base is not portable, and a moved folder breaks every link.

**The connection word of this machine as the neighbour's name.** Not taken: a connection word is a statement about a machine, weaker than a path and of the same kind. When a connection is renamed, nothing checks the links into it, and `kbdd check` stays green.

**The connection word in `bases:`, with advice from `kbdd check`** when nothing is connected under that word and a connected base declares it as its name. The advice reads only what is declared and guesses nothing. Not taken as the answer: an unchecked link keeps the exit code at zero ([ADR-0008](ADR-0008-unverifiable-is-not-broken.md)), so this is advice, and advice is passed over.

**A command that renames a connection and corrects every base that names it.** Not taken: to keep its own books, the tool writes source into other repositories, which may be in the middle of someone's work. It also protects only the people who use it: the registry is YAML that a person edits by hand.

**Every note answers to its path.** One rule with no question of uniqueness. Not taken: the keys of every layout file are these names, so a change to paths discards every position that a person placed by hand, in every base, for a collision that most bases do not have. A person also recognises the layout key `working-with-mcp` at a glance, and a path less well.

**`kbdd check` refuses a base in which two notes share a file name.** Not taken: the names are `README.md` and `CLAUDE.md`, which the project does not choose. A refusal that a person cannot act on is a dead end, not strictness.

**An allow-list among the demands of a base, such as `reaches:`**, which names the bases that the selected notes may link into. It answers the opposite need: a base that must keep its notes from linking into another base, as a published base must with a private one. Not taken yet: it needs a new axis in `when` and a new branch in `core/required.ts`, and a base that declares no neighbour has the refusal already, by the rule of the undeclared prefix below. It stays the answer for a base that must declare a neighbour and still keep some of its notes out of it.

**A flag `private: true` in the neighbour's own `base.yaml`.** Not taken: the tool reads the flag only when the neighbour is on the machine. In a clone without the neighbour the flag is absent, and the check is silent exactly where it is needed.

**A common index of the notes of all bases**, to know before a click whether a link lands. Not taken: the price of a miss is a base that opens without the note, and that is cheaper than an index.

**A name in the link, declared by the base, that stands for the name the neighbour declares.** Taken.

## Decision

**A link names a neighbour and a path from the neighbour's root:** `handbook:contracts/example.md`. The note knows a name, not a place.

**A base declares its neighbours in `bases:` of `base.yaml`, as `word: name`.** The left half is the word this base's prose writes. The right half is the `name:` that the neighbour declares for itself: a fact about that base, not about a machine, so it belongs in a versioned file. A path there is refused. A base that declares no `name:` has no name for a neighbour to write, and nothing links into it.

**The registry resolves the name.** It reads what each connected base declares and finds the one that declares this name. One function does it, `neighbourAt` in `shell/read-base.ts`; a second resolver differs from the first in silence. Two connected bases that declare one name resolve to neither: the links stay unchecked, and `kbdd check` says that two bases are connected under that name. There is no guess.

**The name is read before the URL scheme**, because `handbook:` has the form of a scheme. So a base cannot take the name of a scheme: a base called `https` takes every external link of the notes. One list, `SCHEMES` in `core/links.ts`, serves both sides.

**A prefix with the form of a base name that is neither declared nor a scheme is a broken link, not an external one.** It is a renamed base, a typo, or a note that names its own base. Left as an external link, it looks correct and leads nowhere. This rule is also how a base forbids links into another base: it does not declare that base, and every such link is red.

**`kbdd check` checks such a link as it checks a local one**, against the same disk, when the neighbour is on this machine. When it is not, [ADR-0008](ADR-0008-unverifiable-is-not-broken.md) answers.

**The page opens the link when the neighbour is open on the server.** A neighbour is recognised by its root on disk. The payload carries, for each declared neighbour, the address at which it answers. The link loads the neighbour's page with the note in the address, for reading; an edit is an act in the note's own base. A name with no address is a normal state: the base is not open, or the page is opened from a file.

**A name resolves one step.** A neighbour's neighbour has no address from here.

**The link is not an edge of the base map**: the note at the other end is not a node of this map. On the atlas, where the neighbours are drawn, it is an edge.

**A note answers to its file name while that name is unique in the base, and to its path when it is not.** This is computed over the whole list of notes at one time (`namesFor` in `core/spa.ts`): the question has no meaning for one file. Only the notes that collide pay. A note's title does not change, and the atlas qualifies every name with its base.

## Consequences

- A note renamed in one base makes `kbdd check` red in the base that links to it. That is the whole difference from a mention.
- A connection word is local addressing only: a command's argument, `/<word>` on the server, a line in `kbdd bases`. No versioned file names it, so a connection is renamed without danger.
- A base that changes its own `name:` breaks its neighbours' links. This is a base that declares a new identity, in its own repository; each neighbour corrects one line, and its prose stays.
- `kbdd check` prints the declared name of a base, and a command takes that name as its argument: what the tool prints works when it is typed back.
- Resolving a name reads the configs of the connected bases at each request. They are small files, and nothing is cached.
- A person can leave a page through a link in the prose. The open reader does not survive the move, only the address does. An edit that is not saved is lost: the page has no guard before it unloads.

## Links

- [Conventions](../00-meta/conventions.md) — how a note of this base writes a link
- [ADR-0006](ADR-0006-one-machine-many-bases.md) — the registry that resolves a name
