/* The markdown parser of the reader: a note's text in, its HTML out.
 *
 * In the domain because it is a rule over text and nothing else, so node checks
 * it without a browser.
 *
 * Three things it does not know about the base and must not: whether a note
 * exists at a given path, whether a block has a diagram ready for it, and where
 * the neighbouring bases answer. The page knows them from its payload, and
 * hands them in as a `World`.
 */
import { closesBlock, opensBlock } from "./block.ts";
import { IMAGE, isExternal, LINK, linkTarget, linkText, NOTE_HREF, resolveLink, splitBase, urlOf } from "./links.ts";
import { INLINE_CODE, closesFence, frontMatter, heading, opensFence, uncommented } from "./text.ts";
import type { Say } from "./words/index.ts";

export interface World {
  hasNote(path: string): boolean;
  /* A file of the project outside the declared knowledge: not a note
     to open, and not a broken link either. */
  hasFile(path: string): boolean;
  /* The address a file of the project loads from in this page, for an image a
     note shows; null when the page has no way to the file. The page's, because
     only the page knows where it stands: behind a server, as a file inside
     the base, or as a snapshot sent alone. */
  fileSrc(path: string): string | null;
  graph(id: string): unknown;
  /* Where a neighbour answers: an address, null for closed, false for a base
     this machine does not have (ADR-0008). */
  bases: Record<string, string | null | false>;
  /* What a link says when it leads to something a snapshot did not take. Set
     only on an exported snapshot, which is also the only page where a dead link
     means «not exported» rather than «broken» (ADR-0018). */
  gone: string | null;
  /* The schemes a link may open, lower case; null for any. Either way never one
     of NEVER, which run code or carry a page of their own. */
  schemes: ReadonlySet<string> | null;
  /* What a diagram with nothing drawn for it says instead; null shows its
     source as code. Words of the page that has the map, so not the domain's. */
  mermaidNote: string | null;
  /* The words of a link's title into another base. The caller's, so the page
     says them in the language it speaks now and follows the switch. */
  say: Say;
  /* The address of a note of this page, in the page's own form: the page's,
     because only the page knows how it names a note in its address
     (templates/page/address.ts). A real address, so the keyboard reaches the
     link, a middle click opens it and a copy keeps it. */
  noteHref(path: string): string;
}

/* A world that knows nothing: no note, no diagram, no neighbour, and links that
   open only the web and mail. A start for a caller to build its world on, not
   a world: it has no words, because a default language would be English
   chosen for a page that may speak Russian, so the caller gives its own `say`. */
export const NOWHERE: Omit<World, "say"> = {
  hasNote: () => false, hasFile: () => false, fileSrc: () => null, graph: () => null, bases: {}, gone: null,
  schemes: new Set(["http", "https", "mailto"]), mermaidNote: null,
  /* No note here, so no address of one is ever asked for. */
  noteHref: (path) => { throw new Error(`a world with no notes has no address for ${path}`); },
};

/* What a heading's text is as a place in its note, and what the section a link
   names is: one rule for both, so a link written the way a heading reads finds
   it. Lower case, letters and digits of any script, `-` and `_`; every space
   a `-`. Running it twice changes nothing, so a link that already names the
   place in this form keeps it. */
export const slug = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");

/* The id a heading carries in the page. Prefixed, because the page's own
   elements have ids too, and a heading called «Edit» must not become the editor
   (`#edit`). */
export const headingId = (section: string): string => `section-${section}`;

/* A section as a link writes it after `#`: percent-encoded as often as not,
   and read by the heading rule. */
export const sectionOf = (fragment: string): string => {
  let said = fragment;
  try { said = decodeURIComponent(fragment); } catch { /* a `%` that is not an escape */ }
  return slug(said);
};

/* A link to a note of this page, and to a place in it when it names one: the
   page's address of it, and the note and the section for the page's own click. */
function noteLink(t: string, path: string, section: string | null, world: World): string {
  const at = section ? ` data-at="${esc(section)}"` : "";
  const href = world.noteHref(path) + (section ? `#${encodeURIComponent(section)}` : "");
  return `<a class="wl" href="${esc(href)}" data-wl="${esc(path)}"${at}>${t}</a>`;
}

