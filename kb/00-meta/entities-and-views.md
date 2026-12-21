---
type: meta
updated: 2026-12-21
---

# Entities and views

## Why this on top of notes

A note is a document. An entity is **a thing**: a role, a person, an account, a cash flow. Things have typed attributes and typed relations, and a diagram of things (an org chart, a cash flow) is a query against one graph, not a separate feature.

Without this layer a thematic diagram cannot be derived: a tool that models only documents and their links cannot draw an org chart, because an org chart is not a graph of documents ([ADR-0003](../02-decisions/ADR-0003-entities-and-relations.md)).

## Three files, three roles

```
.kbdd/data/base.yaml                what the project says about itself: its name, the paths that hold knowledge, the note types
.kbdd/data/schema/<domain>.yaml     vocabulary: what entity types exist and what is legal
.kbdd/data/entities/<domain>.yaml   the things themselves + the views over them
(generated)                         Mermaid blocks in the notes; the base page shows them too
```

Do not confuse the two vocabularies. `.kbdd/data/base.yaml` says what a **note** can be — a document on the base map. `.kbdd/data/schema/` says what an **entity** can be — a thing inside a domain. The first is one per base; of the second there are as many as there are domains.

The schema is **declared**, not inferred from the data. Validation is the only thing between this layer and a heap of YAML, and validation needs a contract. The schema is also the place where a domain declares its vocabulary, so the core knows nothing about that domain.

## Schema

```yaml
id: org
title: Organisation

entities:
  person:
    label: People
  role:
    label: Roles
    color: "4"
    attributes:
      load: {type: enum, values: [permanent, episodic, one-off], required: true}
      hours_month: {type: number}
  vendor:
    label: Vendors

relations:
  fills: {label: fills, from: person, to: role}
  pays:
    label: pays
    from: person
    to: vendor
    attributes:                     # relations have attributes too
      rate: {type: number}
      basis: {type: enum, values: [per hour, per volume]}
```

Attribute types: `text`, `number`, `enum`, `date`, `money`, `ref`, `note`. The set is small and closed on purpose: each type has its own validation. `date` is checked as `YYYY-MM-DD`, `money` as `120000 EUR` or `120000 EUR / month`, and a `ref` must name an entity of the same domain. A `note` must name a note of the base, by its path from the base's root, as an entity's own `note:` must; a path that names no note fails the build.

A relation declares the types of its ends. So "a role reports to a person" fails validation, where an untyped graph draws it without a word.

## Entities and views

```yaml
schema: org

entities:
  - {id: alex, type: person, label: Alex}
  - id: r-sales
    type: role
    label: Sales
    note: roles/sales.md   # the note is a property of the thing, not the thing itself
    load: permanent
  - {id: print-shop, type: vendor, label: Print shop}

relations:
  - {type: fills, from: alex, to: r-sales}
  - {type: pays, from: alex, to: print-shop, rate: 40, basis: per hour}

views:
  - id: org-roles
    title: Who fills the roles
    target_note: team.md
    group_by: type          # or the name of an attribute
    summary_from: load      # what to show as the second line in a node (can be a list)
    edge_label_from: [rate, basis]   # what to append to an edge's label
    entity_types: [person, role, vendor]   # all by default
    relation_types: [fills, pays]          # all by default
    legend: true            # a list of links to notes under the diagram
```

**A view is a query.** Any number of diagrams come out of the same data: one note can hold two views that differ only in filter and grouping. A view is projected to the same graph that a hand-written graph becomes, so the renderers know nothing about entities.

## Provenance

Four fields are reserved on every entity and relation: `state` (`proposed` / `verified` / `disputed` / `stale`), `by` (who entered it), `at` (when), `source` (what it stands on). A domain cannot override these names with attributes of its own.

**What is not verified is visible on the diagram itself.** A statement whose `state` is not `verified` gets a mark in its label: `?` for an estimate (`proposed`), `⚠` for `disputed`, `⌛` for `stale`. A statement that writes no `state` gets no mark. The renderers know nothing about provenance; the mark is added during projection. The rule has one point: a diagram on which a guess and a fact look the same is worse than no diagram. The tool's own domain, the module map, writes no provenance: a test checks each of its claims against the sources.

The tool draws only `state`. `by`, `at` and `source` are reserved before anything writes them: no domain takes the names for attributes of its own, so the first record of who states a thing, when and on what grounds needs no migration ([ADR-0003](../02-decisions/ADR-0003-entities-and-relations.md)).

## How to add a domain

1. `.kbdd/data/schema/<domain>.yaml` — types, attributes, relations.
2. `.kbdd/data/entities/<domain>.yaml` — things, relations, views.
3. Create the note that `target_note` points to, and the notes that entities name in `note:`. A person writes the notes; the generator only inserts a block into them. Each must lie under a path the base declares in `knowledge:`; the build refuses any other target.
4. `kbdd build`

Validation fails aloud and with an address. An unknown type, an undeclared attribute, a value outside the enum, a relation between the wrong types and a missing required field are each an error that names the file and the place: an entity by its id, a relation by its type and its two ends. None is passed over in silence.

## Links

- [Diagrams as data](diagrams-as-data.md) — the layer below: how a source becomes a picture
- [ADR-0003-entities-and-relations](../02-decisions/ADR-0003-entities-and-relations.md) — why the model is this one, and what it leaves out on purpose
- [How the tool is built](architecture.md) — a live example in this base: domain, schema, view and target note, on the modules of the tool itself
