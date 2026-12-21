/* What a note is obliged to carry, and whose hand fixes it when it does not.
 *
 * The rule belongs to the corpus and not to the tool: it holds for what a base
 * declared in `required:` and for nothing else (ADR-0001). A base that declares
 * nothing hears nothing; one that declares an empty list has said so on purpose
 * — «considered, nothing is required» — which is a different sentence from
 * silence, and today the same behaviour (ADR-0010).
 *
 * Presence is checked, never the value. `- Area: links and the map. This
 * decision is about where they meet` satisfies its demand exactly as `- Area:
 * links` does: a label line often carries a sentence after the value, and a
 * declared vocabulary of values would call every such line wrong.
 *
 * A complaint carries three things: the note that falls short, `why`, and the
 * `hand` whose editing fixes it. They differ only for a closer that stayed
 * silent — a write can leave a note short without ever touching it.
 */
import type { Base, When } from "./base.ts";
import { noteTargets } from "./links.ts";
import type { LinkTarget } from "./links.ts";
import { prose, section } from "./text.ts";

/* What a demand reads of a note. Structural rather than the payload's own note
   type, so the rule does not depend on the module that builds the page. */
export interface RequiredNote { path: string; body: string; type: string; status: string }
/* One demand a note does not meet: `hand` is the file that has to change. */
export interface Unmet { note: string; why: string; hand: string }

/* Whether a demand speaks about this note. Both keys are «and», a missing key
   is «any», so an empty `when` is every note. */
function speaksOf(when: When, note: RequiredNote){
  if (when.type !== null && note.type !== when.type) return false;
  if (when.status !== null && !when.status.includes(note.status)) return false;
  return true;
}

/* Why this note was asked. With a status it names the note's own — which is
   what a person sees in the file. Without one the demand is about the type,
   and «is adr and has no …» is not a sentence in English. */
function complain(when: When, note: RequiredNote, lack: string){
  if (when.status !== null) return `is ${note.status} and ${lack}`;
  if (when.type !== null) return `${lack}, required of ${when.type}`;
  return lack;
}

/* A label is a list item, not any occurrence of the word: a paragraph saying
   the rule exists is not the rule being followed. An item opens with `-`, `*`
   or `+`, as the reader takes one. */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const carries = (text: string, label: string) =>
  new RegExp(`^[ \\t]*[-*+][ \\t]+${escape(label)}[ \\t]*:`, "m").test(text);

export function unmet(notes: RequiredNote[], base: Pick<Base, "required" | "bases">): Unmet[] {
  if (!base.required || !base.required.length) return [];
  const by = new Map(notes.map((n) => [n.path, n]));
  const out: Unmet[] = [];
  const say = (note: RequiredNote, why: string, hand: string) => out.push({ note: note.path, why, hand });

  for (const note of notes){
    /* Code is cut out on the same argument the link parser cuts it out on: a
       note that documents the syntax must not acquire obedience from the example. */
    const said = prose(note.body);
    for (const demand of base.required){
      if (!speaksOf(demand.when, note)) continue;

      if (demand.label !== null){
        if (!carries(said, demand.label))
          say(note, complain(demand.when, note, `carries no «${demand.label}:»`), note.path);
        continue;
      }

      const body = section(note.body, demand.section);
      if (body === null){
        say(note, complain(demand.when, note, `has no «${demand.section}»`), note.path);
        continue;
      }
      /* Emptiness is only asked of a demand that wants nothing else. Where
         `backlink` follows, the link check says something more exact about the
         same fault, and this one would take its words away. */
      if (!demand.backlink){
        if (!prose(body).trim())
          say(note, complain(demand.when, note, `says nothing under «${demand.section}»`),
              note.path);
        continue;
      }

      const named = noteTargets(note.path, body, base.bases)
        .filter((t): t is LinkTarget & { resolved: string } => Boolean(t.resolved));
      /* A note is closed by a note of its own base: a decision is
         superseded by a decision of the base that made it, and a neighbour's
         word closing it would let another base change this one's decisions. */
      const own = named.filter((t) => t.base === null);
      if (!own.length){
        say(note, named.length
          ? `«${demand.section}» names no note of this base: a note is closed by a note of its own base`
          : `«${demand.section}» names no note`, note.path);
        continue;
      }
      for (const closer of own){
        const far = by.get(closer.resolved);
        if (!far) continue;               // a link to nowhere: `dangling` says so
        const back = noteTargets(far.path, far.body, base.bases)
          .some((t) => t.base === null && t.resolved === note.path);
        if (!back) say(note, `${closer.resolved} does not name it back`, closer.resolved);
      }
    }
  }
  /* By note, then by why: two complaints about one note keep a fixed order, so
     a rebuild of an unchanged base produces an unchanged list. */
  const key = (c: Unmet) => `${c.note}\n${c.why}`;
  return out.sort((a, b) => (key(a) < key(b) ? -1 : 1));
}
