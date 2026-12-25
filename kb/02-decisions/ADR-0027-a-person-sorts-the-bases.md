---
type: adr
id: ADR-0027
status: accepted
updated: 2026-12-25
---

# ADR-0027 — A person sorts the bases of a machine in the connections base

## Context

A machine can hold forty bases. The connection screen shows them as one list, in the order they were connected. A person looks for a base by whose it is and what it is about: a tool, a personal base, the work of a client. One project can have several bases, for example one that anyone may read and one that is never published. They have different names, because two connected bases that declare one name resolve to neither ([ADR-0007](ADR-0007-links-across-bases.md)), and in the list they look like strangers.

A script that reads `kbdd bases --json` has the same question and no answer to it but the names.

## Options considered

**A key in the base's own `base.yaml`.** Not taken: whose a base is and what stands beside it is a fact of the machine it is on. In a published base the key would tell a stranger of bases that they cannot see.

**The tool reads the category out of the name,** for example the ending `-internal`. Not taken: that is one person's rule for names. For anyone else the screen would group bases by accident, and nothing on it would say why.

**One name for the bases of a project,** told apart by the tool. Not taken: every link would have to say which of the two it means, and ADR-0007 has refused that.

**A block in the connections base, written by the person.** Taken: a connection is a fact of this machine, and so is the place a person gives it ([ADR-0006](ADR-0006-one-machine-many-bases.md)).

## Decision

**The connections base may say `categories:`.** A category holds a list of bases, or a mapping from a project to its bases. A project holds one word, a list, or a mapping from a side to a word. The words are the words of `bases:`.

```yaml
categories:
  tools:
    kite: {public: kite-public, internal: kite-internal}
    shop: shop
  personal: [garden, poems]
```

**The names of categories, projects and sides are the person's own.** The tool knows none of them, translates none and gives none a meaning.

**The connection screen shows a project as one row,** under the project's name, with a switch between its bases. Above the list stands a choice of a category. A base that is filed nowhere keeps its own row, and the choice has a word for these. A registry without `categories:` gives the screen as it was.

**`kbdd bases --json` and the MCP tool `bases` carry `category`, `project` and `side`,** each null where the registry does not say it.

**It is a way to look at the list and nothing more.** No link, no check, no write and no command asks it. A base is still named by its word, its declared name or its path.

**A word that nothing is connected under is passed over,** where `read-only:` refuses one ([ADR-0012](ADR-0012-read-only-connection.md)). There a typo leaves a base writable. Here it leaves a base without a category, and the screen shows that.

**A block that cannot be read sorts nothing and stops nothing.** One base in two places is such a fault, because nothing says which place is meant; so is a shape that is not the one above. The connection screen and `kbdd bases` say why, and the list stands as if there were no block. A person writes the block by hand, and a refusal would take every command with it, `kbdd disconnect` included, for a thing that no command asks. This holds for what the block says. A line that is not YAML, or one category written twice, makes the whole file unreadable, as a slip anywhere else in it does. A name with nothing after it is a line not finished yet, and holds nothing.

**The order is the person's,** of the categories, the projects and the sides, as the file writes them.

**A base that says `categories:` about itself is refused,** as one that says `read-only:` is.

## Consequences

- A person writes the block by hand. No command and no tool edits it, so an agent cannot sort the bases with the kbdd tools.
- A base that is disconnected and connected again under the same word comes back to its place.
- The choice of a category and of a side lives in the open screen and is gone with it.

## Links

- [The MCP contract](../00-meta/mcp-contract.md) — the answer of `bases`
- [ADR-0006](ADR-0006-one-machine-many-bases.md) — the connections base
