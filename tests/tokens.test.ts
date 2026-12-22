/* Tests for the design tokens: a value must be read as declared, a comment
 * must never become one, and the shipped tokens.css must pass the audit.
 *
 *     node tests/tokens.test.ts
 *
 * Themes are told apart by *where* a declaration sits, not by how its selector
 * happens to be spelled - the cases below are the legal spellings, including the
 * ones this project does not use.
 */
import "./machine-guard.ts";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { auditTokens, groupOf, parseTokens } from "../core/tokens.ts";
import { TOOL } from "../shell/assemble.ts";
import { ok, report } from "./harness.ts";

const GUARDED = `:root{ --bg:#fff; --ink:#000; }
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){ --bg:#111; --ink:#eee; }
}
:root[data-theme="dark"]{ --bg:#111; --ink:#eee; }
`;

const SPLIT = `:root{ --bg:#fff; --ink:#000; }
@media (prefers-color-scheme: dark){
  :root{ --bg:#111; --ink:#eee; }
  :root[data-theme="light"]{ --bg:#fff; --ink:#000; }
}
:root[data-theme="dark"]{ --bg:#111; --ink:#eee; }
`;

const LIGHT = { "--bg": "#fff", "--ink": "#000" };
const DARK = { "--bg": "#111", "--ink": "#eee" };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function themes(){
  for (const [name, css] of [["the guarded form", GUARDED],
                             ["a bare :root inside the media query", SPLIT]]){
    const { light, dark } = parseTokens(css);
    ok(`${name}: light is light`, same(light, LIGHT), JSON.stringify(light));
    ok(`${name}: dark is dark`, same(dark, DARK), JSON.stringify(dark));
  }

  let found = parseTokens(':root, :root[data-theme="light"]{ --bg:#fff; }\n');
  ok("a selector list still counts as light", same(found.light, { "--bg": "#fff" }),
     JSON.stringify(found.light));

  found = parseTokens("@media (prefers-color-scheme:dark){ html:root{ --bg:#111; } }");
  ok("an element-prefixed :root is recognised",
     same(found.dark, { "--bg": "#111" }) && !Object.keys(found.light).length,
     JSON.stringify(found));

  found = parseTokens(":root{ --bg:#fff; }\n@media (prefers-color-scheme: light){ :root{ --bg:#eee; } }");
  ok("a light media query is not mistaken for a dark one",
     same(found.light, { "--bg": "#eee" }) && !Object.keys(found.dark).length,
     JSON.stringify(found));
}

function comments(){
  let found = parseTokens(":root{\n  /* --text-h1: the size of a note's title, said in prose. */\n"
    + "  --text-h1:25px; --text-h2:clamp(15px,2vw,17px);\n}");
  ok("a comment mentioning --token: is not read as a declaration",
     same(found.light, { "--text-h1": "25px", "--text-h2": "clamp(15px,2vw,17px)" }),
     JSON.stringify(found.light));

  found = parseTokens(":root{ /* a brace } in prose */ --bg:#fff; }");
  ok("a brace inside a comment does not end the block", same(found.light, { "--bg": "#fff" }),
     JSON.stringify(found.light));

  found = parseTokens("/* @media (prefers-color-scheme: dark) is only mentioned here */\n:root{ --bg:#fff; }");
  ok("a media query named in a comment opens nothing",
     same(found.light, { "--bg": "#fff" }) && !Object.keys(found.dark).length,
     JSON.stringify(found));
}

/* The two faults of the audit, each on a stylesheet made to have it, so that a
   clean shipped file cannot pass for an audit that finds nothing. */
function faults(){
  const found = auditTokens(`${GUARDED}:root[data-theme="dark"]{ --night-only:#000; }\n`);
  ok("a token only the dark theme declares is a fault", same(found.onlyDark, ["--night-only"]),
     JSON.stringify(found.onlyDark));
  ok("and one in no group is a fault", same(auditTokens(":root{ --bg:#fff; --zz-odd:1px; }").ungrouped,
     ["--zz-odd"]), JSON.stringify(auditTokens(":root{ --bg:#fff; --zz-odd:1px; }").ungrouped));
  ok("a stem is a whole name unless it ends in a dash", groupOf("--bg") === "surface"
     && groupOf("--bgx") === null && groupOf("--text-h1") === "text" && groupOf("--text") === null);
}

/* Every file under `dir` whose name `keep` accepts, read and joined. */
function readTree(dir: string, keep: (name: string) => boolean): string {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && keep(entry.name))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8")).join("\n");
}

function shipped(){
  const found = auditTokens(readFileSync(join(TOOL, "templates", "styles", "tokens.css"), "utf8"));
  const light = found.light;
  ok("the shipped light palette is non-trivial", Object.keys(light).length > 30,
     String(Object.keys(light).length));
  ok("and the dark theme overrides some of it", Object.keys(found.dark).length > 0);
  ok("every dark override also exists in light", !found.onlyDark.length, JSON.stringify(found.onlyDark));
  ok("every token is in a group", !found.ungrouped.length, JSON.stringify(found.ungrouped));

  // The regression this pins: prose in a comment must not become the value.
  ok("--text-h1 is a size, not a sentence", light["--text-h1"] === "25px", light["--text-h1"]);

  /* Every page ships every token, so a token that no style layer and no page
     code reads is weight for a page the tool does not build. */
  const STYLES = join(TOOL, "templates", "styles");
  const layers = readdirSync(STYLES).filter((name) => name.endsWith(".css") && name !== "tokens.css")
    .map((name) => readFileSync(join(STYLES, name), "utf8")).join("\n");
  const code = readTree(join(TOOL, "templates"), (name) => /\.(ts|tsx|html)$/.test(name)) + readTree(join(TOOL, "core"), (name) => name.endsWith(".ts"));
  const idle = Object.keys(light)
    .filter((token) => !layers.includes(`var(${token})`) && !layers.includes(`var(${token},`)
      && !new RegExp(`${token.replace(/[-]/g, "\\-")}(?![\\w-])`).test(code)
      // A numbered token may be read through a template, as `var(--c${color})` reads the palette.
      && !(/\d$/.test(token) && code.includes(`${token.replace(/\d+$/, "")}\${`)));
  ok("every token is read by a style layer or by the page's code", !idle.length, JSON.stringify(idle));
}

themes();
comments();
faults();
shipped();
report();
