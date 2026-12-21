---
type: adr
id: ADR-0020
status: accepted
updated: 2026-12-21
---

# ADR-0020 — The server answers with the status that fits the refusal

## Context

A page asks the local server to write a note, to connect a base, to export a selection. The server can refuse. The page says the refusal in its own words, so the refusal travels as a code ([ADR-0019](ADR-0019-words-and-languages.md)).

A refusal is not always the fault of the one who asks. A base can be absent from the server, the server can fail, a base can be read-only on this machine. HTTP has a status for each of these meanings, and some clients read only the status: a script, a generic HTTP library.

## Options considered

**Status 400 for every refusal, with the code in the body.** One rule, and the page needs no more. Not taken: a client cannot tell "you asked wrong" from "not found" or "the server failed" without reading the code, and HTTP has a status for each.

**A bare English sentence for what is not the asker's fault.** Not taken: the sentence reaches a page past the dictionary.

**The standard status of each meaning, and the code in the body.** Taken.

## Decision

**A refusal to a page's request is a code with the status of its meaning.** The body is `{ refused, params, text }` (`answerOf` in `core/refusal.ts`), and the server sets the status (`refusal` in `shell/serve.ts`):

| Status | When |
|---|---|
| 404 | the base is not there or not open: `base-not-open` for a write, an export or a reveal; `unknown-base` for a question about a folder |
| 400 | a refused request: a refusal that the server or the core raises and that has no status of its own, such as a path outside the base or an export with nothing selected |
| 403 | `base-read-only`: a write into a base that this machine connected read-only ([ADR-0012](ADR-0012-read-only-connection.md)) |
| 413 | `body-too-large`: a body over the limit |
| 500 | a failure of the server: `server-failed`, with the server's own words in the parameter `why` |

**A refusal with no status of its own is 400. A code that has one keeps it on every route.** `base-read-only` is 403 whatever its route gives to other refusals.

**403 is the status of a read-only base, for these reasons.** The request is understood, the base is there and open, and the write is not permitted. To send the request again does not help: the connection must change first. 400 says "you asked wrong", and the request is correct. 404 says "not there", and the base is there. 409 says that the client can resolve a conflict and send again, and the client cannot resolve this one.

**The acts of the connection screen, `POST /bases`, answer 400 for every failure**, a body that is not JSON and a failure of the server included. Only a code with a status of its own keeps it.

**An error that is not a refusal becomes `server-failed`.** A write or an export that fails after its own checks answers 500 with the code of what failed.

**A page load that fails is answered in words, not in JSON.** A request for a base page, for the atlas or for an address the server does not have has no page to say a code. The server says the refusal itself, as plain text, in the language of the connections base: 404 with `not-here`, 500 for a failure while it builds the page.

**Nothing reaches a page of this server as a bare sentence, with one exception.** The guard that stands before every request (`intruder` in `shell/serve.ts`) answers in English sentences: 421 for a request to a name that is neither an address nor `localhost`, 403 for a request from a page of another site, 415 for a body that is not `application/json`. A page of this server sends none of these requests. A person who opens the server by a name reads the 421 sentence, and it names the address to use.

## Consequences

- A client that reads only the status reads the right meaning.
- A page says every refusal in the person's language, a failure of the server included. Only the server's own reason in `why` stays English.
- A new route chooses the status of each refusal it can send. A new refusal with a meaning of its own gets its status in one table, `OWN_STATUS`.
- If an answer of the guard ever reaches a page of this server, it needs a code and words.

## Links

- [ADR-0019](ADR-0019-words-and-languages.md) — the code and its words
