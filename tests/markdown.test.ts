/* The markdown parser as the reader uses it.
 *
 *     node tests/markdown.test.ts
 *
 * The reader's world knows the base: which notes exist, which blocks have a
 * diagram, where the neighbours answer. */
import "./machine-guard.ts";
import { headingId, md, places, slug } from "../core/markdown.ts";
import { sayer } from "../core/words/index.ts";
import { ok, report } from "./harness.ts";

const NOTE = "Схема — она же интерактивна на карте слева.";
const reader = (over = {}) => ({ hasNote: () => false, hasFile: () => false, fileSrc: (): string | null => null,
                                 graph: () => null, bases: {}, gone: null,
                                 schemes: null, mermaidNote: NOTE, say: sayer("en"),
                                 noteHref: (path: string) => `?note=${encodeURIComponent(path)}`, ...over });

/* A link to a note of this page is a real link: an address the keyboard
   reaches, a middle click opens and a copy keeps, in the page's own form; and
   it names the note for the page's own click. */
function notes(){
  const world = reader({ hasNote: (p: string) => p === "kb/b c.md" || p === "kb/a.md" });
  const html = md("[b](b%20c.md)", "kb/a.md", world);
  ok("a link to a note carries the page's address of that note",
     html.includes('<a class="wl" href="?note=kb%2Fb%20c.md" data-wl="kb/b c.md">b</a>'), html);
  const at = md("[b](b%20c.md#The%20Part)", "kb/a.md", world);
  ok("a link to a section keeps the section in its address and names it",
     at.includes('href="?note=kb%2Fb%20c.md#the-part" data-wl="kb/b c.md" data-at="the-part"'), at);
  const here = md("[up](#Intro)", "kb/a.md", world);
  ok("a link to a section of the same note opens that section",
     here.includes('href="?note=kb%2Fa.md#intro" data-wl="kb/a.md" data-at="intro"'), here);
  ok("a note the page does not have gets no address", !md("[b](b.md)", "kb/a.md", world).includes("href"));
  /* The forms the check reads, the reader shows: one pattern for both sides. */
  for (const written of ["[b](<b c.md>)", '[b](b%20c.md "A title")', "[b](<b c.md> 'A title')"])
    ok(`${written} is a link to the note`,
       md(written, "kb/a.md", world).includes('data-wl="kb/b c.md">b</a>'), md(written, "kb/a.md", world));
}

/* A heading is a place a link can name: it carries an id made from its
   text by the rule a link to it is read by, and two alike are told apart. */
function headings(){
  const html = md("# Intro\n\n## The *Part* `two`!\n\n## Раздел первый\n\n# Intro\n", "", reader());
  ok("a heading carries the id of its text", html.includes('<h1 id="section-intro">Intro</h1>'), html);
  ok("marks and punctuation do not reach it", html.includes('id="section-the-part-two"'), html);
  ok("letters of any script do", html.includes('id="section-раздел-первый"'), html);
  ok("a second heading alike is told apart", html.includes('<h1 id="section-intro-1">Intro</h1>'), html);
  const quoted = md("# A\n\n> # A\n", "", reader());
  ok("one inside a quote is counted with the rest", quoted.includes('id="section-a-1"'), quoted);
  ok("a link's section reads by the same rule", slug("The Part") === "the-part" && slug("the-part") === "the-part");
  ok("the reader finds a section by the id its heading carries", headingId("intro") === "section-intro");
}

/* The places of a note are asked without a page, by `kbdd check`: they are the
   ids the reader gives the headings, found by the one walk, so a section the
   check calls missing is one the reader does not find. */
function placesOfANote(){
  const samples = [
    "# Intro\n\n## The *Part* `two`!\n\n## Раздел первый\n\n# Intro\n",
    "---\ntitle: x\n---\n# A\n\n> # A\n>\n> ## In a quote\n\n```\n# In code\n```\n\n<!--\n# In a comment\n-->\n\n- # In a list\n\n## Closed ##\n",
    "No heading at all.\n",
    "## [A link](b.md) and ~~struck~~\n\n| # not | a heading |\n|---|---|\n\ntext\n# After text\n",
  ];
  for (const [i, text] of samples.entries()){
    const shown = [...md(text, "", reader()).matchAll(/<h[1-6] id="section-([^"]*)">/g)].map((m) => m[1]);
    ok(`the places of sample ${i + 1} are the ids its headings carry in the reader`,
       JSON.stringify([...places(text)]) === JSON.stringify(shown) , `${JSON.stringify([...places(text)])} vs ${JSON.stringify(shown)}`);
  }
  const found = places(samples[1]);
  ok("a heading in a quote is a place, and a second one alike is told apart", found.has("a") && found.has("a-1") && found.has("in-a-quote"));
  ok("a heading in code, in a comment or in a list item is not",
     !found.has("in-code") && !found.has("in-a-comment") && !found.has("in-a-list"), JSON.stringify([...found]));
  ok("a note with no heading has no place", places(samples[2]).size === 0);
}

