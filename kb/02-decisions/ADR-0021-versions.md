---
type: adr
id: ADR-0021
status: accepted
updated: 2026-12-21
---

# ADR-0021 — Versions follow what a base, a client and a script rely on

## Context

Other software depends on kbdd. An installer that sets kbdd up for a person pins one version and moves to a newer one later. Before it moves, it must know what the new version does to the person's bases. A change that makes a green base fail `kbdd check`, with no edit to its notes, must not arrive in silence: the installer proposes a migration for each base.

kbdd has three faces that others depend on:

- **A base.** Its notes and its `base.yaml`, which `kbdd check` checks.
- **The MCP shell.** Its tools, their inputs and their answers ([ADR-0013](ADR-0013-memory-for-an-agent-loop.md)).
- **The CLI.** Its commands and flags, and the exit code of `kbdd check`, on which the commit hook of every base stands.

## Options considered

**The rule in the README.** Not taken: the README is the way in for a new reader. The rule with its reasons is a decision of the tool.

**Each change for bases in a file of its own.** Not taken: the changelog then tells the same change a second time, and the two texts diverge.

**A YAML block inside each version of the changelog.** Not taken: it stands beside prose about the same change, and the two diverge in the same way.

**A rules version in `base.yaml`, which `kbdd check` compares with its own.** Not taken yet: it is a new capability before a rule change needs it. It comes when a real rule change shows that the changelog is not enough.

**One semantic version for the three faces, and one section of the changelog for bases.** Taken.

## Decision

**One version, semantic, for all three faces.** A change is major if it is major for any face.

| Face | Major | Minor | Patch |
|---|---|---|---|
| A base | a base that passes `kbdd check` fails it after the update, with no edit to its notes: a new required key in `base.yaml`, a stricter rule for links, a config key that the tool refuses | a new optional key or rule | a correction that changes no result of `kbdd check` on a correct base |
| The MCP shell | as [the MCP contract](../00-meta/mcp-contract.md) states | as the contract states | as the contract states |
| The CLI | a command or a flag removed or renamed; a change to the exit code of `kbdd check` | a new command or flag | the wording of output |

**While the version is 0.x, a major change raises the minor number and every other change raises the patch number.** This is how npm reads a caret range: `^0.1.0` accepts 0.1.x and refuses 0.2.0.

**The page's payload is not a face.** One build writes the payload and the script that reads it, so the two cannot disagree, and nothing outside the tool relies on it. `PAYLOAD_VERSION` in `core/payload.ts` goes up when a field is removed, renamed or changed in meaning, and stays when a field is added. The payload becomes a face when a plane from outside may read a payload it is not built with ([ADR-0017](ADR-0017-the-page-is-planes.md)).

**A key that a released version reads is refused, with what to write in its place, by a later version that stops reading it.** It is never ignored and never read with another meaning: the meaning of a declaration does not change in silence between two versions. A released version is one that `CHANGELOG.md` holds. A key that no released version reads is not a key of the tool: the tool reads the keys it names and ignores every other key.

**Each version in `CHANGELOG.md` has exactly one section `### Bases`.** It is the single line `None.`, or a list. Each item is one line that starts with `- ` and a label:

- `**red:**` the major change for a base. The item holds `Migration: ` and, after it, what to change in a base.
- `**opt-in:**` a new optional key or rule.
- `**eased:**` a rule that is softer.

The versions are headings `## [X.Y.Z] - YYYY-MM-DD`, newest first, each version one time; `## [Unreleased]`, with no date, may come first. Lines end with LF. The other sections of a version are for people and have no fixed form. An installer cuts the file between the installed version and the new one by these headings and reads only the sections `### Bases`.

**The package carries `CHANGELOG.md`** ([ADR-0016](ADR-0016-the-package-carries-the-page-built.md)), so an installer reads the changelog of the version it has from the installed package.

**A release is a branch `release/X.Y.Z` into `main` and a tag `vX.Y.Z`.** The release raises the version in `package.json` and writes its entry in `CHANGELOG.md` in the same change.

## Consequences

- `tests/changelog.test.ts` holds the form: every version has its section `### Bases`, every `red` item has its migration, the versions descend, the newest is the version in `package.json`, and a version with a `red` item raises the major number, or the minor while 0.x. The suite does not know whether a change is really red; the review of the change does.
- A change to what `kbdd check` checks needs an entry in `### Bases` before its release. No test catches a change that forgets it.
- A refusal of a call that the MCP shell answers in the version before is major for that face: a client that relies on the call breaks.
- The wording of a line of output and of a refusal is patch. A script relies on exit codes and marker words, and a client on the class of a refusal.
- An installer depends on the grammar above. A change to the grammar is a major change of the changelog, and it needs a new decision.

## Links

- [The MCP contract](../00-meta/mcp-contract.md) — what may change in the MCP shell without a major version
