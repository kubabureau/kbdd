---
type: adr
id: ADR-0014
status: accepted
updated: 2026-12-21
---

# ADR-0014 — The MCP protocol is written by hand

## Context

The MCP shell ([ADR-0013](ADR-0013-memory-for-an-agent-loop.md)) speaks a protocol that has an official SDK, `@modelcontextprotocol/sdk`. The question is whether to take the SDK or to write the protocol.

Three facts decide it.

**The price.** The SDK depends directly on `express`, `hono`, `cors`, `jose`, `ajv`, `zod` and more, against the one dependency of the tool. Almost all of them serve HTTP transports, OAuth and rate limits. The shell has none of these: it speaks over a pipe to a process on the same machine, started by the client that owns it.

**The promise.** The installed package has one dependency, `yaml` ([ADR-0016](ADR-0016-the-package-carries-the-page-built.md)). A tree of packages for transports that the shell does not have is another promise.

**The surface.** A server that offers only tools answers four messages: `initialize`, `notifications/initialized`, `tools/list` and `tools/call`. The transport is JSON-RPC 2.0 over stdin and stdout, one message on each line.

## Options considered

**The SDK.** The protocol is somebody else's to maintain, it follows the specification by itself, and the schemas are validated. Not taken: everybody who installs the tool pays the price above, also a person who never starts the shell.

**The SDK with the parts that are not needed removed.** Not taken: there is no way to take a package's dependencies in pieces.

**The protocol by hand.** Taken. The framing and the answers are one short file, with no new dependency.

The tests make the same choice on the same grounds: `tests/harness.ts` is not a test framework, because a framework adds a dependency, a vocabulary and a reporter, and takes away the property that a suite is a file to read from top to bottom.

## Decision

**The protocol is in `shell/rpc.ts`, and that module does not know that a base exists.** It holds two things: what a message is answered with, and how messages are cut out of a stream. The tools are in `shell/mcp.ts`. So the framing is tested without a base, and the tools without a pipe.

**The limits of what is implemented are named:** `initialize` with the negotiation of a version, `notifications/initialized`, `tools/list`, `tools/call`. There are no resources, no prompts, no sampling, no cancellation and no pagination. When one is needed, it arrives as code, and it shows as a change, not as a setting.

**The client proposes the version of the protocol.** The server returns a version it knows as it is given. To one it does not know, it answers with its newest, as the specification asks, and the client decides whether to go on.

**Answers are written in the order in which the messages arrive.** The specification allows any order; a queue costs one promise and removes every question about what came first.

## Consequences

- The environment does not grow: one dependency at run time.
- The protocol is checked here, not by a package. `tests/rpc.test.ts` holds the framing and the answers, and `tests/mcp.test.ts` holds a real exchange over a pipe.
- A change of the specification is the tool's concern. The part in use is the same in every protocol version that the server names (`SPOKEN` in `shell/mcp.ts`); when it changes, the news comes from a client, not from an update of a package.
- A protocol of one's own invites one more method "because it is ours anyway". The named limits make such an addition visible. `shell/rpc.ts` holds no method that the specification does not have, and no knowledge of a base.
- This is not a decision that the SDK is bad. For a server with an HTTP transport and authorisation it is the right choice. The decision stands on two grounds, a small surface and one transport. When HTTP, streamed output, resources or prompts are needed, the count is made again; the hand-written protocol is not extended to cover them.

## Links

- [The MCP contract](../00-meta/mcp-contract.md) — what the tools take and answer
- [Working with a base through MCP](../00-meta/working-with-mcp.md) — how a client connects the shell
