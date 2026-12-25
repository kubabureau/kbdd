/* A note's text read into its parts: its front matter, its prose with code and
 * comments cut out, and its sections.
 *
 * The map's links, the demands of `kbdd check` and the reader's code blocks all ask
 * «is this written in the note, or only shown as an example?», and the payload,
 * the reader and the agent's write all ask what the front matter says. One
 * answer to each here, so that the map, `kbdd check` and the page cannot disagree.
 * Text in, text out: the page bundles this module and the build imports it.
 *
 * Front matter is read by an exact parser of top-level scalar keys, not by the
 * YAML package: the tool reads only `type`, `status` and `updated`, and the
 * page bundles this module, where a full YAML parser would be weight for three
 * scalars. Quotes, escapes and comments are read as YAML reads them; a nested
 * key, a list or a block scalar is not a scalar the tool asks for.
 *
 * Indented code (four spaces) is not cut out. Telling it apart from a nested
 * list item takes the whole list structure, and the reader's parser does not
 * show it as code either: cut here alone, it would hide links the reader shows.
 */

/* What the front matter says, and the text after it. `lines` is how many lines
   the front matter takes, its two `---` lines included; 0 when there is none. */
export interface FrontMatter { fields: ReadonlyMap<string, string>; body: string; lines: number }

const DELIMITER = /^---[ \t\r]*$/;
const KEY = /^([A-Za-z_][\w.-]*):(?:[ \t]+(.*?))?[ \t\r]*$/;

/* One scalar as YAML reads it. A quoted value keeps what is inside its quotes,
   a plain one ends where a comment starts: ` #` and not a `#` inside a word.
   A quoted value with something other than a comment after it is not valid
   YAML; it is kept as written, so the note shows what is wrong with it. */
function scalar(value: string): string {
  const double = /^"((?:[^"\\]|\\.)*)"(?:[ \t]+#.*)?$/.exec(value);
  if (double) return double[1].replace(/\\(.)/g, (_, c: string) =>
    c === "n" ? "\n" : c === "t" ? "\t" : c);
  const single = /^'((?:[^']|'')*)'(?:[ \t]+#.*)?$/.exec(value);
  if (single) return single[1].replace(/''/g, "'");
  if (value.startsWith("#")) return "";
  const comment = /[ \t]#/.exec(value);
  return (comment ? value.slice(0, comment.index) : value).trim();
}

/* The front matter of a note: a first line `---`, a closing line `---`, which
   may be the last line of the file. Without both there is none, and the whole
   text is the body. Of two equal keys the first is taken.

   A byte-order mark before it is not part of the note: Windows editors and
   some exporters write one. Left in, it hides the whole front matter, so a
   note's type falls to the default and escapes the demands made of its own. */
export function frontMatter(raw: string): FrontMatter {
  const text = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  const lines = text.split("\n");
  const close = DELIMITER.test(lines[0]) ? lines.findIndex((l, i) => i > 0 && DELIMITER.test(l)) : -1;
  if (close < 0) return { fields: new Map(), body: text, lines: 0 };
  const fields = new Map<string, string>();
  for (const line of lines.slice(1, close)){
    const m = KEY.exec(line);
    if (m && !fields.has(m[1])) fields.set(m[1], scalar(m[2] ?? ""));
  }
  return { fields, body: lines.slice(close + 1).join("\n"), lines: close + 1 };
}

/* A fence as it opened: the run of backticks or tildes, and the words after it. */
export interface Fence { marker: string; info: string }

/* The line that opens a fenced block, or null. Up to three spaces of indent, as
   in CommonMark; a backtick fence whose words hold a backtick is inline code
   written at the start of a line, not a fence. */
export function opensFence(line: string): Fence | null {
  const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m) return null;
  if (m[1][0] === "`" && m[2].includes("`")) return null;
  return { marker: m[1], info: m[2].trim() };
}

/* Whether the line closes the fence: the same character, at least as many,
   nothing after. A shorter run is content, which is how a note shows a fence. */
