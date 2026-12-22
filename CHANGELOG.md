# Changelog

What changed in each version of kbdd, newest first. The rule for version numbers and the form of this file are [ADR-0021](kb/02-decisions/ADR-0021-versions.md).

Every version has exactly one section `### Bases`. It tells an installer, which reads this file between the installed version and the new one, what the new version does to the bases it checks. The section is the line `None.`, or a list in which every item is one line that starts with one of three labels:

- `**red:**` a base that passed `kbdd check` fails it after the update, with no edit to its notes. The item holds `Migration: ` and, after it, what to change in a base. This is a major version (a minor one while the version is 0.x).
- `**opt-in:**` a new optional key or rule. A base that does not use it is not affected.
- `**eased:**` a rule is softer. A base that failed `check` may pass it.

The other sections (`Added`, `Changed`, `Fixed`, `Removed`) are for people and have no fixed form.

## [Unreleased]

### Bases

- **eased:** on a file system that tells Unicode normal forms apart, as Linux's do, `kbdd check` finds a file that a link names in another normal form than the disk holds; it reported such a link as broken.
- **eased:** a base whose only fault is a stale reading of its neighbours passes `kbdd check`: a measurement's block that is behind because a neighbour changed is a notice under the word `stale`, not drift, and `kbdd build` refreshes it ([ADR-0024](kb/02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)). A diagram out of step with the base's own data is drift as before.

### Added

- The MCP tool `check`, and the `check` in the answer of `save_note`, carry `stale_readings`: the notes whose reading of the neighbours is behind them.

## [0.8.0] - 2026-12-22

### Bases

None.

### Added

kbdd keeps the notes of a base and their diagrams in agreement with one source of truth. A base is a project that declares what it knows in `.kbdd/data/base.yaml`; the tool builds the diagrams into the notes, checks links, types and required parts with `kbdd check`, serves a page of the base and of every base connected on the machine with `kbdd serve`, and gives an agent the same base through an MCP shell with `kbdd mcp`. The page and the package carry kbdd's licence and the full licences of what they embed.

### Removed

- The `base.yaml` keys `skip`, `closing` and `styleguide` are not read. The tool reads the keys it names and ignores every other key, these three included.
- The block marker `diagen:` is not read. Only `kbdd:begin` and `kbdd:end` fence a built block; a note that carries another fence gets the block appended beside it.
- The page reads a map draft only under its own key and in its own form, and `?plane=around` in an address names no plane.
- `tokens.css` holds no display face, no type size above `--text-h1` and no hero or lead measure: no page of the tool reads them.
