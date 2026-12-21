---
type: adr
id: ADR-0009
status: accepted
updated: 2026-12-21
---

# ADR-0009 — `check` reports the fault and answers for every base

## Context

One command serves every base on a machine. A new version of the tool can make the built artefacts of every connected base out of step with what it builds, and `kbdd check` then goes red in repositories where nobody changed a note. The tool knows the list of what is connected ([ADR-0006](ADR-0006-one-machine-many-bases.md)). If it cannot ask the whole list, a red base in another repository is found late, by a visit, and by chance.

The output decides whether such a question can be read. A line for each artefact, fault or no fault, shows that the tool worked; it does not answer the question. With one base that is tolerable. With five, the answer is lost among two hundred lines.

## Options considered

**A visit to each base by hand.** Not taken: a fault is found a day later than it could be.

**A separate verb for the sweep.** Not taken: it has to be told "build or check", and its second argument is the verb that exists.

**A short form of output for the sweep only.** Cheap, and nothing changes for one base. Not taken, for three reasons. The long form stays a defect and only hurts less. Two forms diverge: each new kind of finding is drawn two times. And if the sweep needs a format of its own, it is another command dressed as a flag.

**`--all` by default.** Not taken: a command that reaches five repositories with no argument is not what a person means by `kbdd build`.

**One form of output, and `--all` as a quantifier.** Taken.

## Decision

**`kbdd check` reports the fault, not the work done.** A green base is one line with counts: `ok  notes — 46 notes, 1 artefact`. A red base expands under its line: what is out of step with its build, which link leads nowhere, which note lacks a required part.

**The count takes the place of the list.** The only thing a green list shows is that the wrong files are read, and a wrong `knowledge:` shows in the count too. "46 notes" where forty-six are expected is read; forty-six lines are passed over.

**`--all` changes only the quantifier.** `kbdd check <base>` asks one base, and `kbdd check --all` asks every connected one, the connections base included. The lines are the same, and one computation gives them (`sweep` and `inspect` in `shell/built.ts`). With no argument, the base is the working folder.

**A base in a sweep is in one of five states**, and the summary counts each under its own word:

| Word | What it means | Exit code |
|---|---|---|
| `ok` | nothing bad among what can be checked here | 0 |
| red (`DRIFT`) | drift, a broken link or an unmet required part | 1 |
| `absent` | the registry names it, and its folder is not on this disk | 0 |
| `unreadable` | it is on this disk and cannot be read | 2 |
| `unanswered` | it is read, but another connected base is unreadable, so some of its links cannot be told | 2 |

**The exit code is the worst one met:** 2 when the tool cannot answer, 1 when a base is red, 0 otherwise. An absent base costs nothing: on another machine not everything is connected, and a sweep that is red for that reason is of use on one machine only ([ADR-0008](ADR-0008-unverifiable-is-not-broken.md)).

**An unreadable base nearby is silence, not absence.** The base that cannot be read may be the one that declares the name a link asks for. "Nobody declares this name" and "not everybody could be asked" are one sentence only when every base answers. So every unresolved name is then unsettled, the base is `unanswered`, and silence outranks red: a red base can be repaired, and an answer that is not finished is no verdict.

**Some lines are notices and cost nothing:** `unchecked` for a link into a neighbour that cannot be checked here, `out` for a symbolic link that leads out of the base, `lang` when most notes are in another language than the base declares ([ADR-0011](ADR-0011-what-the-tool-may-say.md)).

**An agent asks the same question and gets the same shape.** The MCP tool `check` always answers a list of bases: a list of one when a base is named, every connected base when none is. Its default differs from the command's for one reason: an agent has no working folder.

**`kbdd build --all` exists.** A sweep that says "out of step" and leaves five visits to repair it does half of the work. `build` keeps a line for each file it changes: build reports a change, check reports a fault.

## Consequences

- The answer is computed in one place, as data with no printing and no exit code. The CLI prints it and the MCP shell returns it, so the two cannot differ.
- A script relies on the exit code and on the marker words. The wording of a line is not a contract ([ADR-0021](ADR-0021-versions.md)).
- `kbdd build --all` writes into every connected repository at one time, the one in the middle of a rebase included. It writes only where [ADR-0001](ADR-0001-a-base-is-a-project.md) allows, and it passes a base connected read-only with the word `read-only` ([ADR-0012](ADR-0012-read-only-connection.md)).
- `kbdd check` never tells a base to run `npm`: a base has no `package.json`. Its advice names `kbdd build <name>`.

## Links

- [Working with a base through MCP](../00-meta/working-with-mcp.md) — the same answer, for an agent
- [The MCP contract](../00-meta/mcp-contract.md) — the fields of the answer
