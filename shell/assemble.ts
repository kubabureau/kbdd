/* What the tool produces, as text: its pages and the diagram blocks of its
 * notes. Nothing here writes a file.
 *
 * Shell work: templates, style layers and the page's scripts, read as the
 * package carries them or built from source by shell/bundler.ts. The rules of what goes
 * into a page belong to the core, and the decision of what to do with the text
 * belongs to whoever asked - the build writes it, `kbdd check` compares it, the
 * server answers with it.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Graph } from "../core/graph.ts";
import { renderMermaid } from "../core/mermaid.ts";
import type { AtlasPayload, Payload } from "../core/payload.ts";
import { sayer } from "../core/words/index.ts";
import type { Lang } from "../core/words/index.ts";
import { asksVendor, bundle, joined } from "./bundler.ts";

export const TOOL = dirname(dirname(fileURLToPath(import.meta.url)));
const TEMPLATES = join(TOOL, "templates");

/* Styles stay a declared list: CSS has no imports and the cascade makes order
   part of the meaning, so tokens must come first. Scripts are not a list - each
   page names its entry and the order falls out of the imports. */
const LAYERS = {
  spa: ["tokens", "reset", "frame", "components", "typography", "graph", "surroundings"],
  "connection-screen": ["tokens", "reset", "frame", "components", "typography", "connection-screen"],
};

const template = (name: string) => readFileSync(join(TEMPLATES, name), "utf8");

/* A template's slots, filled in one pass.
 *
 * One pass over the template, not one replacement after another: a value is
 * never read again for slots, so a README heading that says `__PAYLOAD__` is a
 * title and not the place the payload goes. Every occurrence is filled
 * (`__TITLE__` is in both the <title> and the bar), and a slot the template
 * names but the caller does not is the template's fault, said by name.
 *
 * A value is one of two kinds, and the caller says which. `text` is words that
 * may come from a base — its title — and is escaped for the element text and
 * the double-quoted attribute the templates put it in. `markup` is the tool's
 * own styles, scripts and markup, already right for its place, and goes in as
 * it is; the payload is markup only after `embed`. */
type Slots = { text?: Record<string, string>; markup?: Record<string, string> };

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeText = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export function fill(template: string, { text = {}, markup = {} }: Slots): string {
  return template.replace(/__([A-Z]+)__/g, (slot, name: string) => {
    if (Object.hasOwn(text, name)) return escapeText(text[name]);
    if (Object.hasOwn(markup, name)) return markup[name];
    throw new Error(`a template names the slot ${slot}, and nothing fills it`);
  });
}

export const styles = (which: keyof typeof LAYERS) => LAYERS[which]
  .map((name) => `/* ==== styles/${name}.css ==== */\n`
    + readFileSync(join(TEMPLATES, "styles", `${name}.css`), "utf8").trimEnd())
  .join("\n\n") + "\n";

/* The browser tests' view of a page — `window.__kbdd` — is built in only for
   them: a person and a snapshot's recipient get no debugging API to their page.
   `KBDD_TEST_HOOKS=1` turns it on, as the browser suite's script does. Read at
   each build, not at import, so a suite can ask for both kinds in one process. */
const testHooks = () => process.env.KBDD_TEST_HOOKS === "1";

/* The pages' entry points, under templates/js/, and where the package carries
   each one built, and React once for all of them: `npm run dist` builds them
   with the release (ADR-0016). */
export const PAGE_SCRIPTS = ["boot", "connection-screen"] as const;
export type PageScript = (typeof PAGE_SCRIPTS)[number];
export const prebuilt = (tool: string, part: PageScript | "vendor") => join(tool, "bundles", `${part}.js`);

/* A page's script. The installed package carries it built and reads it; a
   working copy carries no build and bundles the sources, so an edit shows up
   on the next page without a step between. The bundle carries no test hooks,
   so a page with hooks is always built: only the browser suite asks for one,
   and it runs in a working copy.

   `from` lets a test bundle a throwaway module graph through the same call the
   pages go through: a bundler swapped for another bundler should have to
   show that it still refuses what this one refuses. */
export async function scripts(entry: string, from: string | null = null): Promise<string> {
  const hooks = testHooks();
  if (!from && !hooks && PAGE_SCRIPTS.includes(entry as PageScript)){
    const carried = prebuilt(TOOL, entry as PageScript);
    if (existsSync(carried)){
      const page = readFileSync(carried, "utf8");
      return joined(page, asksVendor(page) ? readFileSync(prebuilt(TOOL, "vendor"), "utf8") : null);
    }
  }
  return from ? bundle(join(from, `${entry}.ts`), from, hooks)
              : bundle(join(TEMPLATES, "js", `${entry}.ts`), TOOL, hooks);
}

/* Every '<' is written as its JSON escape, which parses back to the same text.
   Escaping '</' alone keeps a note from closing the <script> block, but not
   from opening a comment in it: `<!--<script>` puts the HTML tokenizer in a
   state where the real '</script>' after the payload does not close it, and
   the page's own script is swallowed. */
const embed = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

export async function spaPage(payload: Payload | AtlasPayload){
  /* The declared language, so the file says what it speaks before a script
     runs; the page changes it when the person switches. */
  return fill(template("base.html"), {
    text: { LANG: payload.language, TITLE: payload.title },
    markup: { STYLES: styles("spa"), SCRIPTS: await scripts("boot"), PAYLOAD: embed(payload) },
  });
}

/* The connection screen. Its own page rather than a mode of the map: nothing on it is a
   note, and the map's whole frame — chips, search, the reader — would be chrome
   around an empty canvas (ADR-0006). */
export async function connectionScreenPage(lang: Lang){
  return fill(template("connection-screen.html"), {
    text: { LANG: lang, TITLE: sayer(lang)("connection_screen.bases") },
    markup: { STYLES: styles("connection-screen"), SCRIPTS: await scripts("connection-screen") },
  });
}

export const drawings = (graphs: Graph[]) => graphs.map(renderMermaid);
