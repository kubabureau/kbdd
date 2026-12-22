---
type: meta
updated: 2026-12-22
---

# Conventions

The rules by which this base is kept. They keep the base from becoming a heap of notes that nobody opens. Where `.kbdd/data/base.yaml` declares a rule, `kbdd check` holds it; the other rules are prose, and review holds them.

## Principle

**A note answers a question or records a decision.** A note that does neither is a summary. A summary ages unnoticed and gives a false sense of work done, so it has no place here.

**A note describes the tool as it is.** It is written in the present tense. It carries no date in its body, names no person and tells no history of how a thing came to be: a reader compares a note with the code, and a story of the past cannot be compared with anything. What changes between versions is in `CHANGELOG.md`.

## Note types

The base declares its types in `.kbdd/data/base.yaml`, and a note with a type outside the list fails the build with the note's name ([ADR-0001](../02-decisions/ADR-0001-a-base-is-a-project.md)). The order in the table is the order in the config, which is also the order of the chips on the base map.

| `type` | What it is | Where it lives |
|---|---|---|
| `map` | A map: structure and links, with a generated diagram | `00-meta/` |
| `adr` | One decision in how the tool is built | `02-decisions/` |
| `meta` | A rule of the base, or how the tool is used and built | `00-meta/`, the repository's root |
| `index` | The entry point to a section | the section's root |

A type is declared with an `id`, a `label` for its chip, and optionally a `color:`, a palette preset `'1'`–`'6'` or a hex. A type with no colour is drawn in the page's grey. `default:` names the type of a note that writes none; here it is `index`.

```yaml
types:
  - id: adr
    label: Decisions
    color: '2'
  - id: index
    label: Indexes

default: index
```

The base is the authority, not this table: the MCP tool `vocabulary` names the types, the default and what a note must carry.

## Frontmatter

Every note writes `type` and `updated`. An ADR also writes `status`.

```yaml
---
type: adr
status: accepted
updated: YYYY-MM-DD
---
```

`updated` is the day the note last changed. The bar of a page shows the newest one among its notes, so that an old file does not pass for a new one ([ADR-0018](../02-decisions/ADR-0018-a-snapshot-is-the-selection.md)).

**Three notes write no front matter: `README.md`, `CONTRIBUTING.md` and `SECURITY.md` at the repository's root.** GitHub and npm show these files as the face of the project, and they draw front matter as a table above the title. Each takes the default type, `index`, and gives the bar no date.

`status` of an ADR is one of `proposed`, `accepted`, `rejected` and `superseded`. A note of any type whose content is finished, with nothing that replaces it, gets `resolved`.

## Decisions

**An ADR records one choice in how the tool is built:** the context, the options that are not taken and why, the decision, and what follows from it. A reader finds there the grounds of a choice and compares them with the present, without arguing the choice again.

**An ADR is written in the present tense, with no dates, no people and no history.** It says what the tool does and on what grounds. It does not say who decided, when, or what the tool did earlier: a reader checks the grounds against the code, and a narrative cannot be checked.

**An accepted ADR is not edited.** Notes and code cite an ADR by its number for what it says, and an edit changes what they cite without changing them. A decision that changes gets a new ADR.

**A replaced ADR is not edited either.** It gets `status: superseded` and a last section «Closed by» that names the ADR that takes its place, and that ADR links back. The rules of that section are below.

**A number is not reused, so the numbers can have gaps.** An ADR is addressed by its number, and two ADRs with one number make that address useless.

**An ADR that is still open has `status: proposed` and a section «What to learn»:** a list of what must be learned to close it, not a list of thoughts. The base declares this demand, so `kbdd check` is red for a proposed ADR without the section.

The file is `ADR-NNNN-short-slug.md` in `02-decisions/`, and [decisions](../02-decisions/decisions.md) lists it.

## A closed note names what closed it

A note whose content is finished is closed, not deleted. Other notes link to it, and a decision that cites it must not lose its ground.

**A closed note may be deleted when two things hold.** First, its conclusion survives: nothing links to it, or every note that links to it states in its own words what it relies on, so `kbdd check` stays green and no decision rests on an empty place. Second, it hinders a reader of the base more than it helps: a draft that another note restates in full, or a text that misleads more than it explains. An accepted ADR is never deleted for this reason: a newer ADR narrows or supersedes it.

**Two words, two different reasons to stop being alive.** `superseded`: another decision replaces the decision. `resolved`: the content is finished, and nothing replaces it. A third word is not needed. `archived` does not serve: it names a shelf, not a reason, and the reason is what a status is for.

**Type and status are different axes.** `type` says what kind of document a note is; `status` says whether it is alive. A superseded ADR stays an `adr`: a type such as `archived` takes the note out of the chip where a person looks for it.

**The last section names the closer.** It is set off by `---`, under the heading `## Closed by`, and it names, by a link, the note that closed this one. For a `superseded` note, that is the decision that replaces it. For a `resolved` note, nothing replaces it, and the closer is the note that records what its content came to, such as the ADR that answers its question: the base demands a closer, with a link back, for both statuses. A status without the section says that the note is closed and does not say by what.

**In this section a link means "this is what closed it", and nothing else.** The note named there links back. Everything else, such as context or neighbouring work, is named without a link, in backticks. The rule is narrow on purpose: with other links in it, the section turns into "what else is related", and the link back stops meaning anything.

**The link runs both ways, and `kbdd check` holds it.** The base declares the rule in `required:` of its `base.yaml` ([ADR-0010](../02-decisions/ADR-0010-a-base-declares-what-a-note-carries.md)): which statuses close a note, the heading of the section, and `backlink: true`. `kbdd check` then requires the section, at least one note of this base in it, and a link back from that note:

