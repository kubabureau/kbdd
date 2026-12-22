/* The generated block inside a note: written between two markers, rewritten
 * in place by every build, and found by the page by the same markers.
 *
 * In the domain because it is a rule over a note's text, and one rule: the
 * build writes the markers, the page and a snapshot read them, and a copy of
 * the pattern in each would drift on which ids it takes.
 */
const BEGIN = (id: string) => `<!-- kbdd:begin id=${id} -->`;
const END = (id: string) => `<!-- kbdd:end id=${id} -->`;

/* An id: a letter or a digit of any script, then letters, digits, `_`, `.` and
   `-`. The one rule for every id that can name a block — a graph's, a view's —
   and for the entities and the schema beside them (entities.ts, graph.ts). The
   functions below that find a block take it by this pattern, and nowhere else:
   a block whose id a reader does not take is shown as code. `\w` in JavaScript
   is ASCII-only, so the classes are spelled out. */
const ID = "[\\p{L}\\p{N}][\\p{L}\\p{N}_.-]*";
const WHOLE_ID = new RegExp(`^${ID}$`, "u");

/* Whether a text is an id by the rule above. */
export const isId = (value: string): boolean => WHOLE_ID.test(value);

const OPENS = new RegExp(`^<!--\\s*kbdd:begin id=(${ID})`, "u");
const CLOSES = /^<!--\s*kbdd:end/;
const ANY_OPEN = new RegExp(`<!--\\s*kbdd:begin id=(${ID})`, "gu");

export const opensBlock = (line: string): string | null => OPENS.exec(line)?.[1] ?? null;
export const closesBlock = (line: string): boolean => CLOSES.test(line);
/* Every block a text carries, by id, in the order written. */
export const blockIds = (text: string): string[] => [...text.matchAll(ANY_OPEN)].map((m) => m[1]);

const WARNING = (source: string) =>
  `<!-- generated from ${source} by kbdd \u2014 edits inside this block are overwritten -->`;

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function block(id: string, source: string, body: string){
  return [BEGIN(id), WARNING(source), "", body, "", END(id)].join("\n");
}

/* The body of a block as a text holds it, or null when the text holds no block
   of this id in the form `block` writes for this source. The markers and the
   line that names the source are the frame, and the frame is not the body: a
   block written from another file answers null. */
export function bodyOf(noteText: string, id: string, source: string): string | null {
  const opens = [BEGIN(id), WARNING(source), "", ""].join("\n");
  const closes = ["", "", END(id)].join("\n");
  return new RegExp(`${escapeRe(opens)}([\\s\\S]*?)${escapeRe(closes)}`).exec(noteText)?.[1] ?? null;
}

/* Idempotent injection of a generated block into a hand-written note.
 *
 * A note stays a normal note a person writes prose in, while one clearly
 * fenced region of it is owned by the generator. Re-running the build rewrites
 * only that region; a note with no such region gets it appended.
 */
export function inject(noteText: string, id: string, made: string){
  const found = new RegExp(`${escapeRe(BEGIN(id))}[\\s\\S]*?${escapeRe(END(id))}`);
  if (found.test(noteText)) return noteText.replace(found, () => made);
  const separator = noteText.endsWith("\n\n") ? "" : (noteText.endsWith("\n") ? "\n" : "\n\n");
  return noteText + separator + made + "\n";
}
