/* The browser tests' `test` and `word`: a spec asks for the interface's words in
 * the language of the project it runs in, never for a literal.
 *
 * Two projects run every spec, `en` and `ru` (playwright.config.ts). The
 * fixtures declare no language, so `en` is what a base gets without a word; the
 * `ru` project is what a person's switch gives, and it is made here, before any
 * page script runs: an unset `kbdd:lang:*` key answers "ru", as if the person had
 * chosen Russian on every page. A key the test or the page sets answers what was
 * set, so a test of the switch still sees its own choice.
 *
 * Here rather than in the config because a config has no init scripts; and on
 * the `context` fixture rather than the page, so a second page the test opens
 * in the same context is Russian too. A spec takes `test` from this file, not
 * from "@playwright/test" (eslint.config.js refuses the other import), or the
 * `ru` project quietly runs in English.
 */
import { test as base, expect } from "@playwright/test";
import { isLang, sayer } from "../core/words/index.ts";
import type { Args, Key, Lang } from "../core/words/index.ts";

/* The project's language. A project named otherwise is a config mistake, said
   at once rather than read as English. */
export const lang = (): Lang => {
  const name = base.info().project.name;
  if (!isLang(name)) throw new Error(`project «${name}» is not a language of the interface`);
  return name;
};

/* A word of the interface, in the language the page under test speaks. */
export const word = <K extends Key>(key: K, ...args: Args<K>): string => sayer(lang())(key, ...args);

export const test = base.extend({
  context: async ({ context }, use, info) => {
    if (info.project.name === "ru")
      await context.addInitScript(() => {
        const read = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key: string){
          const value = read.call(this, key);
          return value === null && key.startsWith("kbdd:lang:") ? "ru" : value;
        };
      });
    await use(context);
  },
});

export { expect };
