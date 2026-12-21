/* The languages of the interface: `sayer`, the one place that turns a key into
 * a word; `wordsFor`, the one rule for which dictionary serves a base language;
 * `startingLang`, the one rule for which language a page opens in; and
 * `createLang`, the one store a page switches. Nothing else decides about
 * language; `core/` stays pure, so the page and the build that writes text into
 * a base both use it.
 */
import { en } from "./en.ts";
import { ru } from "./ru.ts";
import type { BaseLanguage } from "../language.ts";

export type Lang = "en" | "ru";
export const LANGS: readonly Lang[] = ["en", "ru"];
export function isLang(x: unknown): x is Lang {
  return typeof x === "string" && (LANGS as readonly string[]).includes(x);
}

export type Key = keyof typeof en;
/* For a key read from a template rather than written in code, which the
   compiler cannot check. */
export function isKey(x: string): x is Key {
  return Object.hasOwn(en, x);
}
/* What `ru` has to satisfy: the same keys, and for a word with a parameter the
   same function type. */
export type Words = { [K in Key]: typeof en[K] extends string ? string : typeof en[K] };
/* Empty for a string, the parameter object for a function. */
export type Args<K extends Key> = typeof en[K] extends (p: infer P) => string ? [P] : [];
export type Say = <K extends Key>(key: K, ...args: Args<K>) => string;

const DICTIONARIES: Record<Lang, Words> = { en, ru };

export function sayer(lang: Lang): Say {
  const words = DICTIONARIES[lang];
  return (key, ...args) => {
    const word = words[key];
    /* The cast: TS cannot tie a generic key to its own value type here. */
    return typeof word === "function"
      ? (word as (p: unknown) => string)(args[0]) : (word as string);
  };
}

/* The interface language whose words serve a base language: its dictionary
   when the tool has one for the language, whatever region or script the tag
   adds, else English (ADR-0019). Both the page that opens in the base language
   and the text the tool writes into a base take their words from here. */
export function wordsFor(language: BaseLanguage): Lang {
  const primary = language.split("-")[0];
  return isLang(primary) ? primary : "en";
}

/* The language a page opens in: the person's kept choice, else the words for
   what the base declared. The kept choice may be anything — a value written by
   hand, a language the tool has no words for — so it is not trusted until it
   is a language. The declaration is the build's own and is taken as it is. */
export function startingLang(kept: unknown, declared: BaseLanguage): Lang {
  return isLang(kept) ? kept : wordsFor(declared);
}

/* The language a page speaks while it is open, and the person's switch of it.
   `t` is one function for the store's life that always speaks the current
   language, so a part may hold it; a part that shows words subscribes, to draw
   again on a switch. Where the choice is kept is the page's entry's. */
export interface LangStore {
  lang(): Lang;
  readonly t: Say;
  set(next: Lang): void;
  subscribe(run: () => void): () => void;
}

export function createLang(initial: Lang): LangStore {
  let lang = initial;
  let say = sayer(lang);
  const listeners = new Set<() => void>();
  const t: Say = (key, ...args) => say(key, ...args);
  return {
    lang: () => lang,
    t,
    set(next){
      if (next === lang) return;
      lang = next;
      say = sayer(next);
      for (const run of listeners) run();
    },
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
  };
}
