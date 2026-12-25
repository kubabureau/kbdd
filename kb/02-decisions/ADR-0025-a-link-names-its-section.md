---
type: adr
id: ADR-0025
status: accepted
updated: 2026-12-22
---

# ADR-0025 — A link names its section, and the check follows it there

## Context

A link can name a section of a note: `[x](note.md#heading)`, or `[x](#heading)` for a section of the note that holds the link. The reader opens the note and brings the heading into view. It finds the heading by one rule, `slug` in `core/markdown.ts`: the text of the heading in lower case, each space a `-`, punctuation dropped. A second heading with the same text gets `-1`.

`kbdd check` reads such a link as far as the note. It asks whether the file is there, and it does not ask about the section. When a heading is renamed or removed, each link to it still opens the note, at its top. Nothing is red, and the person who follows the link does not get the place that the link names. The check exists because a relative link breaks in silence when a note moves; a renamed heading is the same fault in small.

A corpus that was written for another tool names sections in two more ways. A heading can write an id of its own, `### Title {#id}`: Pandoc, kramdown and MkDocs read this form. A note can also hold an HTML anchor, `<a name="id">`. The reader shows both as text, so a link to such an id finds nothing on the page.

## Options considered

**The check stops at the note.** Not taken: a link that names a section and does not lead to it leads somewhere other than it says, and nothing reports it.

**A missing section is a notice, not a fault.** This is the rule for a stale reading ([ADR-0024](ADR-0024-a-stale-reading-is-not-drift.md)) and for a link that nothing can check ([ADR-0008](ADR-0008-unverifiable-is-not-broken.md)). Not taken: no edit of the base causes or cures those two states. A missing section has its cause and its cure in the base: the link, or the heading.

**The check reads the headings with a rule of its own.** Not taken: which line is a heading depends on the fences, the comments, the quotes and the lists around it. Two readers of that structure disagree in time, and then the check calls a section missing that the reader finds.

**A missing section is a broken link, and the reader's own walk finds the sections.** Taken.

## Decision

**A link that names a section is a broken link when the note it leads to has no such section.** The rule holds for a link to another note of the base and for a link to the note itself. `kbdd check` is red for it, with exit code 1 ([ADR-0009](ADR-0009-check-reports-the-fault.md)).

**The sections of a note are the places its headings have in the reader.** `places` in `core/markdown.ts` runs the walk that draws the note, with a world that knows nothing, and keeps the ids that the headings get. The link's fragment is read by `sectionOf`, the rule the reader reads it by. So the check and the reader cannot disagree: a section is missing for one exactly when the other does not find it.

**A fragment that names nothing opens the note.** `note.md#`, or a fragment of punctuation alone, has no section by the heading rule. The reader opens the note, and the check asks only about the note.

**A heading may write its own id: `{#id}` at its end.** `heading` in `core/text.ts` reads it apart from the name. The id is then the place of the heading, and the text is not. The id is read by the heading rule too, so a link finds it in any case of letters. The reader does not show it, a title does not carry it, and a required section is found under its heading. Only this form is read: one id with no space, at the very end of the heading. Other attributes in braces stay text.

**An HTML anchor is not a section.** The reader shows HTML as text and makes no element from it, so a link to such an anchor does not land. The check says so.

**The `id` of a required section is not a section.** It is the machine name of a demand, and a note does not carry it ([ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md)).

**Only the notes of the base are read.** A link to a section of a file that is not declared knowledge is checked as far as the file, as before: the tool reads nothing outside the knowledge ([ADR-0001](ADR-0001-a-base-is-a-project.md)). A link into another base is checked as far as the note too. The reader opens the neighbour's page at the note and drops the section, and a note of another base is not read to check a link of this one.

**One list holds every broken link.** `dangling` in `shell/read-base.ts` puts such a link in `broken`, so each shell counts it red with no change. A second list, `noSection`, repeats the links whose note is there and lacks only the section. `kbdd check` prints the line of any broken link, `note -> target`, and one sentence under the lines that says how many of them name a section its note does not have. The MCP tool `check` carries the second list as `no_section`.

**A save refuses such a link.** `save_note` and a save on the page refuse a note with a link to a missing section, as they refuse a link to a note that is not there. The section of another note is looked for in that note on disk.

## Consequences

- A base that passed `kbdd check` can fail it with no edit of its notes. The changelog marks the change `red`, with the migration ([ADR-0021](ADR-0021-versions.md)).
- A heading that is renamed turns red every note that links to it. The repair is in the link or in the heading.
- A note is walked one more time at a check when a link names a section of it. A note that no link names a section of is not walked.
- A note that links to a section of a note not yet written is refused at a save. The other note is written first, as for a link to a note.
- A link into another base with a section is not checked beyond the note, and the reader does not go to the section. Both stay open.
- A heading that ends in `{#id}` shows without it, and a required section under such a heading is found. The changelog marks this `eased`.
- `no_section` is a new field in an answer, which is a minor change for a client of the MCP shell ([the MCP contract](../00-meta/mcp-contract.md)).

## Links

- [ADR-0008](ADR-0008-unverifiable-is-not-broken.md): what a broken link is, and what is only unchecked
- [ADR-0009](ADR-0009-check-reports-the-fault.md): what `kbdd check` reports, and what each state of a base costs
- [ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md): links and anchors go by the heading, not by a section id
- [The MCP contract](../00-meta/mcp-contract.md): the answer of `check`
