---
type: meta
updated: 2026-12-21
---

# Working with a base through MCP

The shell `shell/mcp.ts` gives an agent the same access to a base that the CLI and the server have, through the same core and with the same rules. This note says how to connect the shell, how a call is shaped, what each tool answers and how to read a refusal. What a client may rely on is [the MCP contract](mcp-contract.md): the shape of every answer, the classes of refusal, and what may change without a major version.

## What it is not

**The tool does not reason and does not call a model** ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)). It gives evidence and holds the rules. The agent reads the evidence and concludes, and the person decides. The shell proposes nothing by itself.

**The shell holds no rule of its own** ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)). A rule that is in the shell and not in the core is a defect. So a rule about the content of a base is one rule on both sides: where the shell refuses a note for its type, a link that leads nowhere or a required part, `kbdd check` is red for the same note written by hand. The two are not one set beyond that. A write is also refused for reasons that are about the act of writing, which `kbdd check` never meets, such as a path outside declared knowledge or a base connected read-only. And `kbdd check` is red for what a write only gives a notice of: every fault against a demand that carries `backlink`. A closed note without «Closed by», or whose «Closed by» names no note of this base, or whose closer does not link back, is saved with a notice and is red in `kbdd check`.

**It is local and has no authentication.** It talks over a pipe with a process on this machine, launched by the client that owns it. No network, no keys, no multiple users.

## Connection

```bash
claude mcp add kbdd -- kbdd mcp
```

The registration holds no path: the tool is installed as a command, and the client finds it on `PATH`. A registration that names a file of the tool by an absolute path outlives a move of the tool. The client says nothing until the first call, and that call fails with `ENOENT` in the middle of work.

**The scope is set by the `-s` flag, and by default it is `local`.**

| Scope | Where it lies | Who sees it |
|---|---|---|
| `local` (default) | this project's local settings | only the user; it does not get into git |
| `user` | the user's settings | the user, in all projects |
| `project` | `.mcp.json` at the repository's root | everyone who clones it: **it gets into git** |

`local` is the right choice for a tool on one person's machine. `project` makes the connection a part of the repository, and that is a decision about other people, not about convenience.

**The tools appear at the start of a session.** After the shell is connected, start a new session: the current one does not get the tools. `/mcp` shows whether the shell is connected.

One environment variable affects `kbdd mcp`: `KBDD_HOME`, the tool's place on the machine (by default `~/.kbdd`), passed through `-e` if needed. The others (`KBDD_CEILING`, `KBDD_NO_RELOAD`, `KBDD_OPENER`) are read only by `kbdd serve`.

## The shape of a call

**Every tool about one base takes `base`: a path, the word the base is connected under, or the name it declares** ([ADR-0006](../02-decisions/ADR-0006-one-machine-many-bases.md)). `bases` takes nothing, `connect` takes a `path`, and in `check` `base` is optional (see below). The CLI takes the same thing by the same rule, so that "which base" means one thing at every entry.

```
handbook                          a connection word, or the name a base declares
/home/me/dev/handbook             the same base by its path
/home/me/dev/other-project        a base that is not connected at all
```

**The disk answers first.** A folder at the given path that is a base is that base. Only when no base is there is the word looked up among the connection words. In the reverse order, a word connected half a year ago stands in, without a sign, for the folder that lies here.

**The declared name answers last.** `check` prints a base by its `name:`, and another base's list of neighbours names it so ([ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)), so a base can be asked by that name too. A word that is a connection word here and another base's declared name means the connection: a person at this machine chose it. Two bases that declare the same name resolve to neither, and the refusal says exactly that, not "there is no such folder".

`bases` says which names exist. A base has two names, and `bases` and `check` give both: `name`, the word it is connected under here, and `declares`, what it calls itself. They differ when the base is connected under another word, and that is not a fault ([ADR-0007](../02-decisions/ADR-0007-links-across-bases.md)). A machine with no registry has no names, and paths still work: nothing is connected there. A registry that exists and cannot be read is said aloud: to answer "nothing is connected" to a file that says otherwise is to lie quietly.

Note paths run from the base's root. In this base the root is the repository, so a note is `kb/02-decisions/ADR-0002-data-is-the-source.md`.

## What to ask

| Tool | Answers | When to reach for it |
|---|---|---|
| `bases` | what is connected on the machine: connection word, declared name, path, declared knowledge, declared neighbours, declared language, whether it is read-only here, how the person sorts it (`category`, `project`, `side`) | first of all: the shell has no working folder, and this names what a `base` can be |
| `notes` | the path, type, status and title of every note | instead of `find` and `grep` over the base |
| `note` | one note, as it is on disk | instead of `cat`, when the path is already known |
| `vocabulary` | types, default, strictness, what a note is required to carry (`required`), and the `id` of a required section, to find it by role in a base of any language | **before writing a note** |
| `inside` | what lies on disk: folders and notes, the number of `.md` under each folder | **first, on a new base**: the only walk that goes past what is declared |
| `knowledge` | the declared paths and what each one expands to | to understand what the base reads at all |
| `links` | what a note names, where that leads and whether it exists | before moving a note; when working out a broken link |
| `check` | drift, broken links and unmet required parts, as a list of bases: one named, or all connected | in place of `kbdd check`; without `base`, in place of a visit to each base |