/* An image a note shows: `![alt](src)`. It loads from the web, from the note
   itself (`data:image/`), or from a file of the project the page has a way
   to; anything else is the alt text, said as text. An `<img>` runs nothing,
   so the rule is about where a page may load from, and about never letting
   the note's text out of an attribute. */
function images(){
  const world = reader({ hasNote: (p: string) => p === "kb/b.md",
                         fileSrc: (p: string) => `/files/${p.split("/").map(encodeURIComponent).join("/")}` });
  const shown = (src: string, base = "kb/a.md") => md(src, base, world);
  ok("an image from the web is an image, with its alt",
     shown("![The map](https://example.com/a.png)") === '<p><img src="https://example.com/a.png" alt="The map"></p>',
     shown("![The map](https://example.com/a.png)"));
  ok("no mark of the syntax is left beside it", !shown("see ![m](http://example.com/a.png) here").includes("!"),
     shown("see ![m](http://example.com/a.png) here"));
  ok("a host with no scheme is the web", shown("![m](//example.com/a.png)").includes('<img src="https://example.com/a.png" alt="m">'));
  ok("an image may have no alt", shown("![](https://example.com/a.png)").includes('<img src="https://example.com/a.png" alt="">'),
     shown("![](https://example.com/a.png)"));
  ok("the forms of a link's destination are an image's too",
     shown('![m](<https://example.com/a b.png> "A title")').includes('<img src="https://example.com/a b.png" alt="m">'),
     shown('![m](<https://example.com/a b.png> "A title")'));
  ok("an image held in the note itself is shown",
     shown("![dot](data:image/png;base64,iVBORw0KGgo=)").includes('<img src="data:image/png;base64,iVBORw0KGgo=" alt="dot">'),
     shown("![dot](data:image/png;base64,iVBORw0KGgo=)"));
  /* Not a list of what is dangerous: a list of where an image loads from, and
     nothing else is one. */
  for (const src of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,<script>alert(1)</script>",
                     "data:text/html;base64,PHNjcmlwdD4=", "file:///etc/passwd", "obsidian://open?vault=x",
                     "other:img/a.png", "\u0001javascript:alert(1)", "/\\evil.example/a.png", "\\\\evil.example\\a.png"]){
    const html = shown(`![the alt](${src})`);
    ok(`${JSON.stringify(src)} is no image, and its alt is said as text`,
       !html.includes("<img") && html.includes('<span class="img gone">the alt</span>'), html);
  }

  /* A source with no scheme is a file of the project, found from the note as a
     link is, and loaded from wherever the page says its files are. */
  ok("a relative source is a file of the project, found from the note",
     shown("![m](img/map.png)").includes('<img src="/files/kb/img/map.png" alt="m">'), shown("![m](img/map.png)"));
  ok("and from the folder above it", shown("![m](../docs/map.png)").includes('<img src="/files/docs/map.png" alt="m">'));
  ok("an encoded name is the file's name, encoded once by the page",
     shown("![m](my%20map.png)").includes('<img src="/files/kb/my%20map.png" alt="m">'), shown("![m](my%20map.png)"));
  ok("a source that climbs out of the base is no image",
     !shown("![m](../../map.png)").includes("<img") && !shown("![m](%2E%2E/%2E%2E/map.png)").includes("<img"));
  ok("nor one from the root of the server", !shown("![m](/atlas.png)").includes("<img"), shown("![m](/atlas.png)"));
  ok("a page with no way to the files says the alt",
     md("![the map](img/map.png)", "kb/a.md", reader()) === '<p><span class="img gone">the map</span></p>',
     md("![the map](img/map.png)", "kb/a.md", reader()));

  /* The alt is the note's text in an attribute: escaped, and nothing the
     parser sets aside is put back inside it. */
  ok("the alt is escaped", shown('![a "q" <b> & c](https://example.com/a.png)')
       .includes('alt="a &quot;q&quot; &lt;b&gt; &amp; c"'), shown('![a "q" <b> & c](https://example.com/a.png)'));
  ok("code in the alt is its text", shown("![the `kbdd` map](https://example.com/a.png)").includes('alt="the kbdd map"'),
     shown("![the `kbdd` map](https://example.com/a.png)"));
  ok("emphasis does not reach into the address",
     shown("*a* ![m](https://example.com/a_b_c*d*~~e~~.png) *b*").includes('src="https://example.com/a_b_c*d*~~e~~.png"'),
     shown("*a* ![m](https://example.com/a_b_c*d*~~e~~.png) *b*"));
  for (const written of ["![a [b](onerror=alert(1)//.html) d](x.png)", "![\u00010\u0001](x.png) [l](https://example.com/\"onerror=alert(1))",
                         "![\u00020\u0002 \u00000\u0000](x.png) `c` ![x](y.png)", "![a](x.png\"onerror=alert(1))",
                         "![a](https://example.com/x.png\"onerror=alert(1))",
                         /* A marker of the parser's own, typed by hand so that taking one out leaves another. */
                         "![\u0000\u00005\u00000\u0000](x.png) `<c>`"]){
    const html = shown(written);
    ok(`${JSON.stringify(written)} puts no attribute of its own on an image`,
       [...html.matchAll(/<img[^>]*>/g)].every((m) => /^<img src="[^"]*" alt="[^"]*">$/.test(m[0])) && !/alt="[^"]*</.test(html), html);
  }
  ok("an image shown as code is code", shown("`![m](a.png)`") === "<p><code>![m](a.png)</code></p>", shown("`![m](a.png)`"));

  /* A badge: an image as the text of a link. */
  ok("an image inside a link is an image in a link",
     shown("[![CI](https://example.com/badge.svg)](https://example.com/ci)")
       === '<p><a href="https://example.com/ci" target="_blank" rel="noopener"><img src="https://example.com/badge.svg" alt="CI"></a></p>',
     shown("[![CI](https://example.com/badge.svg)](https://example.com/ci)"));
  ok("and the link may lead to a note",
     shown("[![m](m.png)](b.md)").includes('data-wl="kb/b.md"><img src="/files/kb/m.png" alt="m"></a>'), shown("[![m](m.png)](b.md)"));
  ok("an image that cannot be shown keeps its link",
     shown("[![CI](javascript:alert(1))](https://example.com/ci)")
       .includes('rel="noopener"><span class="img gone">CI</span></a>'), shown("[![CI](javascript:alert(1))](https://example.com/ci)"));
  ok("images in a table cell and in a heading are images",
     shown("| a |\n|---|\n| ![m](m.png) |").includes('<td><img src="/files/kb/m.png" alt="m"></td>')
     && shown("# T ![m](m.png)").includes('<img src="/files/kb/m.png" alt="m"></h1>'), shown("# T ![m](m.png)"));
}

