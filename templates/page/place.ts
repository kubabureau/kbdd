/* Where the reader stands, and remembering it.

   Two named states rather than a window to drag: the minimap is pushed aside by
   exactly the reader's width, and named states let both read one variable and
   survive a resize. A person's comfort, so it lives in localStorage,
   not in the repository (ADR-0005, ADR-0001).

   Two keys, and choosing writes both: the base keeps its own answer, and a base
   never asked takes the last answer given anywhere. Only a choice is written —
   opening a base is not one.

   It reaches `templates/js/prefs.ts` itself rather than being handed it, as the
   reader's store is handed its effects: prefs.ts is already the seam — the one
   guard around localStorage — and the tests stand in for localStorage under
   it. Injecting it here would be wiring for two keys. */
import { PREF, keep, stored } from "../js/prefs.ts";

export type Stand = "right" | "centre";
export const STANDS: readonly Stand[] = ["right", "centre"];

const DEFAULT: Stand = "right";
const known = (name: string | null): name is Stand => STANDS.some((id) => id === name);

export function rememberedStand(base: string): Stand {
  const mine = stored(PREF.place(base));
  if (known(mine)) return mine;
  const any = stored(PREF.place());
  return known(any) ? any : DEFAULT;
}

export function chooseStand(base: string, stand: Stand): void {
  keep(PREF.place(base), stand);
  keep(PREF.place(), stand);
}

export const otherStand = (stand: Stand): Stand => (stand === "right" ? "centre" : "right");
