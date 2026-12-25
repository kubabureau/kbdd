/* How a person sorts the bases of this machine: a category, in it a project,
 * and the bases of the project side by side (ADR-0027).
 *
 * The registry says it, under `categories:`, and it is a way to look at the
 * list, not a rule about the bases: no link, no check and no write asks it. So
 * a word that nothing is connected under is passed over here, where
 * `read-only:` refuses one: the worst a typo does is leave a base without a
 * category on the screen, and refusing it would keep a person from
 * disconnecting a base until they had edited the file by hand.
 */

/* One base as the registry files it. `side` is the word for this base among
   those of its project, and null when the person gave none. */
export interface Filed { word: string; category: string; project: string; side: string | null }

/* One row of the connection screen: a project with its bases, or a base that is
   filed nowhere, under its own word. */
export interface Row<B> { category: string | null; project: string; bases: { base: B; side: string | null }[] }

const isMapping = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw);

/* `categories:` as the registry writes it. Under a category stands a list of
 * bases, each a project of its own name, or a mapping from a project to its
 * bases: one word, a list, or a mapping from a side to a word. */
export function filedIn(raw: unknown, where: string): Filed[] {
  if (raw === undefined || raw === null) return [];
  const fail = (what: string): never => { throw new Error(`${where}: 'categories' ${what}`); };
  if (!isMapping(raw)) return fail("is a mapping from a category to its bases");
  const out: Filed[] = [];
  const file = (word: unknown, category: string, project: string | null, side: string | null) => {
    if (typeof word !== "string" || !word.trim())
      return fail(`has an entry under '${category}' that is not a word of 'bases'`);
    const name = word.trim();
    /* Two places for one base have no order that says which one is meant. */
    if (out.some((one) => one.word === name)) return fail(`names '${name}' twice`);
    out.push({ word: name, category, project: project ?? name, side });
  };
  for (const [category, holds] of Object.entries(raw)){
    if (holds === null) continue;
    if (Array.isArray(holds)){ for (const word of holds) file(word, category, null, null); continue; }
    if (!isMapping(holds)) return fail(`holds under '${category}' neither a list of bases nor a mapping of projects`);
    for (const [project, bases] of Object.entries(holds)){
      if (Array.isArray(bases)) for (const word of bases) file(word, category, project, null);
      else if (isMapping(bases)) for (const [side, word] of Object.entries(bases)) file(word, category, project, side);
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
