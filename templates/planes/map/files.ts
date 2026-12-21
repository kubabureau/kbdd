/* What the map does with the files: the selection exported, the layout written
   or reverted. Saving a note is not here: the reader owns it. */
import { layout, layoutText, place } from "../../../core/planes/map.ts";
import { ownAddress, isLive, saveFile, snapshot, writeFile } from "../../js/server.ts";
import { fit } from "./camera.ts";
import { applyDraft, forgetDraft, persistDraft } from "./drafts.ts";
import { applyFilter } from "./filter.ts";
import { placeLabels } from "./labels.ts";
import { draw } from "./render.ts";
import type { MapState } from "./state.ts";

/* What a person reads when they open the layout file. It is written from here
   because nothing else writes it: the build only ever reads it. It is
   text in the base's own file, so it takes the base language — what the base
   declared — and never the person's switch (ADR-0019). */
const noteIn = (s: Pick<MapState, "host">): string => s.host.tBase("map.layout_file_note");

const failed = (err: unknown) => (err instanceof Error ? err.message : String(err));

/* The selection, as a file somebody without the tool can open (ADR-0018). The
   positions go with it because they are the sender's screen: half the nodes
   were placed by the algorithm, which would place them differently among fewer.
   Named by what the base calls itself, never by its folder. */
export async function exportSelection(s: Pick<MapState, "graph" | "host" | "model" | "sel">): Promise<void> {
  const ids = [...s.sel];
  if (!ids.length) return;
  const positions = Object.fromEntries(s.graph.nodes.filter((n) => s.sel.has(n.id))
    .map((n) => [n.id, [Math.round(n.x), Math.round(n.y)] as [number, number]]));
  try {
    const html = await snapshot(ownAddress(), ids, positions, s.host.lang(), s.host.t);
    if (await saveFile(`${s.model.id}-kbdd.html`, html))
      s.host.status(s.host.t("map.exported", { n: ids.length }));
  } catch (err){ s.host.status(s.host.t("map.export_failed", { why: failed(err) })); }
}

/* Whether the arranged map goes into the base's file: on a served page of a
   base this machine writes into. A base connected read-only is refused by the
   server, so its page keeps a draft as a page opened from a file does
   (ADR-0012). */
const writesLayout = (s: Pick<MapState, "model">) => isLive() && !s.model.readOnly;

/* Where an arranged map goes. On a served page it is a file in the
   repository — that is the whole point: a layout that lives in one browser is
   lost by the next machine, the next profile, or a cleared site setting. A
   page opened from a file has nowhere to write, so the browser keeps a draft.

   Failure is reported rather than swallowed: dragging the nodes and quietly
   keeping nothing loses a person's work without a word. */
export async function saveLayout(s: Pick<MapState, "graph" | "host" | "model">): Promise<void> {
  try {
    if (writesLayout(s)) await writeFile(ownAddress(), s.model.layout.path, layoutText(s.graph.nodes, noteIn(s)), s.host.t);
    else persistDraft(s);
  } catch (err){
    s.host.status(s.host.t("map.layout_failed", { why: failed(err) }));
  }
}

/* Back to what the repository holds: the draft this browser accumulated is
   dropped, and a node the committed layout never knew about falls back to the
   algorithm. On a served page there is no draft, so the button reverts
   to the layout of the last build — and writes that back, or the map and the
   file would disagree from here on.

   placeLabels() runs because labels are placed by measuring, not derived from
   the node positions. Without it they would stay where the previous layout put
   them, next to nothing. */
export async function resetLayout(s: MapState): Promise<void> {
  forgetDraft(s);
  layout(s.graph, 500); place(s.graph.nodes, s.model.layout.nodes); applyDraft(s);
  draw(s); applyFilter(s); fit(s); placeLabels(s);
  if (writesLayout(s)) await saveLayout(s);
}
