/* What counts as a link between notes, in one place.

   Links are ordinary markdown links, not wikilinks resolved by stem. A wikilink
   lets a note move between folders without touching a single reference;
   a markdown link buys portability — they render in GitHub and in any
   editor — and pay for it by being relative: move a note and every link into it
   is wrong. That trade is only safe with a check, which is why the check runs on
   every `kbdd check` against these same rules.

   This module is the only idea of what a link is. It knows nothing about the DOM
   and nothing about the filesystem, which is what lets the browser bundle it and
   the build import it — one module, not two implementations obliged to agree.

   Two exclusions are deliberate. Code, comments and front matter are cut out
   before parsing (`text.ts`), so a note that *documents* the link syntax does
   not acquire links from the example, and the map draws no edge the reader
   cannot show. And whether a target exists is not decided here: existence is a question for
   whoever holds the files.

   A link may also name another base — `neighbour:design/flows.md`.
   The name is one this base declared; the path after it runs from that base's
   root, not from the note, because the note has no business knowing where the
   other base sits on disk. Such a link is a reference and not an edge: the note
   it names is not on this map and cannot be drawn on it. */
import { prose, section } from "./text.ts";

/* The names a base declared for its neighbours. Only the names matter here — what
   they map to is somebody else's question — so any record of them will do. */
export type Bases = Readonly<Record<string, unknown>>;

/* One link as written, and where it leads: `base` is the neighbour it names or
   null for this base; `resolved` is null when the path climbs out. */
export interface LinkTarget { target: string; base: string | null; resolved: string | null }

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/* A target that leaves the base: an address with a scheme, or `//host/x`, which
   names a host and takes the scheme of whatever page it is opened from. The
   second is no path from the root of anything here — read as one, it would be
   an in-app path that skips the scheme rule, and a link `kbdd check` calls
   broken. */
export const isExternal = (target: string) => SCHEME.test(target) || target.startsWith("//");

/* The address an external target opens. A page of a base is opened from a file
   as often as from the server, and `//host` would follow it to `file:` there, so
   it is written as the web it means. */
