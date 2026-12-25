---
type: meta
updated: 2026-12-22
---

# The MCP contract

What a client of `kbdd mcp` may rely on: the tools, what each takes and answers, how it refuses, and what may change without a major version. The shell is a contract because outside tools call it ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)). How to work with the tools, step by step, is [working-with-mcp](working-with-mcp.md).

## The source of the shapes

**The shapes are in the protocol, not here.** Each tool declares `inputSchema`, every tool but `note` declares `outputSchema`, and `tools/list` gives them. This note says what each answer is for and does not list its fields: a second list would drift from the first, and the tests hold only the first.

**A successful answer comes twice.** As `structuredContent`, which conforms to the tool's `outputSchema`, and as one text block, which is that same object written out as JSON. A client may read either; they do not differ. `note` is the one exception: it answers the file itself as its only block, with no `structuredContent` and no `outputSchema`. An agent client hands the model `structuredContent` when there is one, and a note sent as `{ path, text }` reaches the model as an escaped string.

**The root of an answer is always an object.** The protocol allows nothing else at the root. A tool whose answer is a list holds it under one key: `bases`, `notes`, `knowledge`, `links`; `check` holds its list of bases under `bases`.

**Both fields are sent whatever protocol version the client negotiates.** A client on a protocol version that does not have them ignores them.

## Refusals

A refusal is a result with `isError: true` and one text block, and no `structuredContent`. An agent reads it; it is not a protocol failure. The wording of a refusal is not part of the contract. Its class is:

| Class | When |
|---|---|
| missing argument | a required argument is absent or empty |
| no such base | `base` is not a base on disk, a connected word or a declared name; or two bases declare that name; or a connected base cannot be read, so the answer cannot be told |
| outside | a path is absolute, climbs out with `..`, or is not under the base's declared knowledge |
| a rule of the base | a type outside the vocabulary, a link that leads nowhere, what the base requires of a note of this type, a note on disk that is not UTF-8 (it is not written over) |
| not a note | a path to read or write that does not end in `.md`: only notes are read and written |
| not editable | a path already declared, or not declared, when the change needs the opposite; or declared in a form the config cannot be edited in as text, or an edit that would not read back |
| read-only base | a write into a base that this machine connected read-only ([ADR-0012](../02-decisions/ADR-0012-read-only-connection.md)); every tool still reads it |
| a person's to do | an act that only a person does ([ADR-0012](../02-decisions/ADR-0012-read-only-connection.md)): lifting a read-only mark (`disconnect` of a base connected read-only, `connect` of it for writing, under any word or path of the same folder), and declaring or writing a hidden path (a part that starts with a dot) or an instruction file of an agent (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md` and the others of the list in `core/base.ts`); a person does it from the command line, the connection screen or by hand |

Anything else that fails inside a tool, such as a config that cannot be read or an I/O error, also comes as `isError` with text. It has no class: a client treats it as a failure, not as an answer.

A tool that does not exist is the protocol's fault: a JSON-RPC error with code `-32602`, not a result.

## The tools

`base` is a path, the word the base is connected under on this machine, or the name it declares ([ADR-0006](../02-decisions/ADR-0006-one-machine-many-bases.md), [ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)). Note paths run from the base's root.

### Reading

