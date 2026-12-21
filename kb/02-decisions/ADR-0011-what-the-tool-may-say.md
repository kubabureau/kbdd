---
type: adr
id: ADR-0011
status: accepted
updated: 2026-12-21
---

# ADR-0011 — The tool says nothing about a base beyond what it can count

## Context

The tool says two kinds of things about a base. It refuses what breaks a rule, and it reports what it counts: notes, links, drift. Every rule but one is a rule that the base declares.

A base can lack a rule that would serve it. A convention lives in prose, a note breaks it, and nothing is red. So there is a question: may the tool say that a rule is missing, and who judges that it is missing?

Two roles are behind the question. The platform counts facts, holds what is declared and refuses before a file changes. An agent reads the facts and judges. One sentence shows the line between them. "46 notes carry a status, and no demand of this base mentions status" is a fact. "This base needs a closing rule" is a judgement. The tool can count the first. For the second it needs a model, and it calls none ([ADR-0013](ADR-0013-memory-for-an-agent-loop.md)).

## Options considered

**Tests kept in the base.** A person writes tests about their notes, and the tool runs them. Not taken, for two reasons. A test needs a runner and code in the repository with the notes, and the tool opens a project as it is ([ADR-0001](ADR-0001-a-base-is-a-project.md)). And a test in a base is tied to the tool's internals: after an update of the tool, a person's tests go red, and the person does not know whether their knowledge or somebody's release is at fault. A declaration does not have this fault: the tool keeps the meaning of a declared key between versions, or refuses the key aloud.

**The tool notices a gap and advises.** Not taken, for three reasons. "A rule is missing here" is a judgement. A base whose vocabulary is poorer than its subject gets a false accusation in place of help. And advice that stands in the way of work is a requirement, which the tool does not bring to a project.

**The tool turns a rule on by default.** Not taken: consent is a line that a person writes in the base, or an agent on the person's behalf. It is not a flag that the tool sets.

**Facts, declared rules, and nothing else.** Taken.

## Decision

**The tool says three kinds of things about a base, and no fourth.**

1. **A refusal by a rule.** The base declares the rule: a type outside the declared types, a required part that a note lacks, a path outside declared knowledge. Or the rule is the one that the tool holds in every base: a link that leads nowhere ([ADR-0001](ADR-0001-a-base-is-a-project.md)). The refusal comes before the file changes.
2. **A counted fact:** how many notes and built artefacts are read, what is out of step with its build, which links are broken and which are unchecked.
3. **A notice: a counted fact that is legal and still worth saying.** At a save: the note writes no type, so it takes the default; the note's status is a free word here, because no demand of the base mentions status; a link leads into a base that nothing here can read. In `kbdd check`: most notes are in another language than the base declares; a symbolic link leads out of the base. A notice never stops a write and never changes an exit code.

**The tool never says that a rule is missing, and it suggests no rule.** A base that declares nothing hears nothing beyond its broken links.

**A notice claims only what the measure can tell.** The language notice tells English from Russian by Cyrillic letters. For any other declared language it says nothing: Latin letters are German as well as English.

**Judgement belongs to the person's agent.** The steps are four: the tool counts a fact, an agent judges, the person decides, and the tool holds the decision as a declaration ([ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md)). The first and the last step are the tool's.

## Consequences

- A declared rule refuses, where a test only reports.
- Silence means two things: "this base does not want the rule" and "nobody asked". A base that wants to record the first declares an emptiness, such as `required: []`. The tool then needs no memory between runs: a decision is a declaration, and it lies in the base.
- Without an agent, nobody judges. The tool is then a reader with a check: of use, and less than it is made for.
- A capability is added when its absence gets in the way of a real base. One case of a broken convention is not a class.

## Links

- [Working with a base through MCP](../00-meta/working-with-mcp.md) — the three classes of answer an agent gets at a write