/* The reader opens `obsidian://` and the other schemes a note links to, and
   refuses these alone: they run code, or carry a page of their own, instead of
   opening something. A browser stops most of them by itself; the reader does
   not rely on it. */
const NEVER = new Set(["javascript", "data", "vbscript", "blob", "filesystem"]);

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

const opens = (url: string, world: World) => {
  const scheme = url.slice(0, url.indexOf(":")).toLowerCase();
  return !NEVER.has(scheme) && (!world.schemes || world.schemes.has(scheme));
};

/* Bold, italic and strike over escaped text. An underscore pair is italic only
   between non-letters, so a snake_case_word stays a word. */
function emphasis(s: string): string {
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");
  return s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
}

/* One link as HTML: its text, already escaped and emphasised, and its target. */
function anchor(t: string, u: string, base: string, world: World): string {
  // `u` comes from an already escaped string — a second esc would double ampersands.
  /* No address a note means holds a control character or a backslash. A
     browser strips a leading control character, so `\u0001javascript:`
     would pass the scheme test and run as a script; and it reads `/\\host` as
     `//host`, off the site in the same tab. */
  if (/[\u0000-\u001f\u007f\\]/.test(u)) return `<a class="wl dead">${t}</a>`;
  /* Nor does an address begin with a space, which `[x](< …>)` can write: a
     browser drops it, and the scheme after it was never judged. */
  if (u !== u.trimStart() && isExternal(u.trimStart())) return `<a class="wl dead">${t}</a>`;
  /* Before the scheme test: `neighbour:` is shaped exactly like a URL scheme,
     and only the base's own declaration separates the two.

     Where that base answers is told to the page, name by name, and the path
     after the name runs from its root — so the link is a page load with the
     note named in the address, which is the move “Edit in base” already
     makes (ADR-0007). Told no address, the page says what the link is and goes
     nowhere: that base is closed, or this is a built file with no server
     behind it. */
  const other = NOTE_HREF.test(u) ? splitBase(u, world.bases) : null;
  /* A neighbour was not exported either, and reads the same as a note that
     stayed behind: grey, going nowhere, saying why. */
  if (other && world.gone) return `<a class="wl dead" title="${esc(world.gone)}">${t}</a>`;
  if (other){
    const at = world.bases[other.base];
    const path = resolveLink("", other.rest.split("#")[0]);
    const base = { base: other.base };
    if (at && path)
      return `<a class="wl other" href="${esc(at)}?note=${encodeURIComponent(path)}"`
           + ` title="${esc(world.say("markdown.open_in_base", base))}">${t}</a>`;
    /* Two reasons for going nowhere, and they are not the same thing to
       read. Closed is a base this machine has, shut at the moment; absent is a
       base it does not have, and no amount of opening things will help
       (ADR-0008). One sentence for both would make a person try. */
    const why = world.say(at === false ? "markdown.in_base_absent" : "markdown.in_base", base);
    return `<a class="wl other${at === false ? " absent" : ""}" title="${esc(why)}">${t}</a>`;
  }
  if (isExternal(u)){
    const url = urlOf(u);
    return opens(url, world) ? `<a href="${url}" target="_blank" rel="noopener">${t}</a>` : `<a class="wl dead">${t}</a>`;
  }
  /* A sibling page is a real link and opens. The atlas needs it: a collapsed
     base offers its own map, and that map is a file beside this one rather
     than a note inside it. */
  if (/\.html$/.test(u)) return `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  /* And on a server that same map is a screen named by a path. Not a note, so
     not resolved as one — it is a place in this application to go to. */
  if (u.startsWith("/")) return `<a href="${u}">${t}</a>`;
  /* A place in the note itself. */
  if (u.startsWith("#") && base && world.hasNote(base)) return noteLink(t, base, sectionOf(u.slice(1)) || null, world);
  const path = NOTE_HREF.test(u) ? resolveLink(base || "", u) : null;
  const hash = u.indexOf("#");
  return path && world.hasNote(path)
    ? noteLink(t, path, hash < 0 ? null : sectionOf(u.slice(hash + 1)) || null, world)
    : path && world.hasFile(path) ? `<a class="wl file" title="${esc(world.say("markdown.project_file"))}">${t}</a>`
    : `<a class="wl dead"${world.gone ? ` title="${esc(world.gone)}"` : ""}>${t}</a>`;
}

/* Where an image may load from besides the project's own files: the web, and
   the note itself as `data:image/`. A list of what is allowed, not of what is
   refused. An `<img>` runs nothing whatever it is handed, an SVG included, so
   the list is not what keeps a script out; it keeps the page from asking the
   machine for `file:` or another application's scheme while a note is only
   being read. `data:image/` is here because it is the one image that needs
   nothing but the note: it shows in a page opened from a file, with no
   network, and in a snapshot sent alone. A remote image that cannot be
   reached does not load, and the browser says its alt. */
const loads = (url: string) => /^https?:/i.test(url) || /^data:image\//i.test(url);

/* One image as HTML, from its alt and its source as the note writes them.
   A source with no scheme is a file of the project, found from the note as a
   link is found, and loaded from where the page says the files are. An image
   the page cannot show is its alt, said as text. */
function image(alt: string, src: string, base: string, world: World): string {
  const said = esc(alt);
  const gone = `<span class="img gone">${said}</span>`;
  /* By the rule a link's address is refused by, above. */
  if (/[\u0000-\u001f\u007f\\]/.test(src)) return gone;
  let at: string | null;
  if (isExternal(src)) at = loads(urlOf(src)) ? urlOf(src) : null;
  else {
    const path = resolveLink(base || "", src);
    at = path ? world.fileSrc(path) : null;
  }
  return at === null ? gone : `<img src="${esc(at)}" alt="${said}">`;
}

function inline(src: string, base: string, world: World){
  const code: string[] = [];
  let s = src.replace(INLINE_CODE, (_, _run: string, c: string) => { code.push(c); return "\u0000" + (code.length - 1) + "\u0000"; });
  /* Images first, by the order the link layer reads in (`IMAGE`, links.ts):
     what is left of a badge is a link whose text is the image set aside. The
     alt goes into an attribute, so nothing set aside is put back inside it:
     code in it is its text, and no control character stays, a marker typed
     into the note by hand included. */
  const images: string[] = [];
  s = s.replace(IMAGE, (...m: string[]) => {
    const alt = linkText(m[1]).replace(/\u0000(\d+)\u0000/g, (_, i: string) => code[+i] ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, "");
    images.push(image(alt, linkTarget(m), base, world));
    return "\u0002" + (images.length - 1) + "\u0002";
  });
  /* A link is set aside as soon as it is HTML, and emphasis runs on the text
     around it: run over the HTML, a `*` or `~~` in an address or a title
     becomes markup inside the attribute. Found before the text is escaped,
     because a destination in angle brackets and a quoted title are written
     with the characters escaping changes; its parts are escaped one by one. */
  const links: string[] = [];
  s = s.replace(LINK, (...m: string[]) => {
    links.push(anchor(emphasis(esc(linkText(m[1]))), esc(linkTarget(m)), base, world));
    return "\u0001" + (links.length - 1) + "\u0001";
  });
  s = emphasis(esc(s)).replace(/\u0001(\d+)\u0001/g, (_, i: string) => links[+i])
    .replace(/\u0002(\d+)\u0002/g, (_, i: string) => images[+i] ?? "");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${esc(code[+i])}</code>`);
}

