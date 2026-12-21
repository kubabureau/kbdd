---
type: adr
id: ADR-0003
status: accepted
updated: 2026-12-21
---

# ADR-0003 — Entities and relations are the data under the diagrams

## Context

A note is a document. An organisation chart, a list of staff or a flow of money is a graph of things, not of documents: a person, a role, an account, a payment with an amount and a period. A tool that models only documents and their links cannot derive such a diagram, and each thematic diagram becomes a separate feature.

A hand-written graph, with its nodes and edges listed in one YAML file, is enough for one small diagram. It gives no types, so nothing stops an edge that makes no sense, and two diagrams of the same things repeat the things.

## Options considered

**An entity is a note.** Each thing gets a file. Not taken: thirty people on a chart need thirty files, and a thing with no text worth writing, such as an account or a payment, has nowhere to be.

**A schema inferred from the data.** Not taken: validation is the only thing between this layer and a heap of YAML, and validation needs a contract.

**An open set of attribute types.** Not taken: each new type needs its own branch of validation and its own branch of drawing.

**One diagram, one feature.** Not taken: every new diagram then needs new code, where a query over one graph needs none.

**A declared schema, typed entities and relations, and views that are queries.** Taken.

## Decision

**The schema is declared, in `.kbdd/data/schema/<domain>.yaml`.** A domain states there which entity types exist, which attributes each may carry and which relations are legal. The core stays ignorant of the domain's words. Everything that does not fit the schema is refused with the file and the id: an entity of an unknown type, a value outside an enum, a relation between types that the schema does not allow.

**An entity is not a note.** A note can be a property of an entity, in its `note:` field; an entity is never a file.

**A relation declares the types of its ends.** That is what the typing is for: "a role reports to a person" fails the build, where an untyped graph draws it without a word.

**A relation carries attributes as an entity type does.** A payment has a rate, a basis and a term. Modelled as an entity between two parties, it doubles the graph to get round a limit.

**The set of attribute types is small and closed:** `text`, `number`, `enum`, `date`, `money`, `ref`, `note`.

**An entity view is a query.** It names the entity and relation types it shows, what it groups by, and which attributes make the label of a node and of an edge. One set of entities gives any number of diagrams.

**A view is projected to the common `Graph`**, the structure a hand-written graph also becomes. The Mermaid renderer and the page draw both and know nothing about entities. Identical parallel edges become one edge: two relations that differ only in an attribute the view does not show are one arrow.

**Provenance is four reserved fields on every entity and relation:** `state` (`proposed`, `verified`, `disputed` or `stale`), `by`, `at` and `source`. A domain cannot take these names for its own attributes. Provenance is data on the statement, not a reading of `git blame`: git answers who wrote a line, and the question is what a statement rests on.

**What is not verified is marked on the diagram itself:** `?` for `proposed`, `⚠` for `disputed`, `⌛` for `stale`. A diagram on which a guess and a fact look the same is worse than no diagram. The mark is added to the label during projection, so no renderer knows about provenance. A view can group by `state`.

## Consequences

- `kbdd check` and `kbdd build` find contradictions in the model, not only drift in a diagram.
- A domain costs two files, a schema and the entities, and the vocabulary is declared before the data. For one domain this is ceremony; it pays from the second diagram of the same things.
- Typed entities cost one module, `core/entities.ts`, and no change in a renderer.
- Four capabilities are left out on purpose: inheritance of types, cardinality of relations ("a role has one holder"), computed attributes, and relations between domains. Each one is added when its absence gets in the way of real data, not before: a capability designed before its first case is designed blind.

## Links

- [Entities and views](../00-meta/entities-and-views.md) — how to write a schema, entities and a view
- [ADR-0002](ADR-0002-data-is-the-source.md) — where this data lies and what is built from it
- [ADR-0004](ADR-0004-diagrams-are-mermaid.md) — how a view reaches a note
