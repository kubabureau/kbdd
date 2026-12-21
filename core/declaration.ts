/* A base's declaration edited as text: a line added to or taken from
 * `bases:`, `knowledge:` or the registry's `read-only:`, and the file the
 * tool writes when it makes a base.
 *
 * Apart from `base.ts`, which reads what a base declares, because the two
 * change for different reasons: what a declaration may say is a rule of the
 * domain, and how a hand-written file takes one line without losing its
 * comments is a rule of text (ADR-0006). Every edit is read back by
 * `parseBase`, so what is written is what can be read.
 */
import { parse as parseYaml, stringify } from "yaml";

import { NAME, parseBase, paths } from "./base.ts";
import { SCHEMES } from "./links.ts";
import type { ReadOptions } from "./base.ts";
import { Refused } from "./refusal.ts";
import { sayer, wordsFor } from "./words/index.ts";
import type { BaseLanguage } from "./language.ts";

/* What the tool writes when it makes a base, and the only file it writes.
 *
 * It declares nothing about the project it landed in: no knowledge, no
 * vocabulary. That is not an omission. A project the tool has just been pointed
 * at has no notes until somebody says which of its files are notes, and no types
 * until somebody says it has any: the tool does not guess what in a project's
 * folders is knowledge (ADR-0001).
 *
 * The name is the one thing filled in, because the screen just asked for it.
 * `__NAME__` is replaced by whoever writes the file.
 *
 * The text is the dictionary's `new_base.file` for the base language: text the
 * tool writes into a base takes the base language, and a language the tool
 * has no words for takes English (ADR-0019). Only the comments change;
 * the keys are the same in both, and `language:` declares the tag as given, so
 * a base made in German declares German under English comments.
 */
export const newBase = (language: BaseLanguage): string =>
  sayer(wordsFor(language))("new_base.file").replace(/^language: .*$/m, `language: ${language}`);

/* The registry line, added and removed as text.
 *
 * The file is hand-written and full of comments, and a YAML round trip eats
 * them. So one line goes in and the rest of the file is not touched — the same
 * discipline as the block between the markers inside a note, applied to another
 * file (ADR-0006).
 *
 * `where` is named by the caller and has no default. Where that file sits is the
 * shell's question, and a default here would be the core answering it — quietly,
 * and wrongly the day the layout moves.
 *
 * `machine` travels with it, and for the same reason as in `parseBase`: adding a
 * line to the registry means reading the registry first, and read by a project's
 * rule it refuses the very file it is about to edit. Connecting and
 * disconnecting then fail outright, with a message about a neighbour nobody
 * has touched.
 */
/* A path as one YAML scalar on its line: plain where a plain scalar means what
   it says, quoted where it would not. Folders are named by whoever made them:
   written plain, ` #` starts a comment and cuts the path, `: ` makes a mapping
   that stops the file from being read, and `null` or `123` is not a string at
   all. Which is which is the YAML library's call, the same library that reads
   the file back; `lineWidth: 0` and no block scalars keep it on one line. */
const scalar = (value: string) =>
  stringify(value, { lineWidth: 0, blockQuote: false }).replace(/\n$/, "");

const ENTRY = /^(\s+)([A-Za-z0-9_-]+):/;
/* An item may stand at the margin: `knowledge:\n- notes` is valid YAML, and the
   default style of many formatters. */
const ITEM = /^(\s*)-\s+\S/;
const INDENT = "  ";

/* Where a key's block is, and whether the key is standing empty on its own line.
 *
 * `member` says what a line inside it looks like: a mapping entry under `bases:`,
 * a sequence item under `knowledge:`. Null when the file has no such key at all.
 *
 * A collection written inline is refused rather than guessed at, because
 * inserting a line into `{a: ../a}` produces a file that is neither one form nor
 * the other. An *empty* one (`[]`, `{}`) is the exception, and not a lenient one:
 * it holds nothing that could be lost, and it is the state every base the tool
 * makes starts in. Refusing it would mean the first path could never be added
 * from anywhere but a text editor.
 */
