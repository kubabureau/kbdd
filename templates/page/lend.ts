/* The plane's share of window.__kbdd, the browser tests' view of the page: lent
   while the plane stands, with its getters intact, and taken back when it goes.

   Taken back by name — so a plane lending a name the page holds itself would,
   on the way down, delete the page's own field. Refused instead, before
   anything is touched: the clash is a mistake in the plane, and a test that
   loses `plane` or `TABS` would fail somewhere else, naming something else. */
export function lend(into: object, lent: readonly string[], debug: Record<string, unknown> | undefined): string[] {
  const own = Object.getOwnPropertyDescriptors(debug ?? {});
  const clash = Object.keys(own).filter((key) => key in into && !lent.includes(key));
  if (clash.length) throw new Error(`a plane lends what the page holds: ${clash.join(", ")}`);
  for (const key of lent) delete (into as Record<string, unknown>)[key];
  Object.defineProperties(into, own);
  return Object.keys(own);
}