function links(){
  /* A browser strips a leading control character from an address, so
     `\u0001javascript:` would run as a script; and it reads `/\\host` as
     `//host`, off the site in the same tab. Neither is an address a note
     means. */
  for (const written of ["[a](\u0001javascript:alert%28document.domain%29//x.html)", "[a](/\\evil.example)",
                         "[a](\\\\evil.example)"])
    ok(`${JSON.stringify(written)} goes nowhere`, md(written, "", reader()).includes('<a class="wl dead">a</a>'),
       md(written, "", reader()));
  const html = md("[app](obsidian://open?vault=x) [site](https://example.com)", "", reader());
  ok("the reader opens an application's scheme",
     html.includes('<a href="obsidian://open?vault=x" target="_blank" rel="noopener">app</a>'));
  ok("and the web", html.includes('<a href="https://example.com" target="_blank" rel="noopener">site</a>'));
  /* The reader refuses the schemes that run code or carry a page of their own,
     and keeps opening the rest. */
  ok("a script in a link goes nowhere, here too",
     md("[hack](javascript:void0)", "", reader()).includes('<a class="wl dead">hack</a>'));
  for (const url of ["data:text/html,<b>x</b>", "vbscript:x", "blob:https://example.com/1", "filesystem:https://example.com/x",
                     "DATA:text/html,x"])
    ok(`a link that carries its own page or script never opens: ${url}`,
       md(`[hack](${url})`, "", reader()).includes('<a class="wl dead">hack</a>'));
  /* The judge is the browser's own reading of an address, not our pattern: whatever
     stands before or inside it, no link the reader writes may read as one of these. */
  const FRONTS = ["", " ", "  ", "\u0001", "\t", "\n", "\u00a0", "\ufeff", "./", "/", "//", "#", "?", "x:"];
  const BACKS = ["", " ", ".html", "//.html", "//x.md", "#x.md", "//x.md#y", "?x.html", "\t"];
  const opened: string[] = [];
  for (const front of FRONTS) for (const scheme of ["javascript", "JaVaScRiPt", "java\tscript", "data", "vbscript", "blob", "filesystem"])
    for (const back of BACKS) for (const form of ["[a](X)", "[a](<X>)", '[a](X "t")', "[![b](c.png)](<X>)"]){
      const written = form.replace("X", () => `${front}${scheme}:text/html,1${back}`);
      for (const [, href] of md(written, "", reader()).matchAll(/href="([^"]*)"/g)){
        /* An address the browser cannot read opens nothing. */
        const read = URL.parse(href.replaceAll("&amp;", "&"), "http://base.example/");
        if (read && /^(javascript|data|vbscript|blob|filesystem):$/.test(read.protocol)) opened.push(JSON.stringify(written));
      }
    }
  ok("no address opens as a page or a script of its own, however it is written", opened.length === 0,
     `${opened.length}, such as ${opened.slice(0, 4).join(" ")}`);
  ok("however it is spelt", md("[hack](JavaScript:void0)", "", reader()).includes('<a class="wl dead">hack</a>'));
  /* `//host/x` names a host, not a place in this application: it is the web,
     and it meets the same scheme rule as any other address. */
  ok("a link that names a host without a scheme opens as the web",
     md("[far](//example.com/x)", "", reader())
       .includes('<a href="https://example.com/x" target="_blank" rel="noopener">far</a>'),
     md("[far](//example.com/x)", "", reader()));
  ok("and goes nowhere where the web does not open",
     md("[far](//example.com/x.md)", "", reader({ schemes: new Set(["mailto"]) }))
       .includes('<a class="wl dead">far</a>'),
     md("[far](//example.com/x.md)", "", reader({ schemes: new Set(["mailto"]) })));
}