export function closesFence(fence: Fence, line: string): boolean {
  const m = /^ {0,3}(`+|~+)[ \t\r]*$/.exec(line);
  return m !== null && m[1][0] === fence.marker[0] && m[1].length >= fence.marker.length;
}

/* An inline code span: a run of backticks closed by a run of the same length,
   on one line. The page renders the span by the same expression. */
export const INLINE_CODE = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g;

/* An HTML comment. Only a closed one: `<!--` alone is text. */
const COMMENT = /<!--[\s\S]*?-->/g;

/* Every character a space but the line ends, so offsets and line numbers hold. */
const blank = (s: string) => s.replace(/[^\n]/g, " ");

/* The text with its front matter and its code blanked: fenced blocks and inline
   spans. Same length as the text, so a match found here is at the same place in
   the text itself. */
function codeBlanked(text: string): string {
  const front = frontMatter(text).lines;
  const out: string[] = [];
  let fence: Fence | null = null;
  for (const [i, line] of text.split("\n").entries()){
    if (i < front || fence){
      if (fence && closesFence(fence, line)) fence = null;
      out.push(blank(line));
      continue;
    }
    fence = opensFence(line);
    out.push(fence ? blank(line) : line);
  }
  return out.join("\n").replace(INLINE_CODE, blank);
}

/* The text with everything that is not prose blanked: front matter, code and
   HTML comments, none of which the reader shows as text a link could be in.
   Code first, so `<!--` shown as code does not hide what follows it. The text
   keeps its length and its lines, so a line of prose has the same number here
   as in the note. */
export function prose(text: string): string {
  return codeBlanked(text).replace(COMMENT, blank);
}

/* The text with its HTML comments blanked and its code kept: what the reader
   renders, so it hides exactly the comments `prose` cuts. */
export function uncommented(text: string): string {
  let out = text;
  for (const m of codeBlanked(text).matchAll(COMMENT))
    out = out.slice(0, m.index) + blank(m[0]) + out.slice(m.index + m[0].length);
  return out;
}

/* An ATX heading: hashes at the start of the line, then space, then the name.
   Closing hashes are not part of the name. The one rule for the reader, a
   section and a note's title: two rules would disagree about closing hashes.

   A heading may end with an id of its own, `{#id}`, the form Pandoc, kramdown
   and MkDocs read. It is not part of the name either: a note written for one
   of them links to `#id`, and read as text the id would show in the heading
   and the link would find nothing. Only this form, one id with no space, at
   the very end: other attributes in braces stay text. */
const HEADING = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?(?:[ \t]*\{#([^\s{}]+)\})?[ \t\r]*$/;

/* The heading a line is, or null. `id` is the id it writes for itself, null
   when it writes none. */
export function heading(line: string): { level: number; name: string; id: string | null } | null {
  const m = HEADING.exec(line);
  return m ? { level: m[1].length, name: m[2], id: m[3] ?? null } : null;
}

/* The name of a note's first level-one heading in prose, or null when it has
   none. Asked of the prose, so a `# ` line in a fence, a comment or the front
   matter is not the title; the name is read from the note itself, so inline
   code in it stays. An empty heading names nothing. */
export function title(text: string): string | null {
  const raw = text.split("\n");
  const seen = prose(text).split("\n");
  for (const [i, line] of seen.entries()){
    if (heading(line)?.level !== 1) continue;
    const name = heading(raw[i])?.name.trim();
    if (name) return name;
  }
  return null;
}

/* The text under one `## ` heading, and null when the note has no such heading.
 *
 * The heading must be the name exactly: `## Reasoning` is not `## Reason`. It
 * counts only in prose, so a fenced example of the heading is not the heading,
 * and the section runs to the next heading of level one or two. The text it
 * returns starts with the newline that ends the heading line, so a section
 * that opens with a rule (`---`) never reads as front matter when its own text
 * is read again. */
export function section(text: string, name: string): string | null {
  const raw = text.split("\n");
  const seen = prose(text).split("\n");
  const level = (i: number) => {
    const found = heading(seen[i]);
    return found && found.name ? found.level : 0;
  };
  const want = name.trim();
  const at = seen.findIndex((_, i) => level(i) === 2 && heading(raw[i])?.name === want);
  if (at < 0) return null;
  let end = at + 1;
  while (end < seen.length && !(level(end) === 1 || level(end) === 2)) end++;
  return "\n" + raw.slice(at + 1, end).join("\n");
}
