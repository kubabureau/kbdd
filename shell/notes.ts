/* Writing a note into a base: what a write must meet before the file changes,
 * and the whole act for a caller that writes and rebuilds.
 *
 * A use case and not a shell's: the agent's shell and the page's server both
 * write notes, and a rule kept in one of them is a door left open in the other.
 * Kept in the MCP shell alone, it would let the server write notes with no type,
 * link or demand checked at all. `admit` is the rule; `save` is admit, the write, the
 * notices, the rebuild and the check, which is what an agent is answered with.
 * The server admits and writes by itself, because it marks its own writes for
 * its watcher and does not rebuild under an open page.
 *
 * Data, like the rest of the ring: a refusal is thrown, and what it turns into
 * is the caller's.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { type Base, type Hand, outsideBase, outsideKnowledge, parseBase, steersAnAgent } from "../core/base.ts";
import type { Note } from "../core/payload.ts";
import { Refused } from "../core/refusal.ts";
import { readNotes, writtenType } from "../core/spa.ts";
import { writeAtomic } from "./atomic.ts";
import { type Inspected, apply, inspect } from "./built.ts";
import { BASE_FILE } from "./paths.ts";
import { byMachineRule, writable } from "./registry.ts";
import { type Unchecked, dangling, knowledgeFiles, linksSorted, unmet } from "./read-base.ts";
import { leadsOutside, readInside, readText } from "./walk.ts";

function fail(message: string): never { throw new Error(message); }

/* What a note about to be written becomes, once it is admitted. */
export interface Admitted { base: Base; written: string | null; becomes: Note; unchecked: Unchecked[] }

/* `was` is the text a write was made over, when the writer knows it: the page
   sends what its reader opened, and a file changed on disk since is refused
   rather than overwritten. The agent's shell sends none: an agent reads
   and writes at once, and its last write wins. `by` is whose hand writes: an
   agent writes no hidden path and no instruction file of an agent (ADR-0012). */
export function admit(registry: string, root: string, path: string, text: string, was?: string,
                      by: Hand = "person"): Admitted {
  /* First: a base this machine connected read-only takes no note, however good
     the note is (ADR-0012). */
  writable(registry, root);
  const base = parseBase(readInside(root, BASE_FILE), BASE_FILE,
                         { machine: byMachineRule(registry, root) });
  if (!path) throw new Refused("path-missing", {}, "path is missing");
  /* Before the knowledge check, because a `..` climbs past it too:
     `kb/../../escape.md` starts with `kb/`, so the declared-path rule reads it
     as inside and it lands two levels above the base. */
  const outside = outsideBase(path);
  if (outside) throw outside;
  /* Even under knowledge a person declared: what an agent writes there would
     steer every later session, and that is the person's to write (ADR-0012). */
  const steering = by === "agent" ? steersAnAgent(path) : null;
  if (steering) throw steering;
  /* And by the disk: a symbolic link inside the project can lead out of it. */
  const away = leadsOutside(root, path);
  if (away) throw away;
  if (!path.endsWith(".md"))
    throw new Refused("not-a-note", { path }, `only notes are written, and a note ends in .md: ${path}`);
  const beyond = outsideKnowledge(base, path);
  /* Whoever sends text over such a note read it lossy, the page and an agent
     alike, and written back it would lose the note's bytes. */
  if (existsSync(join(root, path)) && !readText(join(root, path)).utf8)
    throw new Refused("not-utf-8", { path }, `${path} is not UTF-8 on disk: it is not written over, `
                      + "because the text sent was read with replacement characters. Convert it to UTF-8 first");
  if (was !== undefined){
    const now = existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : null;
    if (now !== was)
      throw new Refused("changed-on-disk", { path },
                        `${path} changed on disk since it was opened: read it again before saving`);
  }
  if (beyond)
    throw new Refused(beyond.code, beyond.params,
                      `${beyond.message}. Declare the path first, or write somewhere the project named.`);

  /* Asked twice, of the same core rule. Once with no vocabulary, to learn
     what the note says about itself; once with the base's own, which is
     where a type outside it refuses. Two questions, and neither is answered
     here. */
  const written = writtenType(text);
  if (written !== null && base.strict && !base.types.some((t) => t.id === written)){
    const declared = base.types.map((t) => t.id).join(", ");
    throw new Refused("type-undeclared", { type: written, declared },
                      `${path}: type '${written}' is not declared by this base. Declared: ${declared}`);
  }
  /* What the note becomes, links and files of the project as the build would
     sort them: the page is told the files from this. The note itself is
     one of the notes, written or not yet. */
  const isNote = new Set([...knowledgeFiles(root, base.knowledge).files, path]);
  const sorted = linksSorted(root, base.bases, isNote);
  let becomes: Note;
  try {
    [becomes] = readNotes([{ path, text }],
                          { known: base.strict ? base.types.map((t) => t.id) : null,
                            default: base.default }, sorted.linksOf, sorted.filesOf);
  } catch (err){ fail(String((err as Error).message || err)); }

  /* A section a link names is looked for in the note it leads to: in the text
     being written for the note itself, and on disk for another note of the
     base. */
  const textOf = (at: string) => (at === path ? text : isNote.has(at) ? readText(join(root, at)).text : null);
  const { broken, unchecked } = dangling(registry, root, [{ path, body: text }], base.bases, textOf);
  if (broken.length)
    throw new Refused("broken-links", { targets: broken.map(([, target]) => target).join(", ") },
                      `this note names ${broken.length} target(s) that are not there: `
                      + broken.map(([, target]) => target).join(", ")
                      + ". Write them first, or fix the links: the build refuses this too.");

  /* What this hand can fix, it is made to fix now: a declared rule
     refuses before the file changes, where a test would only report after
     (ADR-0011). A demand carrying `backlink` is the one exception and stays
     a notice below — the note that closes another is written by whoever
     gets there, possibly a later hand, and refusing here would forbid legal
     work (ADR-0010). */
  const byThisHand = { ...base,
                       required: (base.required ?? []).filter((r) => !r.backlink) };
  const short = unmet([becomes], byThisHand);
  if (short.length)
    throw new Refused("requires-more", { whys: short.map((c) => c.why).join("; ") },
                      `this base requires more of this note: ${short.map((c) => c.why).join("; ")}`);

  return { base, written, becomes, unchecked };
}