/* A file of the project outside the declared knowledge: neither a
   note to open nor a broken link, and the reader says which. */
function files(){
  const world = reader({ hasFile: (p: string) => p === "CHANGELOG.md" });
  const html = md("[log](../CHANGELOG.md) [gone](../gone.md)", "kb/a.md", world);
  ok("a file outside the knowledge is drawn as a file of the project",
     html.includes('<a class="wl file" title="A file of the project, not a note of the base">log</a>'), html);
  ok("and a link to nothing stays dead", html.includes('<a class="wl dead">gone</a>'), html);
}

/* The reader shows as code what the link layer reads as code, so the map
   draws no edge out of a block the reader shows as an example. */
function fences(){
  const tilde = md("~~~\n[x](x.md)\n~~~\n", "", reader());
  ok("a tilde fence is code", tilde.includes("<pre><code>[x](x.md)</code></pre>"), tilde);
  const long = md("````md\n```\ninner\n```\n````\nafter\n", "", reader());
  ok("a fence of four holds a fence of three as its content",
     long.includes("<pre><code>```\ninner\n```</code></pre>") && long.includes("<p>after</p>"), long);
  const spans = md("see ``a`b`` here", "", reader());
  ok("inline code fenced by two backticks holds one", spans.includes("<code>a`b</code>"), spans);
}

/* Front matter is read by the one parser the build reads it by. */
function frontMatter(){
  ok("front matter closed at the end of the file is not shown", md("---\ntype: a\n---", "", reader()) === "",
     md("---\ntype: a\n---", "", reader()));
  const quote = md("> ---\n> inside\n> ---\n", "", reader());
  ok("a quote that opens with a rule is not front matter", quote.includes("inside"), quote);
}

/* What the link layer does not count, the reader does not show. */
function comments(){
  const html = md("a <!-- [x](x.md) --> b\n\n<!--\n[y](y.md)\n-->\n\nc\n", "", reader());
  ok("a comment inside a line is not shown", !html.includes(">x<") && !html.includes("&lt;!--") && html.includes("<p>a"), html);
  ok("nor one over several lines", !html.includes(">y<") && html.includes("<p>c</p>"), html);
  const code = md("```\n<!-- shown -->\n```\n", "", reader());
  ok("a comment in a code block is code", code.includes("&lt;!-- shown --&gt;"), code);
}

