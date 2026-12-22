---
type: meta
updated: 2026-12-22
---

# Diagrams as data

A diagram in a base is not a picture but **a projection of data**. A drawn diagram starts to differ from reality on the day it is drawn, and nobody draws it again, because that work has no immediate reward. So there is one source of truth, a YAML file in `.kbdd/data/`, and every picture is generated from it. The picture cannot be corrected; only the data can ([ADR-0002](../02-decisions/ADR-0002-data-is-the-source.md)).

## What a person edits and what is generated

```
.kbdd/data/graphs/<name>.yaml        a person edits this: a graph written by hand
.kbdd/data/entities/<domain>.yaml    or this: typed things and the views over them
        │
        ├─► kbdd build: a Mermaid block inside a note   (readable without the tool)
        └─► the base page: kbdd serve, or kb.html from kbdd spa   (the map of the whole base, search, reader)
```

**A person edits the data.** A hand-written graph lists its layers, nodes and edges, and names in `target_note` the note that gets the diagram; `examples/tool-library/.kbdd/data/graphs/loan.yaml` is a working sample. Typed things and the views over them are in [entities-and-views](entities-and-views.md).

**`kbdd build` writes the block.** It lies in the note between the markers `kbdd:begin` and `kbdd:end`, and the build rewrites only that region ([ADR-0004](../02-decisions/ADR-0004-diagrams-are-mermaid.md)). A hand edit between the markers is overwritten. The build creates no note: the note that `target_note` names is written by a person first.

**The base page draws the whole base.** Its nodes are all the notes, and its edges are the markdown links between them and the edges of the diagrams. `kbdd build` does not make the page: `kbdd serve` builds it at each request, and `kbdd spa` writes it to a file, `kb.html`, on demand ([ADR-0018](../02-decisions/ADR-0018-a-snapshot-is-the-selection.md)).

**Inside the reader, a generated block is not shown as code and is not given to the Mermaid library.** The reader draws it itself, from the same data. So the page makes no network request, and a diagram inside a note looks like a part of the page, not like a pasted picture. A node that names a note opens that note.

## What moving into data does not cure

Data in place of a picture closes one hole: the diagram cannot be corrected around its source. The source can still differ from what it describes. It then differs in one place and not in three.

Two diagrams show the difference. A hand-written graph of a domain is **its own truth**: the things it lists exist nowhere else, and there is nothing to check it against. The map of the tool's modules is **a claim about the code**, and the truth lies in the sources; the data there can lie with as much confidence as a drawing.

So the second diagram has a check. `tests/architecture.test.ts` reads the real `import` statements and fails when the module map differs from them: a module that is not declared, a forgotten edge, an invented link. A diagram that describes something outside the base needs such a check. Without one, the lie only moves out of the picture and into the YAML. The checked diagram is in [How the tool is built](architecture.md).

## Meaning and map layout are apart

The meaning, what is linked to what, lives in YAML that a person writes and comments. The positions of the nodes of the base map live in a machine file, `.kbdd/data/map/layout.json`, and a served page writes it when a person drops a dragged node ([ADR-0005](../02-decisions/ADR-0005-map-layout-in-the-repository.md)). So the layout is written any number of times and never touches a comment in the YAML: a tool that writes positions into a hand-written file rewrites the file whole and loses its comments.

A diagram inside a note has no stored layout: Mermaid and the reader lay it out each time. Only what a person arranges by hand is kept.

On the base map, Shift and a click toggles a node, Shift and a drag draws a marquee that selects a group, and Cmd+A (Ctrl+A) selects all the nodes that the filter shows. A drag of any selected node moves the whole selection. The page divides the offset on screen by the zoom, so the nodes follow the cursor at any scale. With the reader open, Cmd+A selects the note's text, and in an input field, the field's text.

## Commands

Run them from the root of the base, or give the base as the argument.

```bash
kbdd build    # regenerate everything from .kbdd/data/
kbdd check    # fail if anything is out of step (exit 1)
kbdd serve    # the bases over http; a page is built at each request
```

A base needs no `package.json` and no `node_modules`: the tool is installed one time on the machine, as the `kbdd` command. The base stays a folder of documents: the tool writes into `.kbdd/` and into the declared knowledge, and nowhere else. In the declared knowledge a build changes only the generated blocks between the markers, and a note is written only when a person or an agent asks to save it ([ADR-0001](../02-decisions/ADR-0001-a-base-is-a-project.md)).

## The working cycle

To change the model, edit the YAML and run `kbdd build`. To make the base map readable, move its nodes: the page writes the map layout, and the layout survives a rebuild. A note that the layout does not hold gets a place from the algorithm, and stays there until a person moves it.

## Protection against rot

`kbdd check` compares each built artefact on disk with what the data gives, and exits with code 1 on a mismatch. Drift is then **visible and failing**, not quiet. In a base under git, a pre-commit hook that runs `kbdd check` keeps drift out of the history.

One difference is not drift: a reading of the neighbours that is behind them. A measurement is built from other bases, so its block changes when a neighbour changes and the base does not. `kbdd check` names such a note with `stale` and stays green, and `kbdd build` refreshes it ([ADR-0024](../02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)).

`kbdd check` does not look at `kb.html`. That page embeds the text of every note, so every edit of a note or of the page's own code puts it out of step, and a check of it turns every base on the machine red for a file that nobody opens. The page is built on an action, and its bar names the date of its newest note ([ADR-0018](../02-decisions/ADR-0018-a-snapshot-is-the-selection.md)).

## Git

A base under git commits its notes with the built blocks inside them, so a fresh clone is in step: `kbdd check` is green there with no `kbdd build`. The map layout is versioned: a person makes it by hand, and its diffs have meaning. `kb.html` stays out of the history: one command builds it, it embeds the whole text of the base, and it changes with every edit.

**Keep a base in an ordinary folder, not in a folder that a cloud service synchronises.** Such a service can synchronise `.git` in part and corrupt the repository, and it sends the text of the base to another party's storage.

**`kb.html` is not a file to send:** it holds the whole text of the base. The file to send is a snapshot, which the Export action on a served page makes: only the notes that the person selects go into it ([ADR-0018](../02-decisions/ADR-0018-a-snapshot-is-the-selection.md)).

## Limits

Mermaid's automatic layout gets weak from about twenty nodes. When one diagram meets that limit, a second renderer, such as D2, is one more module beside `core/mermaid.ts`; the data does not change ([ADR-0004](../02-decisions/ADR-0004-diagrams-are-mermaid.md)). The renderer is a backend that can be exchanged.