The answer of `check` always holds a list of bases, under `bases`, whether a base is named or not: one base and all bases are one answer of different lengths, not two forms to tell apart. Without `base`, it asks every connected base, not a "current" one: the shell has no working folder. This is the only place where its default differs from the command's ([ADR-0009](../02-decisions/ADR-0009-check-reports-the-fault.md)). In such a sweep a base may carry, in place of the lists, `absent: true`, when the registry names it and it is not on disk, or `error`, when it is on disk and cannot be read; `error` says why.

## What to write

| Tool | Does |
|---|---|
| `save_note` | writes a note: refusal before the write, notices after, a rebuild following |
| `declare` | adds a path to `knowledge:` as a line of text |
| `undeclare` | removes a path; the files stay where they are |
| `connect` | adds a base to the registry of this machine: `path`, and optionally `name` and `read_only` |
| `disconnect` | removes a line from the registry; nothing changes on disk |

The last two write the registry, not a base. A base that this machine connected read-only (`read_only` in `bases`) refuses the first three: it is read here and written on the machine where it is kept for writing ([ADR-0012](../02-decisions/ADR-0012-read-only-connection.md)). `check` answers for it with `read_only: true`, and its drift is not something to fix here: the base is rebuilt where it is written.

Some acts are a person's, and the tools refuse them to an agent ([ADR-0012](../02-decisions/ADR-0012-read-only-connection.md)). `disconnect` refuses a base connected read-only, and `connect` refuses to connect such a base for writing, under any word or path of the same folder: the mark is lifted from the command line or the connection screen. `declare` and `save_note` refuse a hidden path (a part that starts with a dot) and an instruction file of an agent (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md` and the like), also under knowledge that a person declared. Such a file steers every later session, so a prompt injected one time outlives the session that reads it. Tell the person what to do; do not look for another way.

### What a write does: refuse, give notice, rebuild

**Refuse.** A type outside the declared vocabulary; a link that leads nowhere; a required part that the note lacks, unless its demand carries `backlink`; a path outside the declared knowledge; a path that leads out of the base. The refusal comes **before** the file changes, in the words the build refuses with. There is no call that asks "may I write this": such a call is a way not to write ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)).

**Give notice without refusing.** A notice comes in the `notices` field, beside the success ([ADR-0011](../02-decisions/ADR-0011-what-the-tool-may-say.md)).

There are four kinds of notice. Two are about what `check` keeps silent on: a note that writes no type takes the default; a note writes `status` in a base none of whose demands in `required` mentions status. Neither breaks a rule, so `check` says nothing, and the note stands on the map in another place than the writer expects.

The third is the exception: every fault against a demand that carries `backlink`. In this base that demand is about a closed note, and the faults are three: the note has no «Closed by»; the section names no note of this base; the closer does not link back. `check` is red for each, and the write still gives a notice, not a refusal, for two reasons. A note is closed by whoever writes the note that closes it, and that can be a later hand. And `check` is red for the whole base, so a refusal lets one unclosed note forbid every write anywhere ([ADR-0010](../02-decisions/ADR-0010-a-base-declares-what-a-note-carries.md)).

A notice is not a lesser thing than a refusal: an answer that calls itself clean while its own `check` names the note just written is worse than a refusal.

The fourth is a link into another base that cannot be checked from here. Either no base connected here declares that name, so the link is written and not checked ([ADR-0008](../02-decisions/ADR-0008-unverifiable-is-not-broken.md)); or a connected base cannot be read, so nothing can tell whether the named base is here. The notice says which of the two it is.

### Whose trouble it is

A write is responsible for two things, and exactly those go into `notices`: **the note that was written**, and **the note that this write opened**.

The second is easy to miss. A closing note that does not link to the note it closes leaves that other note red, not itself. To make this visible, a complaint in `unmet` carries three named fields:

| field | what it is |
|---|---|
| `note` | the note that is open |
| `why` | by what exactly |
| `hand` | the note whose edit cures this |

In most complaints `hand` is the open note itself. In the case above it is the closer that does not link back, and the field exists for that case.

The fields are named, and `broken` beside them is a pair. Two values in a row can be read. Three cannot: a reader counts positions to learn which path is which.

