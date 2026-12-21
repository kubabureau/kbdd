/* Going into a base — the move the atlas is for.
 *
 * The atlas shows what bases touch on; changing a note belongs to the base that
 * owns it. So a click on a collapsed base opens that base, and “Edit” on a
 * note of one offers to go there rather than editing it through a page that
 * holds only its edge (ADR-0006). The note is named in the address so the base
 * opens on it, already in editing.
 *
 * A service of the page rather than the reader's: the map asks it too, and a
 * plane reaches the page only through services. So it holds no host;
 * the caller says how to find a note — the collapsed base's own node carries
 * the address of its page.
 */
import type { AtlasNote, Note } from "../../core/payload.ts";

/* What going in needs of a note: the base it belongs to and, for a note rather
   than a base, its file. A base menu has only the name, and says just that. */
type Into = Pick<AtlasNote, "base"> & Partial<Pick<AtlasNote, "file">>;

export function dive(note: Note | Into, noteOf: (id: string) => Note | AtlasNote | undefined): boolean {
  if (!("base" in note) || !note.base) return false;
  const base = noteOf(note.base);
  const page = base && "page" in base ? base.page : null;
  if (!page) return false;
  location.href = note.file
    ? `${page}?note=${encodeURIComponent(note.file)}&edit=1`
    : page;
  return true;
}