function blockOf(lines: string[], key: string, member: RegExp, where: string){
  const at = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (at < 0) return null;
  const rest = lines[at].slice(key.length + 1).replace(/#.*$/, "").trim();
  const empty = rest === "[]" || rest === "{}";
  if (rest && !empty)
    throw new Refused("inline-list", { key }, `${where}: '${key}' is written on one line; add the entry by hand or `
         + "write it as a block");
  /* A sequence's items may stand at the margin, so for a sequence a line at
     the margin ends the block only when it is not an item. A new member takes
     the indent the block's members have: one at two spaces under members at
     four, or under items at the margin, makes a file that does not parse. */
  let last = at;
  let indent: string | null = null;
  for (let i = at + 1; i < lines.length; i++){
    if (!lines[i].trim()) continue;
    const found = member.exec(lines[i]);
    if (!/^\s/.test(lines[i]) && !(member === ITEM && found)) break;
    if (found){ last = i; indent ??= found[1]; }
  }
  return { at, last, empty, indent: indent ?? INDENT };
}

/* An edit as it would be written, read back first by the parser that reads the
   file, and refused when it does not read or does not say what was asked. A
   hand-written file can be shaped in ways no line edit foresees; written
   unread, such an edit leaves a base or the registry that no command can read
   again, the one that would repair it included. */
function readBack(next: string, where: string, options: ReadOptions, name: string,
                  says: (read: ReturnType<typeof parseBase>) => boolean): string {
  let read: ReturnType<typeof parseBase>;
  try { read = parseBase(next, where, options); }
  catch { throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' cannot be edited here as text: `
                            + "the file would not read back. Edit it by hand"); }
  if (!says(read))
    throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' cannot be edited here as text: `
                      + "the file would not say it. Edit it by hand");
  return next;
}

export function declareBase(text: string, name: string, path: string, where: string,
                            { machine = false }: ReadOptions = {}): string {
  if (!NAME.test(name))
    throw new Refused("not-a-name", { name }, `${where}: '${name}' is not a name (lowercase, digits, dashes)`);
  if (SCHEMES.has(name)) throw new Refused("name-is-scheme", { name }, `${where}: '${name}' is a URL scheme and would shadow every `
                              + "link written with it");
  const read = parseBase(text, where, { machine });
  const declared = read.bases;
  if (name in declared)
    throw new Refused("name-taken", { name, at: declared[name] }, `${where}: '${name}' is already declared, at ${declared[name]}`);
  const lines = text.split("\n");
  const block = blockOf(lines, "bases", ENTRY, where);
  const said = (read: ReturnType<typeof parseBase>) => Object.hasOwn(read.bases, name);
  if (!block){
    const tail = text.endsWith("\n") ? "" : "\n";
    return readBack(`${text}${tail}\n# ${sayer(wordsFor(read.language))("written.bases_comment")}\nbases:\n`
                    + `${INDENT}${name}: ${scalar(path)}\n`, where, { machine }, name, said);
  }
  if (block.empty) lines[block.at] = "bases:";
  lines.splice(block.last + 1, 0, `${block.indent}${name}: ${scalar(path)}`);
  return readBack(lines.join("\n"), where, { machine }, name, said);
}

export function undeclareBase(text: string, name: string, where: string,
                              { machine = false }: ReadOptions = {}): string {
  const declared = parseBase(text, where, { machine }).bases;
  if (!(name in declared)) throw new Refused("name-not-declared", { name }, `${where}: '${name}' is not declared here`);
  const lines = text.split("\n");
  const block = blockOf(lines, "bases", ENTRY, where);
  /* Declared, yet no block starts at the left margin: the only way that happens
     is a file shaped differently from anything this edits as text. */
  if (!block) throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' is declared somewhere this cannot edit as text`);
  for (let i = block.at + 1; i <= block.last; i++){
    const found = ENTRY.exec(lines[i]);
    if (found && found[2] === name){
      lines.splice(i, 1);
      return readBack(lines.join("\n"), where, { machine }, name, (read) => !Object.hasOwn(read.bases, name));
    }
  }
  throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' is declared somewhere this cannot edit as text`);
}

/* A connection marked read-only in the registry, and the mark taken off, as
 * text (ADR-0012).
 *
 * The registry only: `read-only:` names words of its own `bases:`, which only
 * the registry holds by path, so both edits read the file by the machine's
 * rule. The word must be connected before it is marked, and the mark goes before
 * the word does: each edit is read back, and the other order leaves a file that
 * names a word nobody connected, which the parser refuses.
 */
export function markReadOnly(text: string, name: string, where: string): string {
  const read = parseBase(text, where, { machine: true });
  if (!Object.hasOwn(read.bases, name))
    throw new Refused("name-not-declared", { name }, `${where}: '${name}' is not declared here`);
  if (read.readOnly.includes(name)) return text;
  const lines = text.split("\n");
  const block = blockOf(lines, "read-only", ITEM, where);
  const said = (read: ReturnType<typeof parseBase>) => read.readOnly.includes(name);
  if (!block){
    const tail = text.endsWith("\n") ? "" : "\n";
    return readBack(`${text}${tail}\n# ${sayer(wordsFor(read.language))("written.read_only_comment")}\nread-only:\n`
                    + `${INDENT}- ${name}\n`, where, { machine: true }, name, said);
  }
  if (block.empty) lines[block.at] = "read-only:";
  lines.splice(block.last + 1, 0, `${block.indent}- ${name}`);
  return readBack(lines.join("\n"), where, { machine: true }, name, said);
}