The words are those of `check`: one trouble said in two places must read as one. When the complaint is about another note, its whole line is taken, with the name in front: `kb/a.md: kb/b.md does not name it back`. Without the name, the phrase reads as a claim about the file just written, which is the wrong one.

**Rebuild.** After a successful write the shell rebuilds the base, and the answer shows what is rebuilt (`rebuilt`) and what `check` finds afterwards (`check`). An agent does not run `kbdd build` after a write.

## One piece of work, walked through

Writing an ADR in this base that supersedes another:

1. **`vocabulary`**: learn that `adr` is a declared type, that the base is strict, and what an ADR must carry. An agent that skips this step learns the same from a refusal at the fourth step.
2. **`notes`**: see which ADRs exist and which numbers are taken. The tool hands out no number: the numbering is a convention of the base, not a rule of the tool.
3. Search the notes for the file name of the ADR that the new one supersedes: learn which notes cite it and what must be edited with it. The shell has no reverse index, so this is a text search. Then **`note`** on that ADR: read it. Its body stays as it is; it gets `status: superseded` and a last section «Closed by» that names the new ADR ([conventions](conventions.md)).
4. **`save_note`**, two times: first the new ADR, with a link to the old one, then the old one with its new status and section. In this order every link has a target when it is written. A refusal reads literally: it names the type, the target of the link, the required part or the path.
5. Read `notices` and `check` in each answer. When both are empty, the work is finished: the base is rebuilt.

Reading a project that is newly connected, through the agent alone:

1. **`bases`**: what is connected on the machine, with names and paths.
2. **`knowledge`**: see that the list is empty. This also says why `notes` comes back empty: nothing is declared, so there is nothing to read.
3. **`inside`**: see what lies in the project. It is the only tool that looks past what is declared, so it is the one to start with. To go deeper, call `inside` with `at`; `parent` in the answer leads back up.
4. **`declare`** on each path that **the person** chooses. The numbers beside the folders are facts. Which folders are knowledge the tool does not decide: a folder's name and its count are evidence on disk, and whether `docs/adr/` holds decisions is a question of what words mean, which takes a reader, not a rule ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)). A project can show `docs 228` beside `vendor 388`.
5. **`notes`**: read the result. **`check`**: see that the links lead somewhere and the built artefacts are in step.

## How to read a refusal

A refusal from a tool comes as text with `isError: true`. It is a result that the agent reads, not a protocol failure. A protocol failure, such as a tool that does not exist, is a JSON-RPC error, and the agent does not get it as an answer.

Five refusals are worth knowing by sight:

**`… is not under anything this base declared as knowledge`**: there is nowhere to write until the path is declared. That calls for `declare`, not for a way round.

**`this note names N target(s) that are not there`**: the targets are named one by one. The order of work is first the note that is linked to, then the note that links.

**`this base requires more of this note: …`**: the note lacks a part that the base declares in `required:`, and the refusal names the part. `vocabulary` lists the demands. A demand that carries `backlink` never gives this refusal: its faults come as notices.

**`path is not base-relative: …`**, **`path climbs out of the base: …`** and **`path does not resolve inside the base: …`**: an absolute path (or one with a backslash), a path with a `..` segment, and a path that a symbolic link takes out of the base. A write first asks whether the base is read-only here, reads the base's config and refuses a missing path. The first two of these refusals come next, before the question "is it inside what is declared": `kb/../../x.md` starts with a declared path and still goes two levels up.

**`… is a hidden path`**, **`… is an instruction file of an agent`** and **`… only a person changes that`**: an act that is the person's. Tell the person what the write or the change is, and stop.

## What the shell does not do

**It does not hand out the next free ADR number.** Bases number their decisions in different ways, and a tool that infers the pattern brings a rule of its own ([ADR-0013](../02-decisions/ADR-0013-memory-for-an-agent-loop.md)). An answer that needs a rule comes from a declaration in the base's config, not from a guess in the code.

**It does not build a reverse index** ("who links here"). `links` answers for one note at a time. For the reverse question, search the notes for the file name.

**It gives no resources, only tools.** A resource is content that the client itself puts into the context. Here every call is a question with an answer, and the base is a parameter of the call; a resource's URI has no place for that parameter except inside the URI itself.

**It does not draw and does not serve pages.** That is the server: `kbdd serve`.

## Links

- [The MCP contract](mcp-contract.md) — what a client may rely on
- [ADR-0013-memory-for-an-agent-loop](../02-decisions/ADR-0013-memory-for-an-agent-loop.md) — why the shell exists
- [ADR-0014-mcp-by-hand](../02-decisions/ADR-0014-mcp-by-hand.md) — why the protocol is written by hand, and what is implemented
- [ADR-0001-a-base-is-a-project](../02-decisions/ADR-0001-a-base-is-a-project.md) — knowledge is declared, not guessed
