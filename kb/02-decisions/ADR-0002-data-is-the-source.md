---
type: adr
id: ADR-0002
status: accepted
updated: 2026-12-21
---

# ADR-0002 — `.kbdd/data/` is the source; everything else is built from it

## Context

A diagram that is drawn by hand starts to differ from reality on the day it is drawn. Nobody draws it again, because that work has no immediate reward, and after some months nobody opens it, because everybody knows that it lies. The same holds for every picture or table that repeats something the base already says elsewhere.

A base holds two kinds of things. Some are written: the notes, and the data about what the notes describe. Some are computed from them: a diagram inside a note, a table of numbers, the page that shows the whole base. If a computed thing can be edited directly, the base has two truths, and the next computation decides which one wins.

## Options considered

**Diagrams as pictures, drawn and kept by hand.** Not taken: nothing connects a picture to what it shows, so nothing says when it stops being true.

**The built diagram outside the note, in `.kbdd/`.** The note then stays free of generated text. Not taken: the note loses its diagram on a code host, in an editor and in every markdown viewer, and those are the places where a note is read without the tool.

**An event-sourced base: an append-only stream of records, with the notes built from it.** Not taken: editing a note in an editor stops being an allowed operation, and that way of working is what the base exists for.

**Hand-written sources, with everything built from them and built again at will.** Taken.

## Decision

**`.kbdd/data/` is the source of truth for everything the tool draws and counts.** It holds hand-written YAML: `base.yaml`, what the base declares about itself; `graphs/`, `schema/` and `entities/`, the data under the diagrams ([ADR-0003](ADR-0003-entities-and-relations.md)); `measures/`, the numbers a base computes about its neighbours. It also holds one machine file, the map layout ([ADR-0005](ADR-0005-map-layout-in-the-repository.md)).

**The notes are a source too.** A person writes them, any editor changes them, and git keeps their history.

**Everything else is derived: thrown away and built again.** `kbdd build` writes the generated blocks into the notes. The base page is built from the same sources on each request to the server, or on an action ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)).

**A derived block lies in a fenced zone of the note it belongs to**, between the markers `kbdd:begin` and `kbdd:end` ([ADR-0004](ADR-0004-diagrams-are-mermaid.md)). The note stays an ordinary note in which a person writes prose, and only the fenced zone belongs to the generator. A hand edit inside the zone is overwritten by the next build: a diagram is corrected in the data, never in the picture.

**The generator inserts blocks and creates no notes.** A `target_note` that does not exist is an error, not a reason to create a stub. The note a block is written into meets the same rules as every other write into a note ([ADR-0001](ADR-0001-a-base-is-a-project.md)).

**`kbdd check` compares each built artefact with what its sources give, and exits 1 on drift.** Drift is visible and failing, not quiet ([ADR-0009](ADR-0009-check-reports-the-fault.md)).

## Consequences

- An error in a diagram is cheap: correct the YAML and build again.
- The built blocks are committed with their notes, so a fresh clone is in step: `kbdd check` is green there with no build.
- The fence suits a diagram or a table. It does not suit prose, because a paragraph in the middle of a thought cannot be fenced; the tool generates no prose into a note.
- Data in place of a picture closes one hole: the diagram cannot be corrected around its source. The source itself can still differ from what it describes. A diagram of something outside the base, such as the map of the tool's own modules, needs a check of its own against that thing; [Diagrams as data](../00-meta/diagrams-as-data.md) says how.
- The server holds no truth of its own. It reads and writes the notes and `.kbdd/data/`, and a restart loses nothing of a base.

## Links

- [Diagrams as data](../00-meta/diagrams-as-data.md) — the working cycle: edit the data, build, check
- [Entities and views](../00-meta/entities-and-views.md) — how the data under a diagram is written
