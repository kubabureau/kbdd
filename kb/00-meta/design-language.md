---
type: meta
updated: 2026-12-21
---

# Design language

One vocabulary for everything a person sees: the base page, the connection screen, the atlas. The point is not beauty but **recognisability**: every page the tool makes looks like one thing.

## Rule number one

**Values live only in `templates/styles/tokens.css`.** Every other layer refers to variables and contains no literal colour. A literal colour in another layer means that the layer does the tokens' work. No test holds this rule; review holds it.

## Token audit

A test audits the tokens. `core/tokens.ts` parses `tokens.css`, and `tests/tokens.test.ts` fails on two faults: a token that only the dark theme declares, and a token that is in no group. A group is a rule over names, not a list: a new token with a known stem finds its group by itself, and a token with an unknown stem fails the test instead of disappearing.

The audit is a unit suite, so it runs with every `npm test`.

## Layers

```
templates/
  base.html                the base page's skeleton
  connection-screen.html   the connection screen's skeleton
  styles/tokens.css        colours, themes, scales: the only source of values
  styles/reset.css         reset and the document body
  styles/frame.css         the page's frame: top bar, canvas, reader
  styles/components.css    buttons, chips, tabs: shared by the pages
  styles/typography.css    prose inside the reader
  styles/graph.css         the base map and the diagrams inside notes
  styles/surroundings.css  a note's surroundings, the second plane
  styles/connection-screen.css  the connection screen's own layer
  js/                      entry points and what both pages share: `boot.ts` for
                           the base page, `connection-screen.ts` for the screen
  page/                    the base page around a plane: bar, reader, menu
  planes/                  the planes: the base map and the surroundings
  connection-screen/       the parts of the connection screen
```

**The order of styles is declared; the order of scripts is derived.** CSS has no imports, and the cascade makes order part of the meaning. `LAYERS` in `shell/assemble.ts` declares the list for each page and puts the tokens first, because every later layer refers to them. Scripts are ES modules: each names what it needs, the order follows from that, and only the entry point is declared: each page names its entry when it calls `scripts()` in `shell/assemble.ts`. A missing layer or module is a build error, not a file that is passed over. See [ADR-0015-rings-typescript-react](../02-decisions/ADR-0015-rings-typescript-react.md).

The output is **one self-contained file**. The source is split, not the result: in the built `kb.html` a comment marks each layer, so the file can be read, with the comments that say why a rule is so.

## Vocabulary

**Colour.** A neutral base (`--bg`, `--panel`, `--ink`, `--muted`, `--line`), one accent (`--accent`, `--accent-soft`) and six JSON Canvas presets (`--c1`…`--c6`), muted to suit the palette, so that diagrams do not shout. A note type takes its colour from `color:` on the type in the base's `base.yaml`: a preset `'1'`–`'6'`, which is one of these six and follows the theme, or a hex. A type with no colour is the page's grey.

**Themes.** The light theme is set on the bare `:root`. The dark theme overrides **only tokens**, in two places: under `prefers-color-scheme` and under an explicit `data-theme`. No rule outside `tokens.css` knows which theme is active.

**Font.** The system interface font for everything, a monospace one for code and editing. Scale: `--text-xs` 10, `--text-sm` 11.5, `--text-ui` 12.5, `--text-h3` 12, `--text-body` 14.5, `--text-base` 15, `--text-h2` 17, `--text-h1` 25. Line height differs for the interface (`--leading-ui`, 1.6) and for prose (`--leading-prose`, 1.68).

The reader's prose and the editing field multiply their sizes by one multiplier, `--reader-scale`. The person who reads chooses it with the `A−` and `A+` buttons, in the browser's zoom steps, from 90 to 175 %. The choice is one for a browser, not one for a base: how big text must be is a fact about a person's eyes. `--reader-scale` is not a token but a knob: `typography.css` declares it, and the scale above does not change with it. Diagrams inside a note do not grow: their frames have fixed geometry.

**Rhythm.** Spacing `--sp-1`…`--sp-10` in steps of 4/8/12/16/24/32/48/64/96/128. Radii `--r-sm` 6, `--r-md` 9, `--r-lg` 12, `--r-pill`. The line measure is `--measure`, 66 characters: beyond it text is hard to read, so prose is limited, and tables, code and diagrams are not.

**Motion.** Three durations: `--motion-fast` 120 ms for the response to hover, `--motion-base` 180 ms for panels and `--motion-slow` 320 ms, which `tokens.css` declares and no rule uses. One curve, `--ease`.

## Principles

**This is a tool, not a showcase.** Density over decoration: a small interface type size, large prose, white space only where it helps reading.

**The base map is a canvas, the reader is a document.** On the canvas text selection is forbidden; in the reader it is allowed. On a canvas, a drag moves a node or draws the selection marquee, and a drag that also selects text fights both. The page refuses a selection outside its panels, except in a plane that declares `selectable`.

**Every action gives a visible response.** A press that changes nothing reads as a fault. So the theme switch has two positions: in a cycle of three, with the system theme as the third, one click under a dark system theme changes nothing on screen. For the same reason a click on an empty spot of the map clears the selection, and a press that the page cannot carry out says so in the status line.

**Geometry is checked in a browser, not by eye.** The unit suites have no layout engine. What depends on real geometry is held by the browser tests in `tests-e2e/`: the placement of labels, the reader beside the map, the minimap, the text size.

**A guess and a fact look different.** The marks `?`, `⚠`, `⌛` are part of the language, not decoration; see [entities-and-views](entities-and-views.md).

## Links

- [diagrams-as-data](diagrams-as-data.md) — what the pages draw, and from what
- [ADR-0017-the-page-is-planes](../02-decisions/ADR-0017-the-page-is-planes.md) — the page and its planes
