/* The name a folder offers for a base about to be connected or made: the rule
 * the server derives a name by and the connection screen fills its field by,
 * before the person is asked. One rule, because a copy on the screen's side
 * would promise «the same shape the server would derive» and drift from it.
 * Pure and without YAML, so the screen bundles it.
 */

/* The folder's own name, lowered, with every run of what a name may not hold
   made one dash; then no dash at either end and nothing before the first
   letter, since a name starts with one (`NAME` in base.ts). «base» when
   nothing is left. */
export const nameFromFolder = (folder: string): string =>
  folder.toLowerCase().replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "").replace(/^[^a-z]+/, "") || "base";
