/* Which base language a base's notes are written in.
 *
 *     node tests/language.test.ts
 *
 * `language:` declares the base language in full: the language of the notes
 * and of what the tool writes into them. A base whose notes are in another
 * script than it declares is told so by `kbdd check`, as a notice. */
import "./machine-guard.ts";
import { RUSSIAN_SHARE, cyrillicShare, mismatch } from "../core/language.ts";
import { ok, report } from "./harness.ts";

ok("Russian prose is all Cyrillic", cyrillicShare(["# Заметка\n\nТекст заметки.\n"]) === 1);
ok("English prose has none", cyrillicShare(["# Note\n\nThe text.\n"]) === 0);
ok("no letters at all is no measure", cyrillicShare(["123 — 456\n", ""]) === null);
ok("the share is over all the notes' letters, not a vote of notes",
   cyrillicShare(["ab", "вгде"]) === 4 / 6, String(cyrillicShare(["ab", "вгде"])));
ok("code is not counted: a fence of English in a Russian note",
   cyrillicShare(["Текст\n\n```\nconst value = compute(everything);\n```\n"]) === 1);
ok("nor inline code", cyrillicShare(["Текст `someIdentifier` тут"]) === 1);
ok("nor front matter", cyrillicShare(["---\ntype: decision\nstatus: accepted\n---\nТекст\n"]) === 1);

const ru = "# Решение\n\nМы выбрали этот путь, потому что он проще.\n";
const en = "# Decision\n\nWe chose this way because it is simpler.\n";
ok("Russian notes in a base that declares en are told", JSON.stringify(mismatch("en", [ru, ru, en])) === '{"declared":"en","notes":"ru"}',
   JSON.stringify(mismatch("en", [ru, ru, en])));
ok("English notes in a base that declares ru are told", JSON.stringify(mismatch("ru", [en, en])) === '{"declared":"ru","notes":"en"}');
ok("notes in the declared language say nothing", mismatch("ru", [ru, en]) === null && mismatch("en", [en]) === null);
ok("a base with no letters says nothing", mismatch("en", []) === null);
/* A base may declare any language, and the measure tells only
   English from Russian: of a language it cannot tell it says nothing, rather
   than call German notes English or Ukrainian ones Russian. */
ok("a declared language the measure cannot tell says nothing", mismatch("de", [en]) === null && mismatch("uk", [ru]) === null);
ok("a region is the same language", mismatch("en-GB", [en]) === null && mismatch("ru-RU", [ru]) === null);
ok("and is told against the language, as it is declared",
   JSON.stringify(mismatch("ru-RU", [en])) === '{"declared":"ru-RU","notes":"en"}', JSON.stringify(mismatch("ru-RU", [en])));
/* The threshold: English words in Russian prose are common (names, terms), so
   a Russian base reads well under all-Cyrillic; above about a third it is Russian. */
const share = (cyr: number, lat: number) => mismatch("en", ["ж".repeat(cyr) + " " + "z".repeat(lat)]);
ok(`above ${RUSSIAN_SHARE} the notes are Russian`, share(31, 69)?.notes === "ru");
ok(`at ${RUSSIAN_SHARE} and below they are not`, share(30, 70) === null);

report();
