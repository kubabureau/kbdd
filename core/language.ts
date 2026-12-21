/* What a base language is, and which one a base's notes are written in, told
 * by their letters.
 *
 * `language:` declares the base language in full: the language of the notes
 * and of what the tool writes into them. It may be any language a person
 * writes notes in, not only one the tool has words for (ADR-0019). A base
 * whose notes are in another script than it declares gets text from the tool
 * in the wrong language, and nothing else would say why. `kbdd check` says it
 * as a notice, not a fault: the declaration is the person's word, and this is
 * a measure.
 *
 * The measure is the share of Cyrillic letters among all letters of the notes'
 * prose (`text.ts`), so code, front matter and comments do not count. Over all
 * the notes together, not a vote of notes: a base of many short Russian notes
 * and a few long English ones is read as it is written.
 */
import { prose } from "./text.ts";

/* A base language: a BCP 47 language tag in its canonical form, such as `en`,
   `ru-RU` or `de`. A string and not `Lang`: `Lang` is the interface
   language, one of the tool's dictionaries, and which dictionary serves a base
   language is `wordsFor`'s answer, not the same value (ADR-0019). */
export type BaseLanguage = string;

/* The canonical form of a base language, or null when `raw` is none.

   Well-formedness and the canonical case are the platform's
   (`Intl.getCanonicalLocales`), so no list of languages is kept here. One
   rule is added: the language subtag has two or three letters, the ISO 639
   codes. BCP 47 also allows five to eight for languages yet to be registered,
   and none is; without the rule `english` would pass as a tag. */
export function canonicalLanguage(raw: unknown): BaseLanguage | null {
  if (typeof raw !== "string") return null;
  let canonical: string;
  try { [canonical] = Intl.getCanonicalLocales(raw); } catch { return null; }
  return canonical !== undefined && /^[a-z]{2,3}(?:-|$)/.test(canonical) ? canonical : null;
}

/* The languages the measure tells apart: the notes are one of these. */
export const TOLD = ["en", "ru"] as const;
export type Told = typeof TOLD[number];

/* Above this share of Cyrillic letters the notes are Russian. Russian prose
   carries Latin names and terms, so it reads well under all-Cyrillic; English
   prose carries next to none. */
export const RUSSIAN_SHARE = 0.3;

/* The declared base language, as it is declared, and the one the notes are
   written in, when the two differ. */
export interface Mismatch { declared: BaseLanguage; notes: Told }

const LETTER = /\p{L}/gu;
const CYRILLIC = /\p{Script=Cyrillic}/gu;

/* The share of Cyrillic letters among all letters of the texts' prose; null
   when they hold no letter at all. */
export function cyrillicShare(texts: string[]): number | null {
  let letters = 0;
  let cyrillic = 0;
  for (const text of texts){
    const said = prose(text);
    letters += said.match(LETTER)?.length ?? 0;
    cyrillic += said.match(CYRILLIC)?.length ?? 0;
  }
  return letters ? cyrillic / letters : null;
}

/* The base language the notes are written in, against the declared one; null
   when they agree, when there is nothing to measure, or when the declared
   language is one the measure cannot tell. Silent rather than wrong there:
   Cyrillic is Ukrainian as well as Russian, and Latin letters are German as
   well as English. A region or a script is the same language: notes
   in English agree with `en-GB`. */
export function mismatch(declared: BaseLanguage, texts: string[]): Mismatch | null {
  const told = TOLD.find((code) => declared === code || declared.startsWith(`${code}-`));
  if (told === undefined) return null;
  const share = cyrillicShare(texts);
  if (share === null) return null;
  const notes: Told = share > RUSSIAN_SHARE ? "ru" : "en";
  return notes === told ? null : { declared, notes };
}