/* A note's front matter is not shown; its parser is the build's own. */
export function md(src: string, base: string, world: World): string {
  const body = frontMatter(src).body;
  return blocks(uncommented(body).split("\n"), body.split("\n"), base, world, noPlaces());
}

/* The places of one note as the walk meets them: how many times each heading
   text has been seen, and every place given, in the order of writing. */
interface Places { times: Map<string, number>; given: string[] }
const noPlaces = (): Places => ({ times: new Map(), given: [] });

/* A heading as a place. The id it writes for itself (`{#id}`, text.ts) when it
   writes one; otherwise its text with its marks dropped — a link's address,
   code's backticks, emphasis. Either by the rule a link's section is read by,
   so a link finds an id written in another case too; an id that names nothing
   by that rule leaves the text. `seen` counts the places of one note, so a
   second «Intro» is `intro-1`. */
function placeOf(h: { name: string; id: string | null }, seen: Places): string {
  const plain = h.name.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*~]/g, "");
  const place = (h.id !== null && slug(h.id)) || slug(plain);
  const times = seen.times.get(place) ?? 0;
  seen.times.set(place, times + 1);
  const given = times ? `${place}-${times}` : place;
  seen.given.push(given);
  return given;
}

/* Every place of a note a link can name: what its headings carry as ids in the
   reader, without the prefix, in the order of writing. For `kbdd check`, which
   asks whether the section a link names is there.

   Found by the walk that draws the note, with a world that knows nothing, not
   by a second reading of headings: which line is a heading depends on the
   fences, the comments, the quotes and the lists around it, and two readers of
   that would call a section missing that the reader finds. The HTML is thrown
   away; a note is walked once per check, and only if a link names a section of
   it. */
