---
type: adr
id: ADR-0004
status: accepted
updated: 2026-12-21
---

# ADR-0004 — Diagrams are Mermaid, generated into notes between markers

## Context

A diagram is a projection of data ([ADR-0002](ADR-0002-data-is-the-source.md)), and a projection needs a form on disk. That form has two readers. One has the tool: the base page can draw anything from the data. The other has no tool at all: a person who reads the note on a code host, in an editor or in a markdown viewer.

## Options considered

**D2.** Its automatic layout is the best of the text formats, and the language has themes, variables and nesting. Not taken, for two reasons. It needs an installed binary, so a note with a D2 block shows as code wherever the binary is not. And it does not remove the generator: D2 does not become the source of truth, so the YAML still has to be turned into it. It changes the target of the render and leaves the problem of agreement where it is.

**A stored layout for each diagram.** Not taken: a stored position needs an editor in which a person arranges the diagram, and the tool has none for a diagram inside a note. Without one, a layout file is a derived file that nobody opens. Only what a person arranges by hand is kept, and that is the base map ([ADR-0005](ADR-0005-map-layout-in-the-repository.md)).

**The page hands a block to the Mermaid library.** Not taken: the page then carries or fetches the library, and the diagram is a pasted picture whose nodes open nothing.

**Mermaid in the note; the page draws the same data itself.** Taken.

## Decision

**A renderer is a backend that can be exchanged, and Mermaid is the one the tool has.** A graph, hand-written or projected from an entity view ([ADR-0003](ADR-0003-entities-and-relations.md)), becomes a Mermaid flowchart in `core/mermaid.ts`. Code hosts and most markdown viewers draw a Mermaid fence without any plugin.

**`kbdd build` writes the block into the note that the data names in `target_note`**, between two markers:

```
<!-- kbdd:begin id=<id> -->
…
<!-- kbdd:end id=<id> -->
```

The build finds the block by its marker and rewrites only that region. A note that has no such region gets the block at its end. The rule of the markers and of an id is in one module, `core/block.ts`: the build writes the markers, and the page and a snapshot find a block by them. A copy of the pattern on each side would differ on which ids it takes.

**A block carries a legend of links under the fence.** A Mermaid fence is opaque to everything that reads links. Without the legend, a generated diagram connects nothing: the notes it draws have no edge between them on the base map, and `kbdd check` does not see a node that names a note that is not there. The legend states the same nodes as ordinary markdown links, relative to the note the block is in. A hand-written graph always has its legend. An entity view can turn it off with `legend: false`: a second view of the same entities in one note has no need to list them again.

**Inside the page, the reader draws a generated block itself**, from the same data as the Mermaid fence, with layout code of its own (`templates/page/diagram.tsx`): layers from top to bottom, and the nodes of a layer side by side. The block is not shown as code and is not given to a library. A node that names a note opens that note.

**A diagram has no stored layout.** Mermaid and the reader lay it out each time.

## Consequences

- A note stays readable without the tool. The Mermaid fence is the only form of a diagram that a person without kbdd can see, so it stays in the note.
- The page makes no network request to draw a diagram, and it opens from a file ([ADR-0017](ADR-0017-the-page-is-planes.md)).
- Mermaid's automatic layout gets weak from about twenty nodes, and its theming is poor. The limit is accepted: a diagram inside a note is small. When one diagram meets the limit, a second renderer, such as D2, is one more module beside `core/mermaid.ts`; the data and the base do not change.
- The marker is the one place where the tool's name is written into a note and not into code.

## Links

- [Diagrams as data](../00-meta/diagrams-as-data.md) — what a person edits and what is generated
- [Entities and views](../00-meta/entities-and-views.md) — the data a diagram is projected from
