---
type: adr
id: ADR-0005
status: accepted
updated: 2026-12-21
---

# ADR-0005 — The map layout is a machine file in the repository

## Context

A person arranges the base map by hand: nodes are dragged until the map reads well. That arrangement is work, and it is state of the base.

A browser can keep it in `localStorage`. Then it lives outside the source: another machine, another browser or another profile gets the map as the algorithm lays it out. There is no diff and no way back, and clearing the site data removes the work without a word. State that is not in `.kbdd/data/` is the case the tool exists to prevent ([ADR-0002](ADR-0002-data-is-the-source.md)).

## Options considered

**Coordinates in the YAML beside the meaning.** Not taken: a tool that writes positions into a hand-written file rewrites the file whole and loses its comments. The meaning is written by hand; the positions are written by a machine.

**A button that saves the layout.** The file is then as deliberate as a commit, and the browser keeps a draft until the button is pressed. Not taken: a person forgets the button.

**A layout that the built page does not carry.** The build then does not depend on the layout. Not taken: a page that is sent to another person opens as the algorithm lays it out, and the problem is solved only for the person who has the folder.

**A machine file in `.kbdd/data/`, written at each drop of a node and built into the page.** Taken.

## Decision

**`.kbdd/data/map/layout.json` is a machine file that the page writes and the build reads.** A served page of a base writes it each time a dragged node is dropped ([ADR-0015](ADR-0015-rings-typescript-react.md) says why the tool has a server). The build puts it into the payload, so every page of the base opens arranged.

**Three layers are applied, in this order:** the algorithm, then what the repository holds, then the map draft of this browser. Each layer moves only the nodes it knows. A note that is newer than the last arrangement stays where the algorithm puts it.

**The map draft is for a page that cannot write the file:** a page opened from a file, and a page of a base that is connected read-only ([ADR-0012](ADR-0012-read-only-connection.md)). It lives in `localStorage`. It records the committed layout it lies over, and it is dropped when that layout changes. Without this, work left in an old tab overrides the repository for ever, and the map differs from the file for no visible reason.

**A write that fails shows in the status line.** The difference between "kept" and "not kept" is never invisible: nothing is caught in silence, neither a refused write nor a full or blocked `localStorage`.

**The format is in the domain, in `core/planes/map.ts`.** The page writes the file and the build reads it, and two ends that far apart differ in format unless something checks the round trip. `tests/payload.test.ts` gives what the page writes to the parser of the build. The file is sorted by id in codepoint order and rounded to whole pixels, so that one moved node is one changed line on every machine.

**The loader is strict.** Code writes the file, so a file that does not parse is a defect to report, not a reason to fall back to the algorithm. An entry for a note that is not in the base is passed over and kept until the next write.

**The key of a node is the name its note answers to:** the file name while that name is unique in the base, else the path ([ADR-0007](ADR-0007-links-across-bases.md)).

**The atlas has a layout file of its own, `.kbdd/data/map/atlas.json`, in the connections base.** The atlas holds nodes that no single base has. With one file for both views, the first write from the view with fewer nodes loses the positions of the rest.

**On the atlas, a base's notes start from that base's own arrangement, and after that the positions are the atlas's.** The build takes the layout that each base keeps and moves it as one cluster; a base with no arrangement gets a ring. What a person moves on the atlas is written to the atlas's file and lies over that start. On the atlas the view of a note moves, not the note: so a neighbour's note is moved there, though it is not edited there ([ADR-0006](ADR-0006-one-machine-many-bases.md)).

**The button "Layout" in the map's toolbar returns to what the repository holds.** The draft is dropped, and a node that the committed layout does not know goes back to the algorithm. A served page that writes the file has no draft. There the button returns the layout that the page is built with and writes it back: without the write, the map and the file disagree from then on.

## Consequences

- The layout is versioned with the base: its diffs are meaningful, and a clone opens with the same map.
- Meaning and position are apart. The layout is written any number of times and never touches a comment in the YAML.
- `kbdd check` does not compare the layout with anything: it is a source, not a built artefact.
- A base with no layout file is a normal state: the page makes the file at the first drop.
- Each drop is a write, so one session of arranging can give many small changes to one file in git. If that becomes noise, the cure is a delay before the write. A button, or a layout outside the repository, is not.

## Links

- [Diagrams as data](../00-meta/diagrams-as-data.md) — the working cycle with the map
- [ADR-0018](ADR-0018-a-snapshot-is-the-selection.md) — what a snapshot does with positions
