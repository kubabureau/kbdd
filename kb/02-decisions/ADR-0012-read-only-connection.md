---
type: adr
id: ADR-0012
status: accepted
updated: 2026-12-21
---

# ADR-0012 — A base can be connected read-only, and only a person lifts the mark

## Context

A tool that installs kbdd for a person can ship a base of its own: rules and reference notes that its agent reads, and that the person must not change by accident. The person's agent writes notes through the MCP shell, and the person edits notes on a page. Something must stop a write into such a base.

The same base has an author. On the author's machine it is a checkout that the author edits and commits. So "read-only" is not a property of the base: the same files are read-only on one machine and writable on another.

An agent reads text that it does not write: a note in a neighbour, a web page, the output of a command. Such text can carry a prompt injection, and the agent can follow it. With the kbdd tools alone, an injected agent must not change what a person set up in a way that stays after the session ends.

## Options considered

**A key in the base's own `base.yaml`.** Not taken: the key travels with every checkout, so the author's checkout is read-only too. And a base that says it is read-only states something about every machine it is on, which a project may not do.

**File permissions on disk.** Not taken: a refused write then comes as an I/O error, after the checks, and each shell says it in its own way. The page still offers to edit, and every save fails. And an installer cannot always set permissions on a folder that a person owns.

**A property of the connection, kept in the connections base.** Taken: a connection is the fact "this machine has this base", and whether this machine writes into the base is a fact of the same kind.

**Green drift for a read-only base, or advice to run `kbdd build`.** Not taken. The drift is real: the copy on this machine is out of step with its sources. And the advice names a command that this machine refuses.

**The mark and the instruction files refused to every shell.** Not taken: a person can have a good reason to keep `CLAUDE.md` in declared knowledge, or to make a base writable. The rule is about an agent that can be steered, not about the file.

**The risk documented, and nothing refused.** Not taken: a person who connects a base read-only expects it to stay read-only until they change it.

## Decision

**The connections base lists the read-only connections under `read-only:`, by connection word.** Each word there must be a word of `bases:`. A word that is not connected is refused when the registry is read: a typo leaves the base writable, and nothing says so. A project's own `base.yaml` may not say `read-only:`.

**All three shells set the mark through `connect` in `shell/connections.ts`:** `kbdd connect <folder> --read-only`, the MCP tool `connect` with `read_only: true`, and the box "read-only" beside Connect on the connection screen. A value for the mark that is neither true nor false is refused, on the server with `read-only-not-yes-no`: read as "no", it gives a writable base that nobody asked for. A base that the tool makes is never read-only: it is made to be written. The connections base itself cannot carry the mark, because every connect writes into it. To change the mark, a person disconnects the base and connects it again.

**One guard, `writable()` in `shell/registry.ts`, is the first call of every use case that writes into a base:** a note saved by an agent or a page, knowledge declared, a build, the page's write of the map layout, `kbdd spa`. The guard asks by the folder, by the file system's identity, so every way to name a base ends at one answer. A folder connected under two words is read-only if either word is. `kbdd check` writes nothing and is not guarded.

**Every shell refuses with one refusal, `base-read-only`.** The CLI prints its sentence and exits 2, the MCP shell returns it as an error result, and the server answers 403 ([ADR-0020](ADR-0020-server-statuses.md)).

**A page of a read-only base offers no edit.** The payload says `readOnly`. Edit and Save in the reader are disabled and say why. A dragged map is kept as a map draft in the browser, and nothing is sent to the server.

**`kbdd check` stays red for a read-only base that is out of step with its build.** It says that the base is rebuilt where it is written, not here. `kbdd build --all` passes such a base with the word `read-only` and does not count it as a fault. The answers of `bases` and `check` carry `read_only` for every base, also for one that cannot be read: it is the registry's statement, not the base's.

**Each use case that an agent can reach for these acts takes the hand that asks** (`Hand` in `core/base.ts`). The default is a person's. The MCP shell passes `agent` on `connect`, `disconnect`, `declare` and `save_note`. The rule is in the use cases and the core; the shell only names the hand.

**An agent does not lift a read-only mark.** `disconnect` refuses a base that is connected read-only, and `connect` refuses to connect such a folder for writing, under any word. The refusal is `read-only-mark-held`. An agent may add a mark.

**An agent does not declare or write a hidden path or an instruction file of an agent.** A hidden path has a part that starts with a dot. The instruction files are one list, `AGENT_INSTRUCTIONS` in `core/base.ts`, matched in any part of a path. A name matches without case, because macOS opens `claude.md` when an agent asks for `CLAUDE.md`. `declare` refuses such a path, and `save_note` refuses it also under knowledge that a person declares by hand. The refusals are `path-hidden` and `agent-instructions`. Written by an agent, such a file outlives the session: every later session obeys it.

## Consequences

- An agent that follows an injected prompt cannot make a read-only base writable or plant instructions for later sessions through the kbdd tools. It still can through any other tool that its client gives it; that permission is the client's to set.
- A new use case that writes into a base calls `writable()` first. `tests/read-only.test.ts` counts every write call in `shell/`, and a new one fails until it is named there with its guard. `tests/agent-hand.test.ts` holds the two refusals to an agent, and that a person's hand still does each act.
- Every write reads the registry one more time. A registry that cannot be read refuses every write.
- The list of instruction files is kept by hand. A file name of a new agent tool is not covered until it is on the list; a name that starts with a dot is covered without it.
- `undeclare` takes no hand: it only narrows what an agent can write.

## Links

- [The MCP contract](../00-meta/mcp-contract.md) — the refusal classes "read-only base" and "a person's to do"
- [ADR-0006](ADR-0006-one-machine-many-bases.md) — the connections base, which holds the mark
