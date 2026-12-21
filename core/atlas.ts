/* What a collapsed base is, for both sides of an atlas: the build that folds a
 * neighbour into one node and the page that draws that node and reads it out.
 * Its own module so the page can draw a base without importing the build's
 * `compose.ts`, which reads layouts and folds bases.
 */
import { asLinkText } from "./links.ts";
import type { AtlasNote } from "./payload.ts";
import type { Say } from "./words/index.ts";

/* The node a collapsed base leaves behind. Its own type, so the map says at a
   glance where one base ends and the next begins: the boundary is drawn
   rather than remembered. */
export const BASE_TYPE = "base";
/* How big a collapsed base is drawn, in the units the map is laid out in. The
   renderer needs it to draw the circle and the arrangement needs it to keep the
   boundary notes off it, so it is one constant with one owner rather than two
   that agree until somebody changes one. */
export const BASE_RADIUS = 46;

/* What a collapsed base says in the reader, in the words the caller speaks:
   the page's, so the counts follow the switch. A rule of the atlas, so here
   rather than in the page, and a test asks it without a browser. Markdown,
   because the reader shows a note's body, and the way in is a link it opens. */
export function baseBody(note: Pick<AtlasNote, "title" | "page" | "collapsed">, say: Say): string {
  const counts = note.collapsed ?? { notes: 0, shown: 0, hidden: 0 };
  /* The link is built here and the words only fill it: a link written inside a
     word would be markup every translation copies by hand. */
  const way = note.page ? `[${asLinkText(say("atlas.base_whole_link"))}](${note.page})` : null;
  return `# ${note.title}\n\n`
    + (way ? `${say("atlas.base_whole", { map: way })}\n\n` : "")
    + `- ${say("atlas.base_notes", { n: counts.notes })}\n`
    + `- ${say("atlas.base_shown", { n: counts.shown })}\n`
    + `- ${say("atlas.base_hidden", { n: counts.hidden })}\n`;
}
