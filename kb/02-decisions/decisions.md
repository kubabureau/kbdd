---
type: index
updated: 2026-12-22
---

# Decisions on the tool

An ADR records one choice in how the tool is built: the context, the options that are not taken and why, the decision, and what follows from it. It is there so that the grounds of a choice can be read, and compared with the present, without arguing the choice again.

| ADR | Subject | Status |
|---|---|---|
| [ADR-0001](ADR-0001-a-base-is-a-project.md) | A base is a project: the tool keeps to `.kbdd/` and reads declared knowledge | accepted |
| [ADR-0002](ADR-0002-data-is-the-source.md) | `.kbdd/data/` is the source; everything else is built from it | accepted |
| [ADR-0003](ADR-0003-entities-and-relations.md) | Entities and relations are the data under the diagrams | accepted |
| [ADR-0004](ADR-0004-diagrams-are-mermaid.md) | Diagrams are Mermaid, generated into notes between markers | accepted |
| [ADR-0005](ADR-0005-map-layout-in-the-repository.md) | The map layout is a machine file in the repository | accepted |
| [ADR-0006](ADR-0006-one-machine-many-bases.md) | One machine keeps many bases in a connections base | accepted |
| [ADR-0007](ADR-0007-links-across-bases.md) | A link across bases names the neighbour by its own name | accepted |
| [ADR-0008](ADR-0008-unverifiable-is-not-broken.md) | A link nothing can check is not called broken | accepted |
| [ADR-0009](ADR-0009-check-reports-the-fault.md) | `check` reports the fault and answers for every base | accepted |
| [ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md) | A base declares what a note must carry | accepted |
| [ADR-0011](ADR-0011-what-the-tool-may-say.md) | The tool says nothing about a base beyond what it can count | accepted |
| [ADR-0012](ADR-0012-read-only-connection.md) | A base can be connected read-only, and only a person lifts the mark | accepted |
| [ADR-0013](ADR-0013-memory-for-an-agent-loop.md) | kbdd is memory for someone else's agent loop, through an MCP shell | accepted |
| [ADR-0014](ADR-0014-mcp-by-hand.md) | The MCP protocol is written by hand | accepted |
| [ADR-0015](ADR-0015-rings-typescript-react.md) | Node and TypeScript in four rings, React for the page | accepted |
| [ADR-0016](ADR-0016-the-package-carries-the-page-built.md) | The package carries the page already built | accepted |
| [ADR-0017](ADR-0017-the-page-is-planes.md) | The page is one application of planes, and it opens from a file | accepted |
| [ADR-0018](ADR-0018-a-snapshot-is-the-selection.md) | A snapshot is the selection, built on an action | accepted |
| [ADR-0019](ADR-0019-words-and-languages.md) | The interface speaks English and Russian; a base declares any language | accepted |
| [ADR-0020](ADR-0020-server-statuses.md) | The server answers with the status that fits the refusal | accepted |
| [ADR-0021](ADR-0021-versions.md) | Versions follow what a base, a client and a script rely on | accepted |
| [ADR-0022](ADR-0022-kbdd-init.md) | `kbdd init` makes a base in an empty folder | accepted |
| [ADR-0023](ADR-0023-mit.md) | kbdd is released under MIT | accepted |
| [ADR-0024](ADR-0024-a-stale-reading-is-not-drift.md) | A stale reading of the neighbours is not drift | accepted |
| [ADR-0025](ADR-0025-a-link-names-its-section.md) | A link names its section, and the check follows it there | accepted |
| [ADR-0026](ADR-0026-the-reader-shows-images.md) | The reader shows the images a note names | accepted |
| [ADR-0027](ADR-0027-a-person-sorts-the-bases.md) | A person sorts the bases of a machine in the connections base | accepted |

## Rules

An accepted ADR is not edited. A newer ADR supersedes it: the older one gets `status: superseded` and a last section «Closed by» that names the ADR that takes its place, and that ADR links back. `kbdd check` holds both ([conventions](../00-meta/conventions.md)).

A number is not reused. An ADR is addressed by its number, and two ADRs with one number make that address useless.

An ADR that is still open has `status: proposed` and a section «What to learn»: a list of what must be learned to close it, not a list of thoughts.
