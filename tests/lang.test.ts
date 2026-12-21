/* The language a page opens in and the store it switches, without a browser.
 *
 *     node tests/lang.test.ts
 *
 * The base page's host and the connection screen both start from `startingLang`
 * and switch a `createLang` store, so the rule and the store are tested once,
 * here. */
import "./machine-guard.ts";
import { createLang, startingLang, wordsFor } from "../core/words/index.ts";
import { ok, report } from "./harness.ts";

/* The rule: a kept choice wins when it is a language, the declaration when the
   kept one is not, English when the tool has no words for the declaration. */
ok("a kept choice that is a language wins over the declaration", startingLang("ru", "en") === "ru");
ok("a kept choice that is not a language is ignored", startingLang("de", "ru") === "ru");
ok("with nothing kept the declaration is taken", startingLang(null, "ru") === "ru");
ok("with neither a language of the interface, English", startingLang("de", "fr") === "en");
ok("a kept value is a language only as written", startingLang("RU", "de") === "en" && startingLang(7, "de") === "en");

/* A base may declare any language; the interface speaks it where the
   tool has its words, by the language and not by the region, and English where
   it has none. */
ok("a base language with a dictionary is spoken", wordsFor("ru") === "ru" && wordsFor("en") === "en");
ok("a region or a script does not change the dictionary",
   wordsFor("ru-RU") === "ru" && wordsFor("en-GB") === "en" && wordsFor("ru-Latn") === "ru");
ok("a base language with no dictionary is spoken in English", wordsFor("de") === "en" && wordsFor("rue") === "en");
ok("a page of such a base opens in English", startingLang(null, "de") === "en");
ok("and a page of a Russian base with a region opens in Russian", startingLang(null, "ru-RU") === "ru");
ok("a kept choice still wins over a base language with no dictionary", startingLang("ru", "de") === "ru");

const lang = createLang("en");
const t = lang.t;
ok("the store starts in the language it is given", lang.lang() === "en" && t("connection_screen.bases") === "Bases");
let heard = 0;
lang.subscribe(() => { heard++; });
lang.set("ru");
ok("a switch is heard once", heard === 1, String(heard));
ok("and the same `t` now speaks the new language", lang.lang() === "ru" && t("connection_screen.bases") === "Базы");
lang.set("ru");
ok("setting the language it already speaks is not heard", heard === 1, String(heard));
const off = lang.subscribe(() => { heard += 10; });
off();
lang.set("en");
ok("a listener taken off is not told", heard === 2, String(heard));
ok("a word with a parameter is put together in the language", t("connection_screen.connected", { n: 2 }) === "2 connected");

report();
