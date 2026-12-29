# Changelog

What changed in each version of kbdd, newest first. The rule for version numbers and the form of this file are [ADR-0021](kb/02-decisions/ADR-0021-versions.md).

Every version has exactly one section `### Bases`. It tells an installer, which reads this file between the installed version and the new one, what the new version does to the bases it checks. The section is the line `None.`, or a list in which every item is one line that starts with one of three labels:

- `**red:**` a base that passed `kbdd check` fails it after the update, with no edit to its notes. The item holds `Migration: ` and, after it, what to change in a base. This is a major version (a minor one while the version is 0.x).
- `**opt-in:**` a new optional key or rule. A base that does not use it is not affected.
- `**eased:**` a rule is softer. A base that failed `check` may pass it.

The other sections (`Added`, `Changed`, `Fixed`, `Removed`) are for people and have no fixed form.

## [0.10.1] - 2026-12-29

### Bases

None.

### Fixed

- A link that carries its own page or script (`data:`, `vbscript:`, `blob:`, `filesystem:`) never opens in the reader, as one of `javascript:` does not. A space before the address, `[x](< javascript:…>)`, no longer gets any of them past the reader. In the browsers tried no such link ran anything.

## [0.10.0] - 2026-12-25

### Bases

- **red:** a link that names a section is checked to the section: `[x](note.md#heading)`, and `[x](#heading)` for the note itself, is a broken link when the note has no heading the reader finds by that name ([ADR-0025](kb/02-decisions/ADR-0025-a-link-names-its-section.md)). `kbdd check` printed nothing for it, and the reader opened the note at its top. Migration: run `kbdd check`; for each line under which it says "a section its note does not have", write the link's section as the heading reads (lower case, spaces as `-`, punctuation dropped; a second heading alike is `name-1`), or put the heading back. A section named by an HTML anchor (`<a name="x">`) is not a heading: link to the heading above it, or to the note alone.
- **red:** a link whose text is an image, such as a badge `[![alt](badge.svg)](note.md)`, is read as a link to its target; it was read as a link to the picture. A base in which such a link leads to a note that is not there fails `kbdd check`. Migration: run `kbdd check` and correct the target of each link it names, or write the note.
- **eased:** an image, `![alt](src)`, is not a link: `kbdd check` asks nothing of its source, and the map draws no edge for it. A base that failed for `![alt](missing.md)` passes ([ADR-0026](kb/02-decisions/ADR-0026-the-reader-shows-images.md)).
- **eased:** a heading that ends in an id of its own, `## Name {#id}`, is read with the id apart from its name: a required section under such a heading is found, and a link to `#id` leads to it. The id was read as part of the heading's text.
- **opt-in:** the connections base may say `categories:`, how a person sorts the bases of this machine ([ADR-0027](kb/02-decisions/ADR-0027-a-person-sorts-the-bases.md)). A registry without it is not affected.
- **red:** a base that says `categories:` about itself is refused, as one that says `read-only:` is; the key was ignored before. Migration: take the key out of the base's own `base.yaml`, and write it in the connections base.

### Added

- The connection screen offers a choice of a category and shows a project as one row with a switch between its bases, when the connections base says `categories:`. `kbdd bases --json` and the MCP tool `bases` carry `category`, `project` and `side`.
- The reader shows the images a note names, `![alt](src)`, and a badge, an image inside a link: from the web (`http:`, `https:`), from the note itself (`data:image/`) and from a file of the project, found from the note as a link is. Any other source shows the image's alt. The reader showed `!` and a link.
- The server hands the page of an open base the project's images at `/<base>/file/<path>`: image files inside the base, and nothing else. `kb.html` loads them from the folder around it.
- The MCP tool `check`, and the `check` in the answer of `save_note`, carry `no_section`: the pairs of `broken` whose note is there and lacks only the section the link names. `save_note` and a save on the page refuse a note with such a link, as they refuse a link to a note that is not there.

### Fixed

- A connections base that cannot be read, for example one saved half-way, is told on the connection screen. The server ended.
- "Fit" on the map fits it into the part of the window that shows: beside the reader when a note is open at the edge, not under it. It keeps a margin on every side, so on the atlas the border of a base's area is not cut by the edge of the window.

### Changed

- A page asks the web for an image that a note names there, when that note is read. A built page still asks the network for nothing of its own, and `SECURITY.md` says which request is left.

## [0.9.0] - 2026-12-22

### Bases

- **eased:** on a file system that tells Unicode normal forms apart, as Linux's do, `kbdd check` finds a file that a link names in another normal form than the disk holds; it reported such a link as broken.
- **eased:** a base whose only fault is a stale reading of its neighbours passes `kbdd check`: a measurement's block that is behind because a neighbour changed is a notice under the word `stale`, not drift, and `kbdd build` refreshes it ([ADR-0024](kb/02-decisions/ADR-0024-a-stale-reading-is-not-drift.md)). A diagram out of step with the base's own data is drift as before.

### Added

- The MCP tool `check`, and the `check` in the answer of `save_note`, carry `stale_readings`: the notes whose reading of the neighbours is behind them.

### Changed

- A link into a name that no base connected here declares is said in those words, in the notice at a save and in the title the reader gives the link; neither says that a base is missing from the machine.
- The refusal of a path in `bases:` says to name the neighbour by the name it declares for itself.
- The package's README starts at its heading, as npm shows it.

### Fixed

- A page builds from any working folder: the licences of what it embeds were looked for at a path joined to the working folder, and a run from a shallow folder failed.
- The licence of an embedded package is read from that package's own folder, nested or placed by pnpm.

### Removed

- The design tokens no page reads: the spacing scale `--sp-1`…`--sp-10`, `--accent-strong`, `--accent-press` and `--motion-slow`.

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
