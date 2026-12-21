/* The page's address: which note the reader shows and which plane stands under
   it, in the query and in the browser's own stack.

   One writer, because the address says two things. A reader that wrote
   `?note=` by itself would drop the plane the bar switched to; a plane that
   wrote its own address would lose it at the next note opened, or would have
   to know the reader's. */

export interface Place { note: string | null; plane: string | null }

/* Written by hand rather than by URLSearchParams, which spells a space `+`: the
   addresses people already copied spell it `%20`, the way `encodeURIComponent`
   does and a cross-base link does (ADR-0007). */
export function queryOf(place: Place): string {
  const parts: string[] = [];
  if (place.note) parts.push(`note=${encodeURIComponent(place.note)}`);
  if (place.plane) parts.push(`plane=${encodeURIComponent(place.plane)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export function placeOf(search: string): Place {
  const asked = new URLSearchParams(search);
  return { note: asked.get("note") || null, plane: asked.get("plane") || null };
}

/* What a history entry says. An entry that names no plane reads as the default
   plane, which the address does not write; one the page did not write reads as
   nowhere rather than throwing on Back. */
export function stateOf(state: unknown): Place {
  const s = (state && typeof state === "object" ? state : {}) as Record<string, unknown>;
  return { note: typeof s.note === "string" ? s.note : null,
           plane: typeof s.plane === "string" ? s.plane : null };
}

let at: Place = { note: null, plane: null };

/* Where the page stands, as the address says. */
export const here = (): Place => at;

/* The page booted: the address is what it arrived with. */
export function arrived(): Place { at = placeOf(location.search); return at; }

/* Back or forward: the browser moved, and the entry says where to. Asked by
   every listener of `popstate`; reading the same entry twice is harmless. */
export function walked(state: unknown): Place { at = stateOf(state); return at; }

/* The entry the page booted on gets its state and keeps its address: `edit=1`
   arrived with it and is nobody's to drop here. Without this, the first Back
   would land on an entry that says nothing about where the page was. */
export function settle(place: Place): void {
  at = place;
  history.replaceState({ ...at }, "");
}

/* A visit or a correction.
 *
 * Some browsers refuse to change the address of a page opened from a file, and
 * `kb.html` is opened from a file by design (ADR-0017). Refused, the entry
 * goes in without an address: the walk keeps working and only the address stops
 * being worth copying. What must not happen is that opening a note throws. */
export function go(change: Partial<Place>, how: "push" | "replace"): void {
  at = { ...at, ...change };
  const state = { ...at };
  const put = (url: string | undefined) => (how === "replace"
    ? history.replaceState(state, "", url) : history.pushState(state, "", url));
  try { put(queryOf(at) || location.pathname); } catch { put(undefined); }
}