export const urlOf = (target: string) => (target.startsWith("//") ? `https:${target}` : target);
export const NOTE_HREF = /\.md(#|$)/;

/* Schemes a `<name>:path.md` target may legitimately be. Anything else shaped
   like one and not declared is a mistake rather than a link to the web: a base
   renamed, a typo, or a note naming the very base it sits in. Left as an
   external link it would look right and go nowhere, which is the failure this
   whole layer exists to make impossible.

   The same list is the names no base may take (`base.ts`, `declaration.ts`):
   a base called `https` would swallow every external link in the corpus. One
   list, because a scheme added to one side only would be a URL here and a base
   name there. */
export const SCHEMES = new Set(["http", "https", "mailto", "file", "data", "ftp", "tel"]);

export function looksLikeBase(target: string, bases: Bases): string | null {
  const at = target.indexOf(":");
  if (at <= 0 || !NOTE_HREF.test(target)) return null;
  const name = target.slice(0, at);
  if (name in bases || SCHEMES.has(name) || !/^[a-z][a-z0-9-]*$/.test(name)) return null;
  return name;
}

/* A target that names another base, peeled into the name and the rest. Declared
   names only: an undeclared prefix is left alone, so `https:` stays a URL. */
export function splitBase(target: string, bases: Bases): { base: string; rest: string } | null {
  const at = target.indexOf(":");
  if (at <= 0) return null;
  const name = target.slice(0, at);
  return name in bases ? { base: name, rest: target.slice(at + 1) } : null;
}

/* A path segment as it was meant rather than as it was typed.
 *
 * A markdown link destination is a URL, and percent-encoding is how a URL
 * carries a space or a Cyrillic letter: any wiki or Obsidian export writes
 * `%D0%A1%D1%83%D1%89…` where the file on disk says `Сущности`. Undecoded, most
 * links of such a corpus read as broken — and only a corpus nobody arranged
 * for this tool shows it, because the tool writes its own paths plainly and
 * its own base stays green (ADR-0001).
 *
 * A `%` that is not an escape is left standing. `decodeURIComponent` throws on
 * it, and a folder honestly called `100%` is likelier than a link that meant
 * something else.
 */
const decodeSegment = (seg: string) => {
  if (!seg.includes("%")) return seg;
  try { return decodeURIComponent(seg); } catch { return seg; }
};

export function resolveLink(base: string, target: string): string | null {
  const clean = target.split("#")[0];
  if (!clean || clean.startsWith("/")) return null;
  const dir = base.includes("/") ? base.slice(0, base.lastIndexOf("/")) : "";
  const parts = dir ? dir.split("/") : [];
  /* Split first, then decode: `%2F` is a slash inside a name and not a
     separator, and splitting on it would invent a folder nobody made.

     Decoded before `.` and `..` are tested, and that order is the point.
     `%2E%2E` is `..`; left encoded it would look like an ordinary segment here
     and climb later, inside the `join` that asks the disk about it — where
     nothing is checking. */
  for (const raw of clean.split("/")){
    const seg = decodeSegment(raw);
    /* A decoded segment that holds a separator is refused rather than re-split.
       No file on this kind of system is named with a slash in it, so `%2F` is
       either a mistake or a way in: re-split, `%2E%2E%2F%2E%2E%2Fetc.md` climbs
       out of the base through a path that never looks like a climb. */
    if (seg.includes("/")) return null;
    if (!seg || seg === ".") continue;
    if (seg === ".."){ if (!parts.length) return null; parts.pop(); }
    else parts.push(seg);
  }
  return parts.join("/");
}

/* A link has text: `[](x.md)` gives a person nothing to click, and it shows
   the characters instead, so it is no edge on the map either. A bracket inside
   the text is escaped with a backslash, as CommonMark reads it. The text is the
   first group; the target is `linkTarget` of the match. The reader takes links
   by this same pattern, so a link the map draws is a link the reader shows.

   The destination is written in the forms CommonMark allows and other tools
   write: in angle brackets, where it may hold spaces; bare, with balanced
   parentheses inside it; either followed by a title in quotes or parentheses.
   Matched only bare and untitled, a broken link of the other forms is green
   and a working one draws no edge.

   The text does not cross a line. The reader shows a link on one line, and a
   text that may cross lines makes every unclosed `[` scan to the next `]`:
   a note of a hundred thousand of them takes over half a minute to check.

   Global, and shared by every caller: so it is read with `matchAll` or
   `replace` only, which copy it or start from 0. `exec` or `test` would carry
   `lastIndex` from one note into the next, and the second note would be read
   from the middle. */
export const LINK = /\[((?:[^\]\\\n]|\\.)+)\]\((?:<([^<>\n]*)>|((?:[^()\s]|\([^()\s]*\))+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?[ \t]*\)/g;

/* Where a link of `LINK` leads, whichever form its destination was written in.
   An image of `IMAGE` keeps its source in the same groups. */
export const linkTarget = (m: RegExpMatchArray | string[]): string => m[2] ?? m[3];

/* An image: `![alt](src)`, with the destination in the forms a link's takes.
   The alt is the first group and may be empty; the source is `linkTarget` of
   the match. A `!` written escaped is text, and what follows it is a link.

   An image is not a link: it shows something and leads nowhere, so it is no
   edge on the map and `kbdd check` asks nothing of its source. But the two are
   written alike, so both readers of a note take the images out first and look
   for links in what is left (`imageless`, and `inline` in markdown.ts): read
   in the other order, `![alt](x.md)` is a link to `x.md` with a `!` before it,
   and a badge, a link whose text is an image, is a link to the picture. Global
   like `LINK`, and read the same way. */
export const IMAGE = /(?<!\\)!\[((?:[^\]\\\n]|\\.)*)\]\((?:<([^<>\n]*)>|((?:[^()\s]|\([^()\s]*\))+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?[ \t]*\)/g;

/* The text with each image blanked to a filler of the same length, so a match
   found here is at the same place in the text. The filler is a character a
   link's text may hold, so a badge is still a link with text; the reader sets
   an image aside under the same character. */
const FILLER = "\u0002";
export const imageless = (text: string) => text.replace(IMAGE, (image) => FILLER.repeat(image.length));

/* The links a note writes in its prose: code, comments and front matter cut
   out, and images set aside. */
const written = (text: string) => imageless(prose(text)).matchAll(LINK);

/* The text of a link as a person reads it: an escaped bracket or backslash
   without its backslash. */
export const linkText = (written: string) => written.replace(/\\([[\]\\])/g, "$1");

/* Text made safe to stand as the text of a link: what `linkText` reads back
   as the same text. */
export const asLinkText = (text: string) => text.replace(/[[\]\\]/g, "\\$&");

/* Every target shaped like a link into a base this one never declared, in the
   order of writing. A separate question from `noteTargets`, which reads only the
   declared ones, and asked of the same prose for the same reason. */
export function undeclaredTargets(text: string, bases: Bases): string[] {
  return [...written(text)]
    .map(linkTarget)
    .filter((target) => looksLikeBase(target, bases) !== null);
}

/* Every link to a note in the prose: as it was written, and where it lands.
   `resolved` is null when the target climbs out of the repository, which is a
   broken link rather than an absent one — the caller needs to tell them apart to
   say anything useful. Order is the order of writing, duplicates and all,
   because a report about a link names the one the person typed. */
export function noteTargets(base: string, text: string, bases: Bases = {}): LinkTarget[] {
  const out: LinkTarget[] = [];
  for (const m of written(text)){
    const target = linkTarget(m);
    if (target.startsWith("#") || !NOTE_HREF.test(target)) continue;
    const other = splitBase(target, bases);
    /* Checked before the scheme test on purpose: `neighbour:` looks exactly like
       a URL scheme, and only the base's own declaration tells the two apart. */
    if (other){ out.push({ target, base: other.base, resolved: resolveLink("", other.rest) }); continue; }
    if (isExternal(target)) continue;
    out.push({ target, base: null, resolved: resolveLink(base, target) });
  }
  return out;
}

/* A link that names a section, and the note the section is looked for in. */
export interface PlaceTarget { target: string; resolved: string | null; fragment: string }

/* Every link in the prose that names a section of a note of this base: of
   another note (`b.md#part`) or of the note itself (`#part`), where
   `resolved` is that note. The fragment is as written; which heading it means
   is the reader's rule (`sectionOf` in markdown.ts), not a rule about links.

   A link into another base is not here: `neighbour:` is shaped as a scheme
   and goes out with the web, declared or not. The reader opens the
   neighbour's page at the note and drops the section (markdown.ts), so there
   the section is not a place the link is followed to, and a note of another
   base is not read to check a link of this one. */
export function placeTargets(base: string, text: string): PlaceTarget[] {
  const out: PlaceTarget[] = [];
  for (const m of written(text)){
    const target = linkTarget(m);
    const hash = target.indexOf("#");
    if (hash < 0) continue;
    const fragment = target.slice(hash + 1);
    if (hash === 0){ out.push({ target, resolved: base, fragment }); continue; }
    if (!NOTE_HREF.test(target) || isExternal(target)) continue;
    out.push({ target, resolved: resolveLink(base, target), fragment });
  }
  return out;
}

/* The links inside one named section of a note, and `null` when the note has no
   such section at all.
 *
 * Used for the section a closed note names its closer under: the difference
 * between «has no section» and «has one that names nobody» is the difference
 * between forgetting the rule and misapplying it, and the two deserve different
 * words.
 *
 * The heading is given rather than known here, because it belongs to the base
 * that declared it (ADR-0010). */
export function sectionTargets(base: string, text: string, heading: string,
                               bases: Bases = {}): LinkTarget[] | null {
  const body = section(text, heading);
  return body === null ? null : noteTargets(base, body, bases);
}

/* What the graph is drawn from: resolved, deduplicated, sorted, so a rebuild of
   an unchanged note produces an unchanged payload. Links into another base are
   left out — the note at the far end is not a node on this map. */
export function noteLinks(base: string, text: string, bases: Bases = {}): string[] {
  return [...new Set(noteTargets(base, text, bases)
    .filter((t) => t.base === null).map((t) => t.resolved).filter((r): r is string => Boolean(r)))].sort();
}