/* Emphasis is read in the text, not in the HTML a link became. */
function emphasis(){
  const href = md("[x](https://e.com/a*b*c) and [y](https://e.com/p~~q~~r)", "", reader());
  ok("a star in an address stays a star", href.includes('href="https://e.com/a*b*c"'), href);
  ok("and a tilde pair stays a tilde pair", href.includes('href="https://e.com/p~~q~~r"'), href);
  const around = md("**see [x](https://e.com)** and [*y*](https://e.com)", "", reader());
  ok("emphasis around a link still holds it",
     around.includes('<strong>see <a href="https://e.com"'), around);
  ok("and emphasis inside a link's text still shows", around.includes("><em>y</em></a>"), around);
  ok("an underscore pair is italic", md("an _idea_ here", "", reader()) === "<p>an <em>idea</em> here</p>");
  ok("a snake_case_word is not", md("a snake_case_word here", "", reader()) === "<p>a snake_case_word here</p>");
  ok("nor __init__", !md("call __init__ now", "", reader()).includes("<em>"));
}

/* The heading rule of text.ts, which a section and a title use. */
/* A label with a bracket in a diagram's legend is written escaped. */
function brackets(){
  const html = md("[a \\] b](x.md)", "", reader({ hasNote: () => true }));
  ok("an escaped bracket in a link's text is a link, shown without its backslash",
     html.includes('data-wl="x.md">a ] b</a>'), html);
}

/* The heading rule of text.ts, which a section and a title use; the id
   is made from the same name, without the closing hashes. */
function headingRule(){
  ok("closing hashes are not shown, nor in the id", md("## Name ##", "", reader()) === '<h2 id="section-name">Name</h2>', md("## Name ##", "", reader()));
  ok("a hash inside the name stays", md("# C# notes", "", reader()).includes(">C# notes</h1>"), md("# C# notes", "", reader()));
  ok("a hash with no space is a paragraph", md("#tag", "", reader()) === "<p>#tag</p>");
  /* A heading that writes its own id is the place of that id, not of its
     text, and the id is not shown. Read by the rule a link's section is read
     by, so a link written as the id finds it in any case. */
  const own = md("### AD-1: Two phases {#AD.1}\n\n### Other {#AD.1}\n\n## {#bare}\n", "", reader());
  ok("a heading's own id is its place, and is not shown", own.includes('<h3 id="section-ad1">AD-1: Two phases</h3>'), own);
  ok("a second one alike is told apart", own.includes('<h3 id="section-ad1-1">Other</h3>'), own);
  ok("a heading that is an id alone is a place with no text", own.includes('<h2 id="section-bare"></h2>'), own);
  ok("the places asked without a page are the same",
     JSON.stringify([...places("### AD-1: Two phases {#AD.1}\n\n### Other {#AD.1}\n")]) === '["ad1","ad1-1"]');
  ok("an id of marks alone names nothing, so the text is the place",
     md("## Name {#!!}", "", reader()) === '<h2 id="section-name">Name</h2>', md("## Name {#!!}", "", reader()));
}

function diagrams(){
  const fence = "```mermaid\ngraph LR\n```";
  ok("a diagram with nothing drawn for it says where it is",
     md(fence, "", reader()).includes(`<p class="mermaid-note">${NOTE}</p>`));
  ok("and one the reader has is drawn there",
     md(`<!-- kbdd:begin id=g -->\n${fence}\n<!-- kbdd:end id=g -->`, "", reader({ graph: () => ({}) }))
       .includes('<div class="diagram" data-graph="g"></div>'));
  /* A view's id may be any letters (entities.ts), and the block written for it
     carries that id: the reader finds it by the same rule the build writes it by. */
  ok("a block whose id is not ASCII is drawn as its diagram",
     md(`<!-- kbdd:begin id=вид-1 -->\n${fence}\n<!-- kbdd:end id=вид-1 -->`, "", reader({ graph: () => ({}) }))
       .includes('<div class="diagram" data-graph="вид-1"></div>'));
}

function gone(){
  const html = md("[a](notes/a.md)", "", reader({ gone: 'not "exported"' }));
  ok("what a snapshot says of a missing note is text in its attribute",
     html.includes('title="not &quot;exported&quot;"'), html);
  const other = md("[a](neighbour:notes/a.md)", "", reader({ bases: { neighbour: null }, gone: 'not "exported"' }));
  ok("and of a neighbour", other.includes('title="not &quot;exported&quot;"'), other);
}