| Tool | Takes | Answers | Refuses |
|---|---|---|---|
| `bases` | nothing | every base connected on this machine: its word, its declared name, its root, its declared knowledge, and the neighbours it declares (`neighbours`: link word to declared name, as its `bases:` writes them, an empty map when it declares none), the language it declares (`language`: the tag as its `language:` writes it, `en` when it declares none), and whether this machine connected it read-only (`read_only`), and how the person sorts it on this machine ([ADR-0027](../02-decisions/ADR-0027-a-person-sorts-the-bases.md)): `category`, `project` and `side`, each null when the registry does not say it or its `categories:` cannot be read; a base that cannot be read says why instead (`error`), with `knowledge`, `neighbours` and `language` null, and still says what the registry says of it. `kbdd bases --json` prints the same answer | — |
| `notes` | `base` | every note of the declared knowledge: path, type, status, title | missing argument, no such base |
| `note` | `base`, `path` | one note as it is on disk | missing argument, no such base, outside, outside the declared knowledge, not a note, a note that is not there |
| `vocabulary` | `base` | the declared types, the default type, whether the base is strict, and what it requires of a note; a required section carries the `id` a client finds it by in a base of any language, `null` where the base declared none ([ADR-0010](../02-decisions/ADR-0010-a-base-declares-what-a-note-carries.md)) | missing argument, no such base |
| `inside` | `base`, `at` (optional) | the folders and notes on disk at `at`, with how many notes are under each folder, and the path one level up (`parent`, null at the root); why in `error`, when the place cannot be read | missing argument, no such base |
| `knowledge` | `base` | each declared path and how many notes it comes to; `notes` null and why in `error`, when it is not on disk | missing argument, no such base |
| `links` | `base`, `path` | what the note names: each target, the base it is in, where it lands, whether it is there | missing argument, no such base, outside, outside the declared knowledge, not a note, a note that is not there |
| `check` | `base` (optional) | what `check` finds, as a list of bases: one named, or every connected base. Each is counted, and carries drift, broken links, unchecked links, and notes short of what the base requires. A link that names a section its note does not have is a broken link ([ADR-0025](../02-decisions/ADR-0025-a-link-names-its-section.md)): it is in `broken`, and `no_section` repeats it, so a client that reads `broken` alone still counts it. It carries apart from drift the notes whose reading of the neighbours is behind them (`stale_readings`): a notice, not a fault ([ADR-0024](../02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)). It also says whether this machine connected it read-only (`read_only`); the drift of such a base is rebuilt where the base is written, not here. When most of its notes are in another base language than the declared one, it also carries that notice (`language`: `declared`, the tag as the base declares it, and `notes`, `en` or `ru`; only for a declared language whose language subtag is `en` or `ru`, so a base in a language without a dictionary, such as `de`, never carries it); in a sweep a base may instead be absent (`absent: true`) or unreadable (`error`: why) | missing argument (a `base` that is empty or not a string), no such base |

### Writing

| Tool | Takes | Answers | Refuses |
|---|---|---|---|
| `save_note` | `base`, `path`, `text` | what was written, whether it was created, its type, notices that do not stop the write, what was rebuilt, and what `check` finds afterwards; when the rebuild fails for a reason elsewhere in the base, the note stays written, and the answer has no `check` and says why in `unbuilt` | missing argument, no such base, read-only base, outside, not a note, a rule of the base, a person's to do |
| `declare` | `base`, `path` | the declared knowledge afterwards | missing argument, no such base, read-only base, outside, a path not in the base, not editable, the connections base, a person's to do |
| `undeclare` | `base`, `path` | the declared knowledge afterwards | missing argument, no such base, read-only base, outside, not editable, the connections base |
| `connect` | `path`, `name` (optional), `read_only` (optional, true or false) | the word it was connected under, its root, whether it is read-only, and every connected word afterwards | missing argument, a folder that is not a base, a word the registry refuses, `read_only` that is not true or false, the connections base read-only, a person's to do (a base connected read-only, connected again for writing) |
| `disconnect` | `base` | the word it was disconnected from, its root, and every connected word afterwards | missing argument, nothing connected as that word, a root connected under two words, the connections base, a person's to do (a base connected read-only) |

## What may change without a major version

This table is the MCP face of the version rule; the rule for a base and for the CLI, and the changelog, are [ADR-0021](../02-decisions/ADR-0021-versions.md).

| Change | Version |
|---|---|
| A new tool; a new optional input; a new field in an answer | minor |
| A tool or an input removed or renamed; an optional input made required; a field removed, renamed or given another type; a field that was always present made optional; a list answer reshaped | major |
| The wording of a refusal or of a description | patch |

A new field is minor for a client that reads `outputSchema` from `tools/list` when it starts. A client that keeps its own copy of a schema and refuses what the copy does not know breaks on a minor version; that is the client's choice, not the contract's.

## How it is held

Every answer the tests read is validated against its tool's `outputSchema`, and its text block is compared with its structured content. Every branch the code can produce is made by a test; where a schema allows more than the code produces, as `null` for a note's type, the code says why. A schema uses only the keywords the validator in `tests/schema.ts` knows, and a test refuses any other. A schema looser than the answers is not caught by the answers; it is caught by review of the schema's diff.

## Links

- [ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md): the shell is a contract
- [ADR-0014](../02-decisions/ADR-0014-mcp-by-hand.md): the protocol is written by hand
- [working-with-mcp](working-with-mcp.md): how to work with the tools
