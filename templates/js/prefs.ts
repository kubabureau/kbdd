/* What one person chose for themselves, kept in this browser.
 *
 * Every read and write is guarded. A private window, cleared site data, a
 * browser told to keep none: the accessor itself throws in some of them, and a
 * reader that will not open because it could not remember a width is worse than
 * one that forgets.
 *
 * One module because several choices are kept this way — where the reader
 * stands, how big its text is, the language a page speaks and the theme — and
 * the guard is a rule, not a courtesy. Written into each of them, it is the
 * rule the next one forgets.
 *
 * The map's draft layout is not kept through here, and that is on purpose: a
 * layout that failed to save must be reported to the person who moved the
 * nodes (drafts.ts), while a comfort that failed to save may simply be lost.
 */
/* Every key the page keeps in this browser, in one scheme: `kbdd:<what>` and,
   for what differs by page or base, `:<which>`. One scheme, because a key
   spelt apart is a key a person reading the code does not find. The
   map's layout drafts use these names too, through their own module, because a
   draft that failed to save must be reported (drafts.ts). */
export const PREF = {
  lang: (page: string) => `kbdd:lang:${page}`,
  textSize: "kbdd:text-size",
  place: (base?: string) => (base === undefined ? "kbdd:place" : `kbdd:place:${base}`),
  /* Read before the bundle by the line in each template's <head>, so a dark
     page does not flash light first; `tests/prefs.test.ts` holds the two to one
     key. */
  theme: "kbdd:theme",
  layout: (id: string) => `kbdd:layout:${id}`,
  snapshotLayout: (id: string) => `kbdd:snapshot-layout:${id}`,
};

export const stored = (key: string): string | null => {
  try { return localStorage.getItem(key); } catch { return null; }
};

export const keep = (key: string, value: string): void => {
  try { localStorage.setItem(key, value); } catch { /* forgetting is allowed */ }
};
