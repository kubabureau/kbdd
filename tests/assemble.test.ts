/* Tests for how values go into a page's template.
 *
 *     node tests/assemble.test.ts
 *
 * A base's title is whatever its README's first heading says, so it is text
 * from outside the tool: it must reach the page as text, never as markup, and
 * never as the name of another slot.
 */
import "./machine-guard.ts";
import { buildPayload, readNotes } from "../core/spa.ts";
import { noteLinks } from "../core/links.ts";
import { fill, spaPage } from "../shell/assemble.ts";
import { ok, rejects, report } from "./harness.ts";

const HOSTILE = [
  "<img src=x onerror=alert(1)>",
  "Notes __PAYLOAD__ and __TITLE__ & __STYLES__ __CONTENT__",
  `A "quoted" 'title' & more`,
  /* In a script element of any type, `<!--<script>` puts the tokenizer in its
     double-escaped state, and the real `</script>` after the payload does not
     close it: the page's own script is swallowed and the page opens blank. */
  "<!--<script>",
];

const UNESCAPES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => UNESCAPES[m]);

const between = (text: string, open: string, close: string) => {
  const from = text.indexOf(open);
  if (from < 0) return null;
  const to = text.indexOf(close, from + open.length);
  return to < 0 ? null : text.slice(from + open.length, to);
};

const payloadOf = (title: string) => buildPayload({
  id: "hostile", notes: readNotes([{ path: "README.md", text: `# ${title}\n` }],
    { known: ["note"], default: "note" }, noteLinks),
  graphs: [],
  base: { types: [{ id: "note", label: "Notes", color: null }], default: "note", strict: true, knowledge: [], bases: {}, language: "en" },
  layout: { path: "data/map/layout.json", text: null },
});

/* The filling itself, apart from any template: a value is never read for slots
   again, and a slot nobody fills is refused rather than written as "undefined". */
function slots(){
  ok("a value that names a slot is taken as it is",
     fill("__A__ __B__", { text: { A: "__B__" }, markup: { B: "<b>" } }) === "__B__ <b>");
  ok("text is escaped and markup is not",
     fill("__A__|__B__", { text: { A: "<i>" }, markup: { B: "<i>" } }) === "&lt;i&gt;|<i>");
  rejects("a slot the template names and nobody fills is refused by name",
          () => fill("<p>__GONE__</p>", { text: { A: "a" } }), "__GONE__");
}

async function titles(){
  for (const title of HOSTILE){
    const payload = payloadOf(title);
    const page = await spaPage(payload);
    const named = between(page, "<title>", "</title>");
    ok(`the page's <title> is the title as text: ${title}`,
       named !== null && !named.includes("<") && unescape(named) === title, named);
    const brand = between(page, '<div id="brand">', "<small");
    ok(`and so is the heading on the bar: ${title}`,
       brand !== null && !brand.includes("<") && unescape(brand) === title, brand);
    const data = between(page, '<script id="payload" type="application/json">', "</script>");
    let parsed: { title?: string } | null = null;
    try { parsed = data === null ? null : JSON.parse(data) as { title?: string }; } catch { parsed = null; }
    ok(`and the payload still parses, with the same title: ${title}`, parsed?.title === title,
       data?.slice(0, 80));
    ok(`and holds no '<' the HTML tokenizer could read: ${title}`, data !== null && !data.includes("<"),
       data?.slice(0, 80));
  }
}

slots();
await titles();
report();
