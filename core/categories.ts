/* How a person sorts the bases of this machine: a category, in it a project,
 * and the bases of the project side by side (ADR-0027).
 *
 * The registry says it, under `categories:`, and it is a way to look at the
 * list, not a rule about the bases: no link, no check and no write asks it. So
 * nothing in the block stops the tool: a word that nothing is connected under is
 * passed over here, where `read-only:` refuses one, and a block that cannot be
 * read leaves the list as if there were none.
 */
import { parse as parseYaml } from "yaml";

/* One base as the registry files it. `side` is the word for this base among
   those of its project, and null when the person gave none. */
export interface Filed { word: string; category: string; project: string; side: string | null }

/* One row of the connection screen: a project with its bases, or a base that is
   filed nowhere, under its own word. */
export interface Row<B> { category: string | null; project: string; bases: { base: B; side: string | null }[] }

/* What the registry says about the order of the bases. A block that cannot be
   read sorts nothing, and `fault` says why: a person writes it by hand, and a
   half-saved line must not stop a build or keep a base from being
   disconnected (ADR-0027). */
export interface Sorting { filed: Filed[]; fault: string | null }

class Fault extends Error {}

/* The words of a block may be numbers to YAML: `2025:` is a category. */
const wordOf = (raw: unknown): string | null => {
  const word = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
  return word || null;
};

/* `categories:` out of the registry's text. Read as maps and not as objects,
 * because an object puts the keys that are whole numbers first, and the order is
 * the person's. */
export function sortingIn(text: string): Sorting {
  const whole: unknown = parseYaml(text, { mapAsMap: true });
  const raw: unknown = whole instanceof Map ? whole.get("categories") : undefined;
  try { return { filed: filedIn(raw), fault: null }; }
  catch (err){
    if (!(err instanceof Fault)) throw err;
    return { filed: [], fault: err.message };
  }
}

/* Under a category stands a list of bases, each a project of its own name, or a
 * mapping from a project to its bases: one word, a list, or a mapping from a side
 * to a word. A name with nothing after it is a line not finished yet, and holds
 * nothing. */
function filedIn(raw: unknown): Filed[] {
  if (raw === undefined || raw === null) return [];
  const fail = (what: string): never => { throw new Fault(`'categories' ${what}`); };
  if (!(raw instanceof Map)) return fail("is a mapping from a category to its bases");
  const out: Filed[] = [];
  const named = (key: unknown, what: string) => wordOf(key)
    ?? fail(`has ${what} without a name; a name such as true or null goes in quotes`);
  const file = (base: unknown, category: string, project: string | null, side: string | null) => {
    if (base === null) return;
    const word = wordOf(base) ?? fail(`has an entry under '${project ?? category}' that is not a word of 'bases'`);
    /* Two places for one base have no order that says which one is meant. */
    if (out.some((one) => one.word === word)) fail(`names '${word}' twice`);
    out.push({ word, category, project: project ?? word, side });
  };
  for (const [key, holds] of raw){
    const category = named(key, "a category");
    if (holds === null) continue;
    if (Array.isArray(holds)){ for (const base of holds) file(base, category, null, null); continue; }
    if (!(holds instanceof Map)) return fail(`holds under '${category}' neither a list of bases nor a mapping of projects`);
    for (const [name, bases] of holds){
      const project = named(name, `a project under '${category}'`);
      if (Array.isArray(bases)) for (const base of bases) file(base, category, project, null);
      else if (bases instanceof Map) for (const [side, base] of bases) file(base, category, project, named(side, `a side of '${project}'`));
      else file(bases, category, project, null);
    }
  }
  return out;
}

/* The rows of the screen: the filed bases in the order the registry files them,
   then the rest in the order it connects them. Two categories may hold a project
   of one name, and they are two rows. */
export function rowsOf<B extends { name: string }>(bases: B[], filed: Filed[]): Row<B>[] {
  const rows: Row<B>[] = [];
  const left = new Map(bases.map((base) => [base.name, base]));
  for (const { word, category, project, side } of filed){
    const base = left.get(word);
    if (!base) continue;
    left.delete(word);
    const row = rows.find((one) => one.category === category && one.project === project);
    if (row) row.bases.push({ base, side });
    else rows.push({ category, project, bases: [{ base, side }] });
  }
  for (const base of left.values()) rows.push({ category: null, project: base.name, bases: [{ base, side: null }] });
  return rows;
}