/* A link into another base says where it leads in its title, in the words its
   caller gives: the page's, which follow the switch. */
function across(){
  const src = "[a](open:x.md) [b](shut:x.md) [c](gone:x.md)";
  const bases = { open: "/open", shut: null, gone: false };
  for (const lang of ["en", "ru"] as const){
    const say = sayer(lang);
    const html = md(src, "", reader({ bases, say }));
    ok(`${lang}: a link into an open base says it opens there`,
       html.includes(`title="${say("markdown.open_in_base", { base: "open" })}"`), html);
    ok(`${lang}: one into a closed base says where the note lives`,
       html.includes(`title="${say("markdown.in_base", { base: "shut" })}"`), html);
    ok(`${lang}: one into a base this machine has not says so`,
       html.includes(`title="${say("markdown.in_base_absent", { base: "gone" })}"`), html);
  }
  ok("the two languages say it differently",
     md(src, "", reader({ bases, say: sayer("en") })) !== md(src, "", reader({ bases, say: sayer("ru") })));
  /* A base's name is the base's, and goes into an attribute. */
  ok("a name is escaped inside the title",
     md('[a](x:y.md)', "", reader({ bases: { x: null }, say: () => 'a "q"' })).includes('title="a &quot;q&quot;"'));
}

/* The world above is written out by hand; this is the one the page really
   gives the parser, before boot tells it the base and after. */
async function page(){
  const { configureMarkdown, md: render, sectionAsked } = await import("../templates/js/markdown.ts");
  const check = (when: string) => {
    const html = render("[app](obsidian://open) [hack](javascript:void0)\n\n```mermaid\ngraph LR\n```", "", sayer("en"));
    ok(`${when}: the reader opens an application's scheme`, html.includes('href="obsidian://open"'));
    ok(`${when}: and not a script`, html.includes('<a class="wl dead">hack</a>'));
    ok(`${when}: a diagram with nothing drawn says where it is`, html.includes(`<p class="mermaid-note">${sayer("en")("markdown.mermaid_note")}</p>`));
  };
  check("before boot");
  configureMarkdown({ hasNote: () => false, hasFile: () => false, graph: () => null });
  check("after boot");
  /* The page names a note in its address the way the reader writes it there
     (address.ts): a space is `%20`, and no plane rides along. */
  configureMarkdown({ hasNote: (p: string) => p === "kb/a b.md", hasFile: () => false, graph: () => null });
  const linked = render("[a](kb/a%20b.md#Part)", "", sayer("en"));
  ok("a note's link carries the page's own address of it",
     linked.includes('href="?note=kb%2Fa%20b.md#part" data-wl="kb/a b.md" data-at="part"'), linked);
  /* An image of the project loads from where the page was told its files
     answer: each name of the path encoded once, the slashes kept. A page told
     nothing has no way to the files and says the alt. */
  const drawn = () => render("![m](../docs/my%20map%231.png)", "kb/a.md", sayer("en"));
  ok("a page told nothing about the files shows an image's alt", drawn() === '<p><span class="img gone">m</span></p>', drawn());
  configureMarkdown({ hasNote: () => false, hasFile: () => false, graph: () => null, filesAt: "/base/file/" });
  ok("a served page loads an image of the project from the server's route",
     drawn() === '<p><img src="/base/file/docs/my%20map%231.png" alt="m"></p>', drawn());
  configureMarkdown({ hasNote: () => false, hasFile: () => false, graph: () => null, filesAt: "../" });
  ok("and a page opened from a file, from the folder above it",
     drawn() === '<p><img src="../docs/my%20map%231.png" alt="m"></p>', drawn());
  configureMarkdown({ hasNote: () => false, hasFile: () => false, graph: () => null });
  ok("and a page told again, without them, has none", drawn().includes("img gone"), drawn());
  ok("the place an address names is read by the same rule", sectionAsked("#The%20Part") === "the-part");
  ok("and an address that names none names none", sectionAsked("") === undefined && sectionAsked("#") === undefined);
}

links();
notes();
headings();
placesOfANote();
images();
files();
fences();
emphasis();
comments();
frontMatter();
brackets();
headingRule();
diagrams();
gone();
across();
await page();
report();