export function places(src: string): Set<string> {
  const seen = noPlaces();
  const body = frontMatter(src).body;
  blocks(uncommented(body).split("\n"), body.split("\n"), "", { ...NOWHERE, say: () => "" }, seen);
  return new Set(seen.given);
}

/* The blocks of a text with no front matter: a quote's lines come back here, so
   a quote that opens with a rule is not taken for front matter.

   Comments are blanked in `lines` by the rule the link layer cuts them by, so
   the reader shows no link the map does not draw. The markers of a generated
   block are comments too, and are read from `raw`, line for line the same. */
function blocks(lines: string[], raw: string[], base: string, world: World, seen: Places): string {
  const out: string[] = [];
  let i = 0;
  // Which generated block the line is inside, if any. A Mermaid fence inside
  // one is not shown as code or as a picture: the reader draws the diagram
  // itself from the same data the generator used, so it looks like the rest of
  // the app.
  let block: string | null = null;
  while (i < lines.length){
    const line = lines[i];

    const begin = opensBlock(raw[i]);
    if (begin !== null){ block = begin; i++; continue; }
    if (closesBlock(raw[i])){ block = null; i++; continue; }

    /* Fences by the rule the link layer cuts code by (text.ts), so what the
       reader shows as an example is what makes no link on the map. */
    const fence = opensFence(line);
    if (fence){
      const lang = fence.info;
      const buf: string[] = [];
      i++;
      while (i < lines.length && !closesFence(fence, lines[i])) buf.push(lines[i++]);
      i++;
      if (lang === "mermaid" && block && world.graph(block))
        out.push(`<div class="diagram" data-graph="${esc(block)}"></div>`);
      else if (lang === "mermaid" && world.mermaidNote)
        out.push(`<p class="mermaid-note">${esc(world.mermaidNote)}</p>`);
      else out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    if (!line.trim()){ i++; continue; }
    const h = heading(line);
    if (h){
      out.push(`<h${h.level} id="${esc(headingId(placeOf(h, seen)))}">${inline(h.name, base, world)}</h${h.level}>`);
      i++;
      continue;
    }
    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)){ out.push("<hr>"); i++; continue; }
    if (/^>/.test(line)){
      const buf: string[] = [];
      while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${blocks(buf, buf, base, world, seen)}</blockquote>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")){
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(lines[i]); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c, base, world)}</th>`).join("")}</tr></thead><tbody>` +
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, base, world)}</td>`).join("")}</tr>`).join("") + "</tbody></table>");
      continue;
    }
    const listType = /^\s*[-*+]\s+/.test(line) ? "ul" : (/^\s*\d+[.)]\s+/.test(line) ? "ol" : null);
    if (listType){
      const items: string[] = [];
      const re = listType === "ul" ? /^\s*[-*+]\s+/ : /^\s*\d+[.)]\s+/;
      while (i < lines.length && re.test(lines[i])){
        const raw = lines[i++].replace(re, "");
        const task = raw.match(/^\[( |x|X)\]\s*(.*)$/);
        items.push(task
          ? `<li class="task"><input type="checkbox" disabled${task[1] === " " ? "" : " checked"}>${inline(task[2], base, world)}</li>`
          : `<li>${inline(raw, base, world)}</li>`);
      }
      out.push(`<${listType}>${items.join("")}</${listType}>`);
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !opensFence(lines[i]) && !heading(lines[i])
           && !/^(>|\s*[-*+]\s|\s*\d+[.)]\s|\s*\|)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join(" "), base, world)}</p>`);
  }
  return out.join("\n");
}
