/* Numbers a base computes about its neighbours.
 *
 * A measurement is the other half of what a connections base holds. The half
 * that accumulates is prose: an observation, appended, marked with who claimed
 * it and awaiting someone to confirm it. This half does not accumulate — it is
 * recomputed and overwritten, which is exactly why a schedule suits it and why
 * it lives inside the generated block of a note rather than in a new file each
 * time. A standing question is a question asked once and repeated; its answer
 * needs a fixed place, not a growing pile.
 *
 * The declaration is data and the computation is code, the same way `kbdd check` is
 * code over data. A kind nobody implements is an error naming both, not a
 * quietly empty block.
 */
import { parse as parseYaml } from "yaml";

import { block, bodyOf, inject } from "./block.ts";
import { noteTargets } from "./links.ts";
import type { Bases, LinkTarget } from "./links.ts";
import type { BaseLanguage } from "./language.ts";
import { sayer, wordsFor } from "./words/index.ts";

function fail(message: string): never { throw new Error(message); }
const q = (value: unknown) => `'${value}'`;

export interface Measure { id: string; title: string; target_note: string; kind: Kind }

/* One base as a measure sees it: its name, what it declared as neighbours, and
   its notes as text. */
export interface MeasuredBase {
  name: string;
  bases: Bases;
  notes: { path: string; body: string }[];
}

export function parseMeasure(text: string, where: string): Measure {
  const raw = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: top level must be a mapping`);
  for (const field of ["id", "title", "target_note", "kind"])
    if (typeof raw[field] !== "string" || !raw[field].trim())
      fail(`${where}: missing required field ${q(field)}`);
  if (!KINDS.includes(raw.kind))
    fail(`${where}: unknown kind ${q(raw.kind)}, expected one of ${q(KINDS.join(", "))}`);
  return { id: raw.id, title: raw.title, target_note: raw.target_note, kind: raw.kind };
}

/* A base name is whatever the base declared, and a bare vertical bar in it
   would end the table cell early. */
const cell = (text: string) => text.replaceAll("|", "\\|");

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");

/* One base's notes, split by whether they reach across a boundary. `bases` is
   the base's own declaration, so what counts as "across" is the base's answer
   rather than this module's guess. */
function boundary({ notes, bases }: MeasuredBase){
  const out: { path: string; across: LinkTarget[] }[] = [];
  for (const note of notes){
    const across = noteTargets(note.path, note.body, bases).filter((t) => t.base !== null);
    if (across.length) out.push({ path: note.path, across });
  }
  return out;
}

/* How separate the bases actually are, and which way they lean on each other.
 *
 * The share is the load-bearing number. Two corpora split out of one keep
 * pointing at each other for a while, and the share is what says whether that
 * faded — a pair that never separates is one base carrying the ceremony of two.
 */
export function crossBase(bases: MeasuredBase[], language: BaseLanguage): string {
  /* The base's own language: the table is written into its notes, in the
     words the tool has for it (ADR-0019). */
  const say = sayer(wordsFor(language));
  const rows = bases.map((base) => {
    const edge = boundary(base);
    return { name: base.name, notes: base.notes.length, edge };
  });

  const lines = [
    `| ${say("measure.base")} | ${say("measure.notes")} | ${say("measure.border")} | ${say("measure.share")} |`,
    "|---|---|---|---|",
  ];
  let notes = 0;
  let edges = 0;
  for (const row of rows){
    notes += row.notes;
    edges += row.edge.length;
    lines.push(`| ${cell(row.name)} | ${row.notes} | ${row.edge.length} | ${pct(row.edge.length, row.notes)} |`);
  }
  lines.push(`| **${say("measure.total")}** | **${notes}** | **${edges}** | **${pct(edges, notes)}** |`);

  const pairs: string[] = [];
  for (const row of rows){
    const to: Record<string, number> = {};
    for (const note of row.edge)
      for (const link of note.across)
        if (link.base !== null) to[link.base] = (to[link.base] ?? 0) + 1;
    for (const [name, count] of Object.entries(to).sort())
      pairs.push(`| ${cell(row.name)} | ${cell(name)} | ${count} |`);
  }
  if (pairs.length)
    lines.push("", `| ${say("measure.from")} | ${say("measure.to")} | ${say("measure.links")} |`,
                "|---|---|---|", ...pairs);

  return lines.join("\n");
}

/* Whether a note on disk is its built text in everything but what its
 * measurements read.
 *
 * A reading falls behind when a neighbour changes, and the base that holds it
 * changed nothing: that is a notice, where every other difference from the
 * build is drift (ADR-0024). The question is asked of two texts: the built
 * text, with each measurement's body put back as the disk holds it, is the
 * disk's text or it is not.
 *
 * Only the body is put back. The frame of a block names the measure file, and
 * that file is the base's own: a note without the block, or with a block
 * written from another file, is drift.
 */
export function sameButForReadings(onDisk: string, built: string, measures: { id: string; source: string }[]): boolean {
  let settled = built;
  for (const { id, source } of measures){
    const reading = bodyOf(onDisk, id, source);
    if (reading === null) return false;
    settled = inject(settled, id, block(id, source, reading));
  }
  return settled === onDisk;
}

/* Every measurement the tool knows how to take. Adding one is a function here
   and a file in the base that wants it.

   The kinds a measure file may name are read off this table. With a list of
   their own beside it, a kind added to the list alone would parse and then
   fail the build with a call to nothing. */
export const MEASURES = { "cross-base": crossBase };
export type Kind = keyof typeof MEASURES;
export const KINDS = Object.keys(MEASURES) as Kind[];