```yaml
required:
  - when: {status: [superseded, resolved]}
    section: Closed by
    id: closed-by
    backlink: true
```

**Only a note of this base closes a note.** A decision is superseded by a decision of the base that makes it. If a neighbour's note could close it, another base could change this base's decisions.

**The body above `---` is not edited.** The note keeps what it says, and the section below says what replaces it. This is the rule of an accepted ADR, applied to every closed note.

**This is a rule of this base, not of the tool.** The tool enforces what a base declares and brings no rule of its own: a base that declares no `required:` leaves `status` a free word ([ADR-0001](../02-decisions/ADR-0001-a-base-is-a-project.md)).

## Language

**This base is written in English** ([ADR-0019](../02-decisions/ADR-0019-words-and-languages.md)): the notes, their headings and their file names. Its `base.yaml` declares no `language:`, and the default is `en`.

**The required labels are English: «Closed by» and «What to learn».** A heading that a base requires is data of that base, in the language of the base ([ADR-0010](../02-decisions/ADR-0010-a-base-declares-what-a-note-carries.md)).

A word of another language stays only where a note quotes data: a field value, a heading, the name of a folder.

## Naming

A file name is in Latin letters, kebab-case, with no date in it: `entities-and-views.md`. A Latin file name keeps a link readable, and the link text carries the human name: `[Entities and views](entities-and-views.md)`.

A note answers to its file name on the base map and in the layout file, while that name is unique in the base ([ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)). A renamed note loses the place a person gave it on the map.

## Links

Connect notes by links, not by folders. A folder is one dimension, and the subjects of the base connect into a graph; the folders exist only so that the file tree stays readable. The links are the edges of the base map.

A link is **an ordinary markdown link to a `.md` file, relative to the note it is in**: `[Architecture](architecture.md)`, `[ADR-0001](../02-decisions/ADR-0001-a-base-is-a-project.md)`. It is not a wikilink: a wikilink opens only in a tool that knows the form, and a markdown link opens in the base page, on a code host and in any editor.

A relative link has a cost: **a note that moves breaks every link to it.** So the targets are checked: `kbdd check` is red for a link that leads nowhere. A note may move, with the links to it rewritten in the same commit.

A link may name a section, `[the rule](conventions.md#links)`: the heading in lower case, with `-` for each space. The check follows it there: a link to a heading that the note does not have is broken too, so a heading is renamed with the links to it ([ADR-0025](../02-decisions/ADR-0025-a-link-names-its-section.md)).

A base that links into another base declares it under `bases:` of its `base.yaml`, as `word: name`: on the left, the word that the base's prose writes; on the right, the name that the neighbour declares for itself. A link writes the word and a path from the neighbour's root, such as `handbook:contracts/example.md` ([ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)).

**This base declares no neighbour.** Its `base.yaml` has no `bases:`, so a link with the prefix of another base, such as `other:notes/example.md`, fails `kbdd check` as broken ([ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)). This is a decision of this base, not an omission. The tool's base stands alone: a clone of the repository is complete, and a link into a base that a reader of the repository cannot open does not get in unnoticed.

## The glossary

`CONTEXT.md` at the repository's root is the glossary. Code, notes and docs take their names from it, and a new domain word goes there first. A list of meanings does not say how a word is chosen, so the rule is written here.

**A term names what the thing is or holds in kbdd, not the technology that implements it or the place where it lives.** A name after a place or a technology separates from the thing: the prose says one word, and the folder, the module and the interface words say another. The server's front page is the connection screen in every name; `home` stays for `KBDD_HOME` and a person's home folder.

**One word names one thing.** A snapshot is only the page that Export builds, and a page opened from a file is called that. A word that is clear in its own entry can still mean something else in the code next to it.

**A term takes a qualifier only when its bare word already means something else:** in kbdd's code, in a tool that kbdd depends on, or in a base that it reads. The qualifier is the part of the system the term belongs to, or what the term holds: base map, map layout, entity view, design token.

**The clash is found with grep over those places, not judged.** Whether a word is "too common" is a judgement, and two readers judge it differently. Almost every term is a common English word, such as base, note, map and check. A rule that qualifies every common word cannot be applied evenly, and it lengthens names that confuse nobody. A search gives every term the same answer. A new dependency or a new kind of base adds a place to search; the rule stays the same.

**A name stays short inside its own module.** A name that crosses modules follows the glossary: a word key, an address, a type, a file name that other modules import.

A new term is searched for before it goes into the glossary. A rename that this rule asks for is a change of its own, not a part of other work.

## What not to do

- Do not retell a book or an article. A link and one paragraph on what follows from it for the tool is more useful than ten pages of summary.
- Do not edit the content between the `kbdd:begin` and `kbdd:end` markers: the next build overwrites it. Edit `.kbdd/data/*.yaml`.
- Do not keep node coordinates in YAML. The page writes the map layout into `.kbdd/data/map/layout.json`, and a diagram inside a note has no stored layout ([ADR-0005](../02-decisions/ADR-0005-map-layout-in-the-repository.md)).
- Do not make an entity where a note is enough, or a note where an entity is enough: an entity is a thing, a note is a document ([entities-and-views](entities-and-views.md)).
- Do not invent a `type`. A new type is declared in `.kbdd/data/base.yaml` first: a type outside the list fails the build.
- Do not make a note "for the future". An empty note is noise in the search and on the base map.
