/* The design tokens, read from the file that declares them, and their audit.
 *
 * Every value the pages use is a custom property in tokens.css. The audit finds
 * two faults that the stylesheet itself never shows: a token that only the dark
 * theme declares, and a token that is in no group. The audit is a unit test,
 * so it runs on every change.
 */

const DECL = /(--[\w-]+)\s*:\s*([^;}]+)/g;
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const DARK_MEDIA = /@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{/g;
const ROOT = /(?:^|,)\s*[a-zA-Z]*:root\b/;
const COMMENT = /\/\*[\s\S]*?\*\//g;
const LIGHT_SCOPE = '[data-theme="light"]';
const DARK_SCOPE = '[data-theme="dark"]';

export type Tokens = Record<string, string>;

/* The groups a token can belong to, each by the stems of its names. A stem that
   ends in `-` is a prefix. A token that matches none is a fault: either the
   group is missing here, or the name strays from the scheme the rest follow. */
const GROUPS = [
  ["surface", "bg panel ink muted line line- shadow shadow- ring bad"],
  ["accent", "accent accent-"],
  ["canvas", "c1 c2 c3 c4 c5 c6"],
  ["types", "c-"],
  ["font", "font-"],
  ["text", "text-"],
  ["leading", "leading-"],
  ["space", "sp-"],
  ["radius", "r-"],
  ["motion", "motion- ease"],
  ["measure", "measure measure-"],
] as const;
export type Group = typeof GROUPS[number][0];

function declarations(block: string): Tokens {
  const out: Tokens = {};
  for (const m of block.matchAll(DECL)) out[m[1]] = m[2].trim();
  return out;
}

/* Separate what sits inside a dark colour-scheme query from everything else.
   Brace matching rather than a regex: a media query holds whole rules, and
   `[^}]*` would stop at the first one. */
function splitDarkMedia(css: string): [string, string] {
  const outside: string[] = [];
  const inside: string[] = [];
  let pos = 0;
  for (;;){
    DARK_MEDIA.lastIndex = pos;
    const found = DARK_MEDIA.exec(css);
    if (!found){ outside.push(css.slice(pos)); return [outside.join(""), inside.join("")]; }
    outside.push(css.slice(pos, found.index));
    let depth = 1;
    let i = found.index + found[0].length;
    const start = i;
    while (i < css.length && depth){
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    inside.push(css.slice(start, i - 1));
    pos = i;
  }
}

/* Custom properties declared for the light theme, and for the dark one.
 *
 * Themes are told apart by *where* a declaration sits, not by how its selector
 * happens to be spelled. A rule on `:root` is light unless it is inside a dark
 * colour-scheme query or scoped to `[data-theme="dark"]`; a rule explicitly
 * scoped to `[data-theme="light"]` is light wherever it sits.
 *
 * Matching the literal `:root{` would read correctly only for the one spelling
 * this project happens to use. Written the other legal way — a bare `:root`
 * inside the media query — it would silently fill the light column with dark
 * values, which is worse than failing.
 */
export function parseTokens(css: string): { light: Tokens; dark: Tokens } {
  /* Comments are stripped before parsing: otherwise they stick to the selector
     of the next rule, and `:root` would not sit at its start. */
  const [plain, inDarkMedia] = splitDarkMedia(css.replace(COMMENT, ""));
  const light: Tokens = {};
  const dark: Tokens = {};
  const sources: [string, boolean][] = [[plain, false], [inDarkMedia, true]];

  for (const [source, defaultDark] of sources){
    for (const m of source.matchAll(RULE)){
      const selector = m[1].trim();
      if (!ROOT.test(selector)) continue;
      const bucket = selector.includes(DARK_SCOPE) ? dark
        : (selector.includes(LIGHT_SCOPE) && !selector.includes(":not(")) ? light
        : (defaultDark ? dark : light);
      Object.assign(bucket, declarations(m[2]));
    }
  }
  return { light, dark };
}

/* The group a token belongs to by its name, or null when it fits none. */
export function groupOf(name: string): Group | null {
  const stem = name.slice(2);
  for (const [key, stems] of GROUPS)
    for (const prefix of stems.split(" "))
      if (stem === prefix || (prefix.endsWith("-") && stem.startsWith(prefix))) return key;
  return null;
}

/* The audit of a stylesheet: the two themes as declared, and the two faults,
   each sorted so that a failure reads the same on every run. */
export function auditTokens(css: string){
  const { light, dark } = parseTokens(css);
  return {
    light, dark,
    /* A dark override of nothing: the light theme has no such token, so a rule
       that reads it has no value in light. */
    onlyDark: Object.keys(dark).filter((name) => !(name in light)).sort(),
    ungrouped: Object.keys(light).filter((name) => groupOf(name) === null).sort(),
  };
}
