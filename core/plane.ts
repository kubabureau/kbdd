/* What every plane shares about the person's view: the filter.
 *
 * The query and the type chips answer «what am I looking at», not «how is it
 * drawn», so they belong to the page and survive a change of plane — filter the
 * decisions on the map, switch to the surroundings of a note, and it is still
 * decisions. Each plane reads the filter its own way; the rule of
 * whether a note belongs to it is one, and lives here rather than in a copy
 * per plane. */

export interface Filter {
  /* As typed: the rule trims and folds case itself, so no caller has to. */
  text: string;
  types: ReadonlySet<string>;
  /* The collapsed bases of an atlas, which are no note of any type: their
     chip is their own, so a base's type that happens to be called `base` is
     not filtered with them. */
  bases: boolean;
}

/* Only what the rule reads, so a page note and a payload note both qualify. */
export interface Filterable { type: string; title: string; path: string; body: string; collapsed?: unknown }

/* A collapsed base on the atlas: the node a neighbour folds into, told by
   `collapsed` and never by its type. */
export const isCollapsed = (note: object): boolean => "collapsed" in note && !!note.collapsed;

/* The query as the rule compares it. A plane that marks hits asks this too:
   «is anybody searching» is `query(filter) !== ""`. */
export const query = (filter: Filter): string => filter.text.trim().toLowerCase();

export function matches(note: Filterable, filter: Filter): boolean {
  if (isCollapsed(note) ? !filter.bases : !filter.types.has(note.type)) return false;
  const q = query(filter);
  if (!q) return true;
  return (note.title + " " + note.path + " " + note.body).toLowerCase().includes(q);
}

/* How a link finds its note: by id, then by path, the later note winning a
   clash — the index the page's host keeps. The map and the surroundings both
   resolve links by this one, so they agree on who is joined to whom; planes do
   not import each other, domain included. */
export function indexOf<N extends { id: string; path: string }>(notes: readonly N[]): Map<string, N> {
  const index = new Map<string, N>();
  for (const n of notes){ index.set(n.id, n); index.set(n.path, n); }
  return index;
}
