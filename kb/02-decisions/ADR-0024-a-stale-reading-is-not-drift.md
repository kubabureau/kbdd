---
type: adr
id: ADR-0024
status: accepted
updated: 2026-12-22
---

# ADR-0024 — A stale reading of the neighbours is not drift

## Context

A base can declare a measurement: a number that it computes about its neighbours, written into a generated block of one of its notes at each build. The connections base declares one, a table that counts the notes of every connected base and the links between them.

`kbdd check` compares each built artefact with what a build gives now. A difference is drift: the base is red, and the exit code is 1 ([ADR-0009](ADR-0009-check-reports-the-fault.md)). For a diagram this is right. A diagram is built from the data of its own base ([ADR-0002](ADR-0002-data-is-the-source.md)), so a difference means that the base changed and was not built.

A reading differs in one way: its source is not in the base. It changes when a neighbour gains a note or a link, and the base that holds it changes nothing. If that difference is drift, the connections base is red after each new note in any connected base, and so is every `kbdd check --all`. A red line that no change of the base causes, and that returns after each repair, teaches a person to pass a red line by. It also stops the commit hook of a base in which nothing is wrong.

## Options considered

**A stale reading stays drift.** Not taken: the base is red for a change in another base. The repair is one command, but the fault returns with the next note anywhere, so a sweep is red most of the time, and its red says nothing.

**`kbdd check` does not look at measurements.** This is the rule for `kb.html` ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)). Not taken: no note holds that page, and a reading is in a note that a person and an agent read as true. With no word from the check, an old number passes for a present one, and a measurement that is declared and never built passes in silence.

**`kbdd check` refreshes the readings itself.** Not taken: `kbdd check` never writes. It runs in a commit hook, in CI and on a base that this machine connected read-only ([ADR-0012](ADR-0012-read-only-connection.md)), and a command that answers a question does not change the files it is asked about.

**A stale reading is a notice.** Taken.

## Decision

**A note that differs from its build only in what its measurements read holds a stale reading, and a stale reading is not drift.** The base stays green, and the exit code does not change.

**`kbdd check` still says it.** Under the line of the base it names the note with the word `stale`, and the command that refreshes the reading:

```
  ok  connections — 12 notes, 1 artefact
  stale measures.md — a reading of the neighbours is behind them. Run: kbdd build connections
```

For a base connected read-only the line names no command: the reading is refreshed where the base is written ([ADR-0012](ADR-0012-read-only-connection.md)).

**The rule is narrow: only the body of a measurement's block may be behind.** `sameButForReadings` in `core/measures.ts` takes the built text, puts the body of each measurement's block back as the disk holds it, and asks whether the result is the text on disk. Every other difference is drift, as before: a diagram out of step with its data, a note with no block for a declared measurement, a block that names another measure file. A note that is behind in a reading and in a diagram is drift, and it is named one time.

**`kbdd build` refreshes a reading** as it rebuilds any block, and reports the note as changed.

**In a sweep, a base with a stale reading is counted `ok`.** The five words of [ADR-0009](ADR-0009-check-reports-the-fault.md) keep their meanings. The line `stale` is one more notice that costs nothing, beside `unchecked`, `out` and `lang`.

**An agent gets the same distinction.** The answer of the MCP tool `check`, and the `check` that `save_note` answers with, carry `stale_readings` beside `drift`: the notes that hold a stale reading, and an empty list when there is none. One computation gives both lists (`inspect` in `shell/built.ts`), so the command and the agent cannot disagree.

## Consequences

- The connections base is green while the bases around it change, and `kbdd check --all` is red only for a base with a fault of its own.
- A number in a measurement's block can be old in a green base. The notice says so at each `kbdd check`, and only a build refreshes the reading.
- The tool does not know why a reading differs. A change in the base's own declaration that moves the numbers, such as one more neighbour under `bases:` or another `language:`, also shows as a stale reading and not as drift. The repair is the same build.
- An edit by hand inside the body of a measurement's block shows as a stale reading too. The next build overwrites it, as it overwrites every edit between the markers.
- A base whose only fault is a stale reading passes `kbdd check` where it fails without this rule. The changelog marks the change `eased`, and the exit codes keep their meanings ([ADR-0021](ADR-0021-versions.md)).
- `stale_readings` is a new field in an answer, which is a minor change for a client of the MCP shell ([the MCP contract](../00-meta/mcp-contract.md)).
- [ADR-0009](ADR-0009-check-reports-the-fault.md) names three notice lines and calls a base red for "what is out of step with its build". This decision adds a fourth notice and takes the stale reading out of that red; the rest of ADR-0009 stands.

## Links

- [ADR-0009](ADR-0009-check-reports-the-fault.md): what `kbdd check` reports, and what each state of a base costs
- [ADR-0002](ADR-0002-data-is-the-source.md): the data of a base is the source of what is built
- [The MCP contract](../00-meta/mcp-contract.md): the answer of `check`
