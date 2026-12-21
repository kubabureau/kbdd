/* How big the note's text is, and remembering it.

   One factor over the prose, `--reader-scale`, which typography.css multiplies
   into every size it sets: how far from the page one sits, not a second type
   scale. Steps rather than a slider: a value from a known list checks itself on
   the way back in, and every press changes something one can see. The steps are
   the browser's zoom steps, because that scale is already learnt. One key for
   the browser: how big text needs to be is a fact about somebody's eyes.

   It reaches `templates/js/prefs.ts` itself rather than being handed it, as the
   reader's store is handed its effects: prefs.ts is already the seam — the one
   guard around localStorage — and the tests stand in for localStorage under
   it. Injecting it here would be wiring for two keys. */
import { PREF, keep, stored } from "../js/prefs.ts";

export const STEPS: readonly number[] = [0.9, 1, 1.1, 1.25, 1.5, 1.75];
const DEFAULT = 1;
const KEY = PREF.textSize;

/* `Number` and not `parseFloat`: «1.25abc» is not a step somebody chose. */
export function rememberedScale(): number {
  const value = Number(stored(KEY));
  return STEPS.includes(value) ? value : DEFAULT;
}

export function stepScale(scale: number, by: number): number {
  const at = Math.min(STEPS.length - 1, Math.max(0, STEPS.indexOf(scale) + by));
  return STEPS[at];
}

export function keepScale(scale: number): void { keep(KEY, String(scale)); }
