---
type: adr
id: ADR-0013
status: accepted
updated: 2026-12-21
---

# ADR-0013 — kbdd is memory for someone else's agent loop, through an MCP shell

## Context

To open a project that is not prepared for the tool takes two kinds of work.

**Evidence** is free and holds no guess: which folders hold markdown and how much, what they are called, which frontmatter keys the notes write, where the links lead.

**Reading** is the step that no list of rules takes: that `docs/adr/` holds decisions, that `ideas/` and `features/` are half about one thing. It is a question about what words mean, and each project has words of its own. Reading needs a model. So the question is whose model it is, and where it runs.

Other tools are made of models entirely: a tool that puts one question to several agents with different roles, for example, and gives a person the options to decide on. Its answers must lie somewhere a month later, with types, required parts and checked links.

## Options considered

**The tool calls a model itself.** A person connects a project and gets an analysis. Not taken: the price is a key, a bill, a dependency on the network, and prompts that are code to maintain. It also competes with the makers of models, who have far more means.

**No model anywhere; a person declares everything by hand.** Cheap and honest. Not taken as the whole answer: it ends at a project with a hundred and fifty files and an empty list beside them.

**An agent tool built into kbdd.** Not taken: kbdd gets the key, the bill and the network, and the memory and the adviser become one program. Who writes what is then a matter inside the code, not something a base declares.

**An agent tool with a store of its own.** Not taken: it needs what kbdd holds already, which is note types, required parts, a refusal before the write, links and their check. Its own store repeats this worse, and apart from the bases where the person's other decisions lie.

**kbdd in the agent loop that the person has, through an MCP shell; an agent tool is one more client.** Taken. An agent that can read the evidence sits in the same terminal already. The value is in extending the tools a person uses, not in one more tool beside them.

## Decision

**The person's agent does the reasoning. The tool calls no model, neither its own nor anybody's.**

**The interface for an agent is an MCP shell over the same core** (`kbdd mcp`). It is thin, as the server and the CLI are: it holds no rule of its own. A rule that is in the shell and not in the core is a defect.

**A rule about the content of a base is one rule on both sides:** a type outside the declared types, a link that leads nowhere, a required part. Where the shell refuses a note for one of these, `kbdd check` is red for the same note written by hand. Beyond that the two are not one set. A write is also refused for reasons that are about the act of writing, which `kbdd check` never meets: a path outside declared knowledge, a base connected read-only, a path that only a person writes, a note on disk that is not UTF-8. And `kbdd check` is red for one thing that a save only gives notice of, a demand with `backlink` ([ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md)).

**The tool gives evidence and holds the rules.** The evidence is facts from disk, and none is a guess: what is connected, the notes, a note, the vocabulary, what lies in a folder, where a note's links lead, what `kbdd check` finds. The rules are a refusal with a clear sentence before the file changes, not a red check at the end of a session. There is no call that asks "may I write this": it is a way not to write.

**A write through the shell is the whole act:** the note is admitted and written, its notices are given, and the base is built and checked. The agent gets all of it in one answer. Writing and building are two acts only for a person who remembers that they are linked.

**The base is an argument of every call:** a path, a connection word or a declared name. An agent has no working folder and no way to learn a path, so `bases` names what is connected.

**An agent writes under the rules a person writes under**, with a few acts kept for a person ([ADR-0012](ADR-0012-read-only-connection.md)). What an agent proposes about a base, such as a path to declare as knowledge, goes into the base's own declaration ([ADR-0001](ADR-0001-a-base-is-a-project.md)), where the person reads it in a diff.

**An agent tool is a client like any other.** It reads with `notes` and `note` and writes with `save_note`. Its formats are note types of its own base, and what each format must carry is the `required:` of that base ([ADR-0010](ADR-0010-a-base-declares-what-a-note-carries.md)). A demand of such a base, for example that a note of the type `position` carries the section "Grounds", is then not prose: `save_note` refuses the agent before the write.

**No capability is added for a client in advance.** A client that needs what the shell cannot do shows a real case, and that case gets a decision.

**The shell is local and has no authentication.** It speaks over a pipe to a process on this machine, started by the client that owns it.

**The shell is a contract.** An outside tool that calls a renamed tool or argument breaks in silence. [The MCP contract](../00-meta/mcp-contract.md) says what a client may rely on, and the version says when it changes ([ADR-0021](ADR-0021-versions.md)).

## Consequences

- The environment does not grow: no key, no bill, no network. Node is the only requirement ([ADR-0015](ADR-0015-rings-typescript-react.md)).
- The tool is not smart, and this is said aloud. The intelligence is the agent's; what the tool gives is a base that can be read and rules that hold.
- The value depends on a surface that is not the tool's: MCP and the clients that speak it. Without an agent, the tool is a reader with a check. This is a real weakness of the decision.
- To show the tool at full value takes an agent beside it.
- The shell does not answer a question that needs an undeclared rule. The next free number of a decision is an example: bases number their decisions in different ways, and a tool that infers the pattern brings a rule of its own.
- A model inside the tool is not ruled out for ever. It needs a reason of its own, such as evidence that is not enough for a user who has no agent, and a new decision.

## Links

- [Working with a base through MCP](../00-meta/working-with-mcp.md) — the tools, a call, a refusal
- [The MCP contract](../00-meta/mcp-contract.md) — what a client may rely on
- [ADR-0014](ADR-0014-mcp-by-hand.md) — how the protocol is implemented
