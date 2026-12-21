---
type: adr
id: ADR-0010
status: accepted
updated: 2026-12-21
---

# ADR-0010 — A base declares what a note must carry

## Context

A base has rules about its own notes: a closed note names what closed it, an open decision lists what must be learned to close it, a decision carries a certain label line. Written as prose in a conventions note, such a rule has no guard. A note breaks it, `kbdd check` stays green, and the only way to learn of it is to notice.

The tool needs no opinion about a base to guard such a rule. It needs a vocabulary in which the base states the rule itself. Strictness is then something the base opts into ([ADR-0001](ADR-0001-a-base-is-a-project.md)).

A client that writes notes into bases must find a required section by its role, "what closes it", in a base of any language. A heading is a person's name for the section, and it follows the base language.

## Options considered

**The label as a declared field of the frontmatter.** The cleanest for a machine. Not taken: a label line often carries a sentence after its value, and a field loses the sentence, which is the most useful part.

**A vocabulary of values, for a status or for a label.** Not taken: prose leaves a schema wherever the schema is smaller than its subject. A status that carries a sentence is a correct status, and a check of conformance accuses it.

**A key of its own for the closing rule, beside the general list.** Not taken: two keys of one form, where the smaller is a special case of the larger, must be kept in agreement by hand.

**A date from which a rule is in force.** Old notes are then exempt. Not taken: a rule that a base does not apply to its own past is a rule nobody believes. The price is accepted: a rule whose past cannot be restored cannot be declared.

**Several headings for one demand.** Not taken: it answers a question nobody asks, whether a note may write one section in more than one way.

**No id; a client reads the order of the demands.** Not taken: the order is not a contract. A person who moves a demand changes what the client finds.

**An id on every name the tool reads.** Not taken: an id earns its place only where a machine name and a person's name differ. A note's path and a status are machine names.

**A list of demands that check presence, with an optional id on a section.** Taken.

## Decision

**A base declares `required:` in `base.yaml`, one demand for each entry:**

```yaml
required:
  - when: {status: [superseded, resolved]}
    section: Closed by
    id: closed-by
    backlink: true
  - when: {type: adr}
    label: Area
  - when: {type: adr, status: [proposed]}
    section: What to learn
    id: what-to-learn
```

**`when` says which notes the demand is about.** `type` and `status` together mean "and"; a key left out means "any"; no `when` means every note. `type` is checked against the declared types, in a base that declares them. `status` is checked against nothing.

**A demand asks for one of two things:** a `section`, which is a heading, or a `label`, which is a list item that starts with the label and a colon. The heading and the label are data, so a base requires them in its own language.

**Presence is checked, never the value.** `- Area: links` meets the demand, and so does `- Area: links and the map, where the two meet`. A label is looked for in the whole body; its place is not checked.

**`backlink: true` asks more of a section:** it names at least one note of the same base, and that note links back. Only a note of the same base closes a note. If a neighbour's note could close it, another base could change this base's decisions.

**A demand refuses before the write, except one with `backlink`.** `save_note` and the page's save refuse a note that lacks a required part, before the file changes. A demand with `backlink` gives a notice after the write: the closing note is written by whoever closes, possibly a later hand, and a refusal there forbids legitimate work. `kbdd check` is red for both.

**`required: []` is a declared emptiness**, "considered, and nothing is required", and a missing key is "nobody asked". The tool treats them alike; the difference is the base's record of its own decision.

**A demand for a section may carry `id`, the section's machine name.** Its form is the form of a base's name: lowercase Latin letters, digits and dashes. One id names one section, and one section has at most one id, so a client that maps one to the other gets one answer. An id on a label is refused, as `backlink` on a label is. The MCP tool `vocabulary` answers the `id` of each demand, `null` where the base declares none.

**An id goes where a machine name and a person's name differ, and nowhere else:** a type (`id` beside `label`) and a required section (`id` beside `section`). Links, anchors and backlinks go by the heading. A note does not carry the id, and `kbdd check` does not read it.

## Consequences

- A declared rule refuses, where a test only reports. For an agent that is the difference between "not allowed" and "too late".
- One module reads the demands, `core/required.ts`, and every shell takes its answer.
- A base that declares nothing hears nothing. The tool does not say that a rule is missing ([ADR-0011](ADR-0011-what-the-tool-may-say.md)).
- A demand declared in a base with old notes makes `kbdd check` red for each note that lacks the part. The debt is paid with the declaration.
- Other forms of demand are not offered: a required field of the frontmatter, a unique value, a complete index. Each one comes with a real case in which its absence breaks a base.
- The page and the connection screen show no demands and no ids.

## Links

- [Conventions](../00-meta/conventions.md) — the demands of this base, and how a note is closed
- [The MCP contract](../00-meta/mcp-contract.md) — what `vocabulary` answers
