/* What is on the disk inside a project, declared or not.
 *
 * Its own module, and the distinction is the reason. `read-base.ts` walks what the
 * project *declared* — that is ADR-0001 made concrete, and everything the tool
 * builds comes through it. This walks past the declaration on purpose, because
 * somebody has to see what is there before they can declare any of it.
 *
 * Living in one file with the declared walk, the two would read as variations of
 * one idea. They are opposites, and the difference is the load-bearing one in
 * this tool.
 *
 * What makes that safe is what this does not do. It reads and reports; it
 * declares nothing, writes nothing, and proposes nothing. The count of `.md`
 * under a folder is a fact from the disk — «this folder looks like
 * documentation» is not, and is nobody's business here (ADR-0013).
 *
 * Two callers, one answer: the connection screen shows it to a person, the MCP
 * shell hands it to an agent.
 */
import { type Dirent, existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";

import type { Folders, Inside } from "../core/connection-screen.ts";
import { Refused } from "../core/refusal.ts";
import { canonical, isBase } from "./paths.ts";

/* Why a path a client named leads out of the base on disk, or null when it
 * stays inside: `outsideBase` of the core, asked of the disk.
 *
 * The core refuses `/` and `..` by the string, and stays pure; only the disk
 * knows where a symbolic link inside the project leads. So the real path is
 * asked here, at the edge, before a read or a write. A path not there yet is
 * judged by the nearest part of it that is, because that is where a write
 * would make it. A link that leads to nothing leads out: a write through it
 * makes its target, wherever that is.
 */
export function leadsOutside(root: string, path: string): Refused | null {
  const there = (at: string) => { try { lstatSync(at); return true; } catch { return false; } };
  let at = resolve(root, path);
  while (!there(at)) at = dirname(at);
  let real: string | null;
  try { real = realpathSync(at); } catch { real = null; }
  const realRoot = realpathSync(root);
  if (real !== null && (real === realRoot || real.startsWith(realRoot + sep))) return null;
  return new Refused("path-resolves-outside", { path }, `path does not resolve inside the base: ${path}`);
}

/* The text of a file, and whether it was UTF-8. Read lossy all the same, so a
 * page and an agent can still read the note; the answer is for whoever must
 * not take the lossy text for the file: `kbdd check` names such a note, and
 * nothing writes over it. Decoded as UTF-8 with replacement characters and no
 * word, a note in Latin-1 would be saved back with U+FFFD over every byte that
 * is not ASCII. */
const STRICT = new TextDecoder("utf-8", { fatal: true });
export function readText(file: string): { text: string; utf8: boolean } {
  const bytes = readFileSync(file);
  try { return { text: STRICT.decode(bytes), utf8: true }; }
  catch { return { text: bytes.toString("utf8"), utf8: false }; }
}

/* Whether a path from a root is on disk, spelled as the disk spells it.
 *
 * `existsSync` answers yes to a link in the wrong case on a file system that
 * ignores case, as macOS's does by default; the same base checked on Linux
 * reports the link broken, and the map, which keys notes by their names, draws
 * no edge for it. So every segment is asked of its folder's listing. Unicode
 * normal forms are not told apart: a name typed on one system and saved on
 * another differs in them and is the same name.
 *
 * The walk goes on by the name the listing holds, not by the one the link
 * writes. A file system that tells normal forms apart, as Linux's do, opens a
 * folder only under its own form, and asked for the path as the link writes it,
 * it says that nothing is there. One listing is read once per folder per
 * `spelled` made, because a check asks this of every link. */
export function spelled(): (root: string, rel: string) => boolean {
  /* A folder's names, each under its NFC form. */
  const listings = new Map<string, Map<string, string> | null>();
  const names = (dir: string) => {
    if (!listings.has(dir)){
      try { listings.set(dir, new Map(readdirSync(dir).map((n) => [n.normalize("NFC"), n]))); }
      catch { listings.set(dir, null); }
    }
    return listings.get(dir);
  };
  return (root, rel) => {
    let at = root;
    for (const seg of rel.split("/").filter((x) => x && x !== ".")){
      if (seg === ".."){ at = dirname(at); continue; }
      const onDisk = names(at)?.get(seg.normalize("NFC"));
      if (onDisk === undefined) return false;
      at = join(at, onDisk);
    }
    /* A listing names a link whose target is gone; the disk does not have it. */
    return existsSync(at);
  };
}

/* The text of a file the base cannot do without, read only if it stays inside.
 *
 * For the declaration, above all: a base is what it says about itself, and a
 * declaration read through a link out of the base would be somebody else's
 * saying it — its name, its knowledge, its neighbours. A data file the base can
 * do without is skipped and named instead (`read-base.ts`); this one cannot be
 * skipped, so it is refused, by the same rule.
 */
export function readInside(root: string, path: string): string {
  const away = leadsOutside(root, path);
  if (away) throw away;
  return readFileSync(join(root, path), "utf8");
}

/* A folder this walk does not enter: the editor's and the tool's own (a dot),
 * installed packages, and build output its maker tagged as a cache.
 *
 * The screen and the agent ask on every step into a folder, inside a project and
 * over the disk when a project is chosen, and these are most of the disk. None of them is the project's knowledge: they
 * belong to the tool that made them. Only marks that say so are read — the one
 * name no project uses for its own text, and the Cache Directory Tagging
 * Standard file, which cargo writes into `target/`. A guess by name would hide
 * a `vendor/` or a `target/` of somebody's notes. The walk of declared knowledge
 * does not use this: a declaration is the person's word, read as written. */
const PACKAGES = "node_modules";
const CACHE_TAG = "CACHEDIR.TAG";
const passedBy = (dir: string, entry: Dirent) =>
  entry.name.startsWith(".")
  || (entry.isDirectory() && (entry.name === PACKAGES || existsSync(join(dir, entry.name, CACHE_TAG))));

/* The walk inside one project.
 *
 * The ceiling is the project's own root, because a declared path is a path from
 * that root and `..` is refused by the model anyway. Notes are offered beside
 * folders, because a declared path may be a single file — the connections base
 * declares `README.md` and `measures.md`.
 *
 * Paths come back relative to the project, so what the screen shows is exactly
 * what goes into the config. Absolute here would mean the page holding one form
 * and sending another.
 *
 * Every folder carries how many `.md` are under it. That is a fact read off the
 * disk and not a guess about what they mean: where a project keeps its
 * knowledge is the person's to say, and deliberately not answered here
 * (ADR-0013). The number is what makes the list worth showing at all: in a
 * real project it is the difference between `docs 228` and `vendor 388`, and
 * the choice between them is the person's.
 *
 * A symbolic link that leads out of the base is neither counted nor offered:
 * the walk of declared knowledge does not follow it, so its notes would be a
 * number nobody takes, and the names behind it are not this base's to show.
 */
const linksOut = (root: string, path: string, entry: Dirent) =>
  entry.isSymbolicLink() && leadsOutside(root, path) !== null;

export function notesUnder(root: string, rel: string): number {
  let n = 0;
  let entries: Dirent[] = [];
  try { entries = readdirSync(join(root, rel), { withFileTypes: true }); } catch { return 0; }
  for (const entry of entries){
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    if (passedBy(join(root, rel), entry) || linksOut(root, path, entry)) continue;
    if (entry.isDirectory()) n += notesUnder(root, path);
    else if (entry.name.endsWith(".md")) n++;
  }
  return n;
}

export function within(root: string, at: unknown): Inside {
  /* Asked as a path from the project's root, and kept there. A request naming
     somewhere else is answered with the root rather than refused: the walk is a
     view, and the refusal that matters happens when something is declared. */
  const rel = String(at || "").replace(/^\/+/, "");
  const full = resolve(root, rel);
  const lexically = full === root || full.startsWith(root + "/")
    ? relative(root, full) : "";
  /* And the disk: a symbolic link inside the project can lead out of it. */
  const here = lexically && leadsOutside(root, lexically) ? "" : lexically;
  const parent = here ? (dirname(here) === "." ? "" : dirname(here)) : null;
  /* What the base declares is not repeated here. Whoever asked already knows —
     the screen has the roster, the agent has `knowledge` — and two sources for
     one fact agree right up until the first of them is late. */
  const answer: Inside = { at: here, parent, entries: [] };
  let entries: Dirent[] = [];
  try { entries = readdirSync(join(root, here), { withFileTypes: true }); }
  catch (err){ return { ...answer, error: String((err as Error).message || err) }; }
  for (const entry of entries){
    /* A folder the count does not enter is not offered either: its count would
       be a number nobody took. A dot folder would also come back empty, since
       the walk that reads knowledge skips it too. */
    const path = here ? `${here}/${entry.name}` : entry.name;
    if (passedBy(join(root, here), entry) || linksOut(root, path, entry)) continue;
    if (entry.isDirectory())
      answer.entries.push({ name: entry.name, path, folder: true,
                            notes: notesUnder(root, path) });
    else if (entry.name.endsWith(".md"))
      answer.entries.push({ name: entry.name, path, folder: false, notes: 1 });
  }
  answer.entries.sort((a, b) => (a.folder !== b.folder ? (a.folder ? -1 : 1)
    : (a.name < b.name ? -1 : 1)));
  return answer;
}

/* Whether the walk reaches a resolved path: the ceiling itself or a folder
   under it. One rule for the walk and for what the server takes from the
   screen, so the server never acts on a folder the walk could not show. */
export const underCeiling = (path: string, ceiling: string) => {
  /* Asked of the real paths: compared by spelling, a symbolic link under the
     ceiling to a folder above it would let the walk list, and connect reach,
     what lies above. */
  const [at, top] = [canonical(path), canonical(ceiling)];
  return at === top || at.startsWith(top + sep);
};

/* The folders under one, for the connection screen to walk, under a ceiling.
 *
 * The page has no directory picker — two of the three browser engines hand a
 * page no folder (ADR-0006) — so the walk is the server's and the page shows
 * what it says. The ceiling is the home directory: above it lie /etc and
 * everybody else's files, and a person looking for a project of theirs has no
 * business being walked through them by a list.
 *
 * Whether a folder is a base is a fact about the disk, and it is said here.
 * What a base calls itself is a reading of its declaration, which this walk
 * does not do: `nameOf` answers it, and answers null when there is no name to
 * offer. The screen then offers the folder's own name rather than a folder the
 * tool's corpus happens to be called (ADR-0001).
 */
export function folders(at: string | null, ceiling: string,
                        nameOf: (root: string) => string | null): Folders {
  const asked = resolve(at || ceiling);
  const here = underCeiling(asked, ceiling) ? asked : ceiling;
  const parent = here === ceiling ? null : dirname(here);
  let entries: Folders["entries"] = [];
  try {
    entries = readdirSync(here, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !passedBy(here, e))
      .map((e) => ({ name: e.name, path: join(here, e.name), base: isBase(join(here, e.name)) }))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch (err){
    return { at: here, parent, ceiling, home: homedir(), entries: [], named: null,
             error: String((err as Error).message || err) };
  }
  return { at: here, parent, ceiling, home: homedir(), entries, base: isBase(here),
           named: isBase(here) ? nameOf(here) : null };
}
