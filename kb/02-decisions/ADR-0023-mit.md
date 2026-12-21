---
type: adr
id: ADR-0023
status: accepted
updated: 2026-12-21
---

# ADR-0023 — kbdd is released under MIT

## Context

kbdd is built to be forked and extended ([ADR-0015](ADR-0015-rings-typescript-react.md)), and it is the memory of other tools, which read and write through its MCP shell ([ADR-0013](ADR-0013-memory-for-an-agent-loop.md)). The licence decides who may do that, and on what terms.

What the tool carries: at run time `yaml` (ISC); in the built page React and react-dom (MIT); for development esbuild (MIT), TypeScript and Playwright (Apache-2.0), and other tools under MIT.

## Options considered

**Apache-2.0.** The same freedom, with an explicit grant of patents and a NOTICE file. Not taken: the grant protects against a risk that this tool does not carry.

**A copyleft licence, GPL or AGPL.** It keeps forks open and stops a closed copy. Not taken: tools under other licences read and write through the MCP shell. A copyleft memory puts their terms in doubt and keeps companies from taking it up.

**A source-available licence.** It keeps commercial use for one party. Not taken: it is not open source, and the tool is an open project.

**MIT.** Taken. It is short, known to everybody, and compatible with every dependency above. Anybody may fork the tool, build on it and sell what they build, which is the point of a tool that grows by forks and extension points. It grants no patent licence; for a tool with no patents that is no loss.

## Decision

**kbdd is released under the MIT licence.** `LICENSE` holds its text and the copyright line, and `package.json` names `MIT`. The licence covers the code and the tool's own base in `kb/`.

**A page carries kbdd's licence and the notices of what it embeds.** MIT asks that its copyright and permission notice go with every copy, and a page is a copy that travels alone: one file, with no `LICENSE` beside it. A page's script holds kbdd's own modules, so their part of the script ends with the full text of `LICENSE` (`pagePart()` in `shell/bundler.ts`); a page with no React carries it too. The React chunk keeps React's own `@license` headers and ends with the full licence texts of the packages in it (`notices()` in `shell/bundler.ts`). The packages are read from what the bundler puts in, so a dependency that React gains is not missed.

**The package carries the text of the licence.** `npm run dist` copies `LICENSE` into the package ([ADR-0016](ADR-0016-the-package-carries-the-page-built.md)), and `tests/dist.test.ts` holds that the file is there and that the manifest names the licence it grants. The package also carries the licence texts of what its pages embed, as `THIRD-PARTY-NOTICES`.

## Consequences

- A dependency that ships in the package or in the built page has a licence compatible with MIT. A copyleft dependency at run time needs a decision of its own.
- A new dependency is checked for its licence before it is added.
- A page, a snapshot and the package are each a complete copy in the sense of the licence: none of them needs a second file. `tests/bundle.test.ts` holds kbdd's licence in every page's script and the headers and licence texts in the React chunk, and `tests/dist.test.ts` holds the licence and the notices in the package.
