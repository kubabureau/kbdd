---
type: adr
id: ADR-0019
status: accepted
updated: 2026-12-21
---

# ADR-0019 — The interface speaks English and Russian; a base declares any language

## Context

The tool makes three kinds of text, and each belongs to somebody else.

**What a page shows:** buttons, hints, the status line. A person reads it, and the person has a language.

**What the tool writes into a base's files:** the comments of a new `base.yaml`, a table of measurements, the header of the layout file. It lands in the base, and the base has a language, which can be any language a person writes notes in.

**What the CLI and the MCP shell print.** Scripts and agents read it, and they must read the same words for every base.

## Options considered

**One language for the interface.** Not taken: the interface has two first-class languages, English and Russian.

**Dictionaries as YAML, loaded at build.** A loader can fail a build on a half-translated dictionary. Not taken: a mistyped key is then found only by a test that scans the code, and the tool's own words are data, not code that the compiler checks.

**The base alone chooses the language of its page.** Not taken: a person who opens a base in a language they do not read cannot read the interface.

**The person alone chooses.** Not taken: the text that the tool writes into a base needs the base's language, whoever looks at the page.

**A dictionary for each language a base declares.** Not taken: a base language is the person's, and the set is open. A dictionary is the tool's code, and each one costs a translation of every word and a run of the browser tests.

**Any string as a base language, or a list of languages kept in the tool.** Neither is taken. With any string, `english` or a typo passes, and nothing says that the base declares no language. A list is a closed set again.

**The CLI and the MCP shell in the base language.** Not taken: the output of `kbdd check` and the answers of the shell are contracts ([ADR-0021](ADR-0021-versions.md)), and they must not change with a base.

**An English sentence of refusal on a page, as a named limit.** Not taken: it is a string past the dictionary on a page that has two languages.

**Dictionaries in code, a base language that is any tag, English for machines, and a refusal that travels as a code.** Taken.

## Decision

**The interface's words are TypeScript objects in `core/words/`.** `en.ts` is the source of the keys, and `ru.ts` is checked against it: a missing word, an extra one, a mistyped key or a word with other parameters is a type error. The words belong to the tool and are its code.

**A base declares its language in `language:` of `base.yaml`:** any canonical BCP 47 tag whose language subtag has two or three letters, such as `en`, `ru`, `de` or `pt-BR`. The default is `en`. The platform checks the tag (`Intl.getCanonicalLocales`), so no list and no dependency is needed. A tag that is not canonical, such as `EN` or `en-us`, is refused with its canonical form named. It is not corrected in silence: the file says what the tool uses.

**The base language and the interface language are two notions.** In code they are `BaseLanguage`, a string, and `Lang`, one of the dictionaries, and the compiler does not let one stand for the other.

**One rule chooses the words for a base language: `wordsFor` in `core/words/index.ts`.** It takes the dictionary of the tag's language subtag when the tool has one, else English. The text the tool writes into a base takes these words. A page opens in them too, unless the person has a kept choice for that page.

**A person can switch the interface language of a page.** The switch never changes what the tool writes into a base.

**The CLI and the MCP shell speak English, whatever a base declares.** Data that the CLI prints back stays as it is in the data.

**A refusal is a code with its parameters and its English sentence** (`Refused` in `core/refusal.ts`). The CLI and the MCP shell print the sentence. The server sends a page the code, and the page says `refusal.<code>` from its dictionary. The list of codes is one type, and the compiler refuses a code that has no word.

**`kbdd init --language` takes what `language:` takes**, by the same function. A command that refuses what a base accepts gives two answers to one question. A base made on the connection screen declares the interface language that the screen shows.

**Three guards hold the rule.** ESLint refuses text and the literals of `aria-label`, `title`, `placeholder` and `alt` in TSX. A test finds Cyrillic outside `core/words/ru.ts`. The browser tests run in both languages.

## Consequences

- A new word is a key in `en.ts` and the same key in `ru.ts`. A new refusal that can reach a page is a code and two words.
- The build sends data, not words, wherever a page shows text. A collapsed base on the atlas is counts that the page words.
- A base in a language with no dictionary gets English comments in its `base.yaml` and an English page. This is a fallback, not a translation.
- Where the reason of a refusal is what `kbdd check` finds, the page words the frame and quotes the findings, which stay English.
- The browser tests take about two times as long.
- An English literal that plain TypeScript hands to a DOM helper passes both guards. Review finds it.

## Links

- [Conventions](../00-meta/conventions.md) — the language this base is written in
- [ADR-0020](ADR-0020-server-statuses.md) — how a refusal reaches a page