export function unmarkReadOnly(text: string, name: string, where: string): string {
  if (!parseBase(text, where, { machine: true }).readOnly.includes(name)) return text;
  const lines = text.split("\n");
  const block = blockOf(lines, "read-only", ITEM, where);
  if (!block) throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' is marked somewhere this cannot edit as text`);
  const items: number[] = [];
  for (let i = block.at + 1; i <= block.last; i++) if (ITEM.test(lines[i])) items.push(i);
  const at = items.find((i) => itemValue(lines[i]) === name);
  if (at === undefined)
    throw new Refused("cannot-edit-as-text", { name }, `${where}: '${name}' is marked somewhere this cannot edit as text`);
  lines.splice(at, 1);
  /* Back to the shape it had before anything was marked: an empty list. */
  if (items.length === 1) lines[block.at] = "read-only: []";
  return readBack(lines.join("\n"), where, { machine: true }, name, (read) => !read.readOnly.includes(name));
}

/* The declared list of knowledge, added to and taken from as text.
 *
 * The same discipline as the registry line, and here it matters more: this is
 * the file a project writes about itself, and the one thing a freshly connected
 * project has to be told. Without this, the only way to tell it is to find
 * `.kbdd/data/base.yaml` and open it, which is a sentence nobody is ever told
 * (ADR-0001, ADR-0006).
 *
 * The path is validated by the same rule that reads the list, so what is written
 * is what can be read back. `machine` travels with it for the reason it travels
 * everywhere else: editing a file means parsing it first, and the registry is
 * parsed by its own rule.
 */

/* What an item line says, however it was written. Read rather than assumed,
   because the line being removed may have been written by hand; read by the
   same parser that reads the file, so a quoted path, an escape and a trailing
   comment mean here what they mean there. */
function itemValue(line: string): unknown {
  try { return (parseYaml(line.trim()) as unknown[])[0]; } catch { return null; }
}

export function declareKnowledge(text: string, path: string, where: string,
                                 { machine = false }: ReadOptions = {}): string {
  const [clean] = paths([path], "knowledge", where);
  const read = parseBase(text, where, { machine });
  if (read.knowledge.includes(clean))
    throw new Refused("knowledge-already", { path: clean }, `${where}: '${clean}' is already declared as knowledge`);
  const lines = text.split("\n");
  const block = blockOf(lines, "knowledge", ITEM, where);
  const said = (read: ReturnType<typeof parseBase>) => read.knowledge.includes(clean);
  if (!block){
    const tail = text.endsWith("\n") ? "" : "\n";
    return readBack(`${text}${tail}\n# ${sayer(wordsFor(read.language))("written.knowledge_comment")}\n`
                    + `knowledge:\n${INDENT}- ${scalar(clean)}\n`, where, { machine }, clean, said);
  }
  if (block.empty) lines[block.at] = "knowledge:";
  lines.splice(block.last + 1, 0, `${block.indent}- ${scalar(clean)}`);
  return readBack(lines.join("\n"), where, { machine }, clean, said);
}

export function undeclareKnowledge(text: string, path: string, where: string,
                                   { machine = false }: ReadOptions = {}): string {
  const [clean] = paths([path], "knowledge", where);
  if (!parseBase(text, where, { machine }).knowledge.includes(clean))
    throw new Refused("knowledge-not-declared", { path: clean }, `${where}: '${clean}' is not declared here`);
  const lines = text.split("\n");
  const block = blockOf(lines, "knowledge", ITEM, where);
  if (!block) throw new Refused("cannot-edit-as-text", { name: clean }, `${where}: '${clean}' is declared somewhere this cannot edit as text`);
  const items: number[] = [];
  for (let i = block.at + 1; i <= block.last; i++) if (ITEM.test(lines[i])) items.push(i);
  const at = items.find((i) => itemValue(lines[i]) === clean);
  if (at === undefined)
    throw new Refused("cannot-edit-as-text", { name: clean }, `${where}: '${clean}' is declared somewhere this cannot edit as text`);
  lines.splice(at, 1);
  /* Back to the shape a base starts in. A key left standing with nothing under it
     parses the same, but the next person to open the file should find the file
     they left rather than a residue of the screen. */
  if (items.length === 1) lines[block.at] = "knowledge: []";
  return readBack(lines.join("\n"), where, { machine }, clean, (read) => !read.knowledge.includes(clean));
}
