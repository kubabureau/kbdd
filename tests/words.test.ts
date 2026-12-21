/* Tests for the interface's dictionaries: every key has a word in every language.
 *
 *     node tests/words.test.ts
 *
 * The compiler checks that `ru` has the same keys and parameters as `en`; what it
 * cannot see is an empty string, so this suite asks `sayer` for each key.
 */
import "./machine-guard.ts";
import { en } from "../core/words/en.ts";
import { ru } from "../core/words/ru.ts";
import { LANGS, isLang, sayer } from "../core/words/index.ts";
import type { Key } from "../core/words/index.ts";
import { ok, report } from "./harness.ts";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/* One sample for any parameter object: the words only read fields they name. */
const SAMPLE = { n: 3, percent: 120 };

for (const lang of LANGS){
  const say = sayer(lang) as (key: Key, ...args: unknown[]) => string;
  const empty = (Object.keys(en) as Key[]).filter((key) => {
    const word = say(key, ...(typeof en[key] === "function" ? [SAMPLE] : []));
    return typeof word !== "string" || !word.trim();
  });
  ok(`every key has a non-empty word in ${lang}`, empty.length === 0, empty.join(", "));
}

/* A word is text a translator reads, not markup: a link written inside one is
   a link whose syntax every translation has to copy by hand, and whose text
   nothing escapes. The caller builds the link around the word. */
for (const lang of LANGS){
  const say = sayer(lang) as (key: Key, ...args: unknown[]) => string;
  const marked = (Object.keys(en) as Key[]).filter((key) =>
    /\]\(/.test(say(key, ...(typeof en[key] === "function" ? [{ ...SAMPLE, page: "p", map: "m" }] : []))));
  ok(`no word in ${lang} holds a markdown link`, marked.length === 0, marked.join(", "));
}

/* A word is read where the tool's own decision record is not: on a page of
   someone's base, or in a file the tool writes into that base, where it stays
   after the tool moves on. So a word says its reason in words, and none
   points at an ADR of the tool. */
for (const lang of LANGS){
  const say = sayer(lang) as (key: Key, ...args: unknown[]) => string;
  const citing = (Object.keys(en) as Key[]).filter((key) =>
    /ADR-\d/.test(say(key, ...(typeof en[key] === "function" ? [{ ...SAMPLE, page: "p", map: "m" }] : []))));
  ok(`no word in ${lang} cites an ADR`, citing.length === 0, citing.join(", "));
}

/* The tool knows which names are connected here, not where a base is: a link
   into an unknown name is said in those words, not as a base missing from
   the machine. */
ok("a link into an unknown name is not called a base missing from this machine",
   !/not on this machine/.test(sayer("en")("markdown.in_base_absent", { base: "x" }))
   && !/нет на этой машине/.test(sayer("ru")("markdown.in_base_absent", { base: "x" })));

ok("the two dictionaries name the same keys",
   JSON.stringify(Object.keys(en).sort()) === JSON.stringify(Object.keys(ru).sort()));
ok("a parameter is put into the word", sayer("en")("connection_screen.connected", { n: 3 }).includes("3"));
ok("a parameter is put into the Russian word too", sayer("ru")("connection_screen.connected", { n: 3 }).includes("3"));

/* Never called: the line is here for the compiler, which refuses it. */
export function needsItsParameter(){
  // @ts-expect-error a word with a parameter needs it
  sayer("en")("connection_screen.connected");
}

ok("a known language is a language", isLang("en") && isLang("ru"));
ok("anything else is not", !isLang("de") && !isLang("EN") && !isLang(undefined) && !isLang(null));

/* A string written past the dictionary. Comments are outside the scan
   on purpose: they quote old strings to say why. The parser, not a regex, tells
   a comment from a literal. The named limit stays: an English literal passed to
   a DOM helper passes this. */
const ROOT = new URL("..", import.meta.url).pathname;
const CYRILLIC = /\p{Script=Cyrillic}/u;
const DICTIONARY_OF_RUSSIAN = "core/words/ru.ts";

/* A quotation of another base's values inside a string, listed by file and
   line with the reason. None today. */
const QUOTATIONS: { file: string; line: number; why: string }[] = [];

function filesUnder(dir: string, ext: RegExp): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? filesUnder(path, ext) : ext.test(e.name) ? [path] : [];
  });
}

/* The scan proper, on text: the walk below and the probes both call it. */
export function cyrillicLiterals(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: string[] = [];
  const visit = (node: ts.Node) => {
    const kinds = [ts.SyntaxKind.StringLiteral, ts.SyntaxKind.NoSubstitutionTemplateLiteral,
      ts.SyntaxKind.TemplateHead, ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail,
      ts.SyntaxKind.JsxText];
    if (kinds.includes(node.kind) && CYRILLIC.test(node.getText(source))){
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      if (!QUOTATIONS.some((q) => q.file === file && q.line === line)) hits.push(`${file}:${line}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

const scanned = ["templates", "shell", "core"].flatMap((dir) => filesUnder(dir, /\.tsx?$/))
  .filter((file) => file !== DICTIONARY_OF_RUSSIAN);
const literalHits = scanned.flatMap((file) => cyrillicLiterals(file, readFileSync(join(ROOT, file), "utf8")));
ok("no Cyrillic in a string literal outside core/words/ru.ts", literalHits.length === 0, literalHits.join(", "));

const htmlHits = filesUnder("templates", /\.html$/)
  .filter((file) => CYRILLIC.test(readFileSync(join(ROOT, file), "utf8")));
ok("no Cyrillic in the text of a template page", htmlHits.length === 0, htmlHits.join(", "));

ok("the scan reads the folders it names", scanned.length > 30);

/* The scan must see a literal and ignore a comment, or it proves nothing. */
ok("the scan sees a Russian string", cyrillicLiterals("p.ts", 'const a = "Привет";').length === 1);
ok("the scan sees a Russian template literal", cyrillicLiterals("p.ts", "const a = `Привет`;").length === 1);
ok("the scan sees Russian JSX text", cyrillicLiterals("p.tsx", "const a = <b>Привет</b>;").length === 1);
ok("the scan ignores Russian comments", cyrillicLiterals("p.ts", '/* Привет */ // Привет\nconst a = "Hello";').length === 0);

report();