/* The whole act: admitted, written, said about, rebuilt and checked. */
export async function save(registry: string, root: string, path: string, text: string, by: Hand = "person"){
  const { base, written, becomes, unchecked } = admit(registry, root, path, text, undefined, by);
  const fresh = !existsSync(join(root, path));
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeAtomic(join(root, path), text);

  /* Legal, and still worth saying. A note that declared no type takes the
     default and stands on the map among whatever else took it — which can
     cost a note its place, with `kbdd check` green the whole time. */
  const notices = [];
  if (base.strict && written === null)
    notices.push(`no type is written in it, so it is '${becomes.type}' — the base's default`);
  if (becomes.status && !base.required?.some((r) => r.when.status))
    notices.push(`status '${becomes.status}' is a free word here: no demand in `
                 + "this base mentions status, so nothing checks it");
  /* A link into a base nothing here could look at. Legal, written, and
     nobody here can say whether it lands — which is exactly the middle
     class, and exactly why it is not the refusal above (ADR-0008). Absence
     and silence are said apart: a base that is not here is a circumstance,
     a base that is here and unreadable is somebody's to fix. */
  for (const near of [...new Set(unchecked.map((u) => u.base))].sort()){
    /* Found: `near` is read off this same list. */
    const { why } = unchecked.find((u) => u.base === near)!;
    notices.push(why.kind === "unreadable"
      ? `it links into '${near}', and whether that base is on this machine cannot be `
        + `told: ${why.unreadable.length} connected base(s) could not be read`
      : `it links into '${near}', and no base connected here declares that name: `
        + "those links are written but not checked");
  }

  /* The note is on disk by now, so a rebuild that fails — for a reason anywhere
     in the base, such as a diagram meant for a note nobody wrote — does not
     make the write a failure. The answer says what is true: written, not
     rebuilt, and why; without a build there is no check to report. */
  let rebuilt: string[];
  let after: Inspected;
  try {
    rebuilt = (await apply(registry, root)).files.filter((f) => f.changed).map((f) => f.path);
    after = await inspect(registry, root);
  } catch (err){
    return { written: path, created: fresh, type: becomes.type, notices, rebuilt: [],
             unbuilt: String((err as Error).message || err) };
  }

  /* What `kbdd check` reds on and the refusal above could not catch, said in
     the field made for saying. Only demands carrying `backlink` get this
     far: a note is closed by whoever writes the note that closes it, which
     may be a later hand — and `kbdd check` reds the whole base, so refusing here
     would let one unclosed note forbid every write (ADR-0010).

     What this write is answerable for, and nothing else: the note it wrote,
     and any note it left open by writing this one. The second is real and
     easy to miss — write the closer without naming back what it closes, and
     the complaint lands on the other note entirely.

     In `kbdd check`'s own words. Its own line, even, when the note is not this
     one: `why` alone reads as a sentence about whatever was just written,
     which is exactly the note it is not about. */
  for (const { note, why, hand } of after.unmet){
    if (note === path) notices.push(why);
    else if (hand === path) notices.push(`${note}: ${why}`);
  }

  return { written: path, created: fresh, type: becomes.type, notices, rebuilt, check: after };
}
