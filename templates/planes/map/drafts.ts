/* The arrangement a browser keeps for itself: the map's draft, for a
   page that cannot write the layout file, and the recipient's moves over a
   snapshot. Both live in localStorage and are laid over the model as the
   third layer; the rule of laying is the domain's (`place`). */
import type { Position } from "../../../core/payload.ts";
import { place, positions } from "../../../core/planes/map.ts";
import type { MapState } from "./state.ts";
import { PREF } from "../../js/prefs.ts";

type Drafting = Pick<MapState, "graph" | "model">;
type Moves = Record<string, Position>;

/* The draft a browser keeps for a page opened from a file, keyed by the
   base's id, which is not its folder. A layout that lives in one browser is
   lost by the next machine, and that is why the served base writes to a file
   instead. */
const layoutKey = (s: Drafting) => PREF.layout(s.model.id);

/* The recipient's arrangement of a snapshot, laid over the sender's
   (ADR-0018). Three things set it apart from the map's draft above, and each is
   the rule failing if it is taken away:

   - only what the recipient moved is kept — a node standing where the sender
     put it is not written down. The map's draft keeps every node, and here
     that would freeze everything a recipient ever looked at: the sender's next
     arrangement would show nowhere;
   - a new arrangement from the sender does not throw it away. The map's draft
     is dropped when the committed layout changes; for snapshots a different
     layout in the next one is the ordinary case;
   - its key is the base's declared name in a space of its own, shared by every
     snapshot of that base and apart from the map's draft.

   Every engine checked keeps one localStorage for all local files, so the next
   snapshot of the base finds it (ADR-0018, «What to check»). */
const snapshotKey = (s: Drafting) => PREF.snapshotLayout(s.model.id);

function movedHere(s: Drafting): Moves {
  let stored: { nodes?: unknown } | null = null;
  try { stored = JSON.parse(localStorage.getItem(snapshotKey(s)) || "null"); } catch { return {}; }
  const nodes = stored && stored.nodes;
  return nodes && typeof nodes === "object" && !Array.isArray(nodes) ? nodes as Moves : {};
}

/* The moves of nodes this snapshot does not hold, kept as they are: they were
   made in another snapshot of this base and are not this page's to forget. */
function movedElsewhere(s: Drafting): Moves {
  const here = new Set(s.graph.nodes.map((node) => node.id));
  return Object.fromEntries(Object.entries(movedHere(s)).filter(([id]) => !here.has(id)));
}

function keepMoved(s: Drafting, nodes: Moves): void {
  const sorted = Object.fromEntries(Object.keys(nodes).sort().map((id) => [id, nodes[id]]));
  if (Object.keys(sorted).length) localStorage.setItem(snapshotKey(s), JSON.stringify({ nodes: sorted }));
  else localStorage.removeItem(snapshotKey(s));
}

/* The draft belongs to one browser, and exists for a page that cannot write
   files: one opened from a file, not served. It records the committed layout
   it was laid over, so a rebuild that moved the nodes wins over scratch work
   left in a tab months ago. Without that, a stale draft would override the repository
   for ever, and the map would refuse to look like the file for no visible
   reason.

   Nothing is caught here. Storage can be full, or blocked in a private window,
   and a failure swallowed here would leave the nodes moved, nothing kept, and
   no one told. The caller reports it. */
export function persistDraft(s: Drafting): void {
  if (s.model.snapshot){
    const kept = movedElsewhere(s);
    for (const [id, pair] of Object.entries(positions(s.graph.nodes))){
      const sent = s.model.layout.nodes[id];
      if (sent && (pair[0] !== sent[0] || pair[1] !== sent[1])) kept[id] = pair;
    }
    keepMoved(s, kept);
    return;
  }
  localStorage.setItem(layoutKey(s), JSON.stringify({
    base: JSON.stringify(s.model.layout.nodes),
    nodes: positions(s.graph.nodes),
  }));
}

export function forgetDraft(s: Drafting): void {
  if (s.model.snapshot){ keepMoved(s, movedElsewhere(s)); return; }
  localStorage.removeItem(layoutKey(s));
}

function draft(s: Drafting): Moves | null {
  /* A snapshot reads the recipient's moves and nothing of the map's draft: its
     own rule and its own key, above. */
  if (s.model.snapshot) return movedHere(s);
  let stored: { base?: unknown; nodes?: unknown } | null = null;
  try { stored = JSON.parse(localStorage.getItem(layoutKey(s)) || "null"); } catch { return null; }
  if (!stored || typeof stored !== "object") return null;
  if (!stored.nodes || typeof stored.nodes !== "object" || Array.isArray(stored.nodes)) return null;
  return stored.base === JSON.stringify(s.model.layout.nodes) ? stored.nodes as Moves : null;
}

/* Three layers, in order: the algorithm, then what the repository holds, then
   what this browser has not handed over yet. Each moves only the nodes it knows
   about, so a note added since the last arrangement keeps the place the
   algorithm gave it. The first two are laid by the projection (projectMap in
   core/planes/map.ts); this is the third.

   Exported from here and imported by whoever lays the map (mount.ts,
   files.ts), rather than found by function hoisting: an order that holds only
   by agreement is what the modules exist to avoid. */
export function applyDraft(s: Drafting): void {
  const local = draft(s);
  if (local) place(s.graph.nodes, local);
}
