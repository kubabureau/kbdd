/* Tests for how a note's text is read into its parts: front matter, prose, sections.
 *
 *     node tests/text.test.ts
 *
 * The links of the map, the demands of `kbdd check` and the reader's code blocks all
 * ask these questions, so a wrong answer here is a wrong answer in three places. */
import "./machine-guard.ts";
import { frontMatter, heading, prose, section, title, uncommented } from "../core/text.ts";
import { ok, report } from "./harness.ts";

const has = (text: string, word: string) => prose(text).includes(word);

function code(){
  ok("a backtick fence is not prose", !has("a\n```\nhidden\n```\nb\n", "hidden"));
  ok("a tilde fence is not prose either", !has("a\n~~~\nhidden\n~~~\nb\n", "hidden"));
  ok("a fence with a language is a fence", !has("```md\nhidden\n```\n", "hidden"));
  ok("a fence of four closes only on four or more: a shorter run inside is its content",
     !has("````\n```\nhidden\n```\nstill\n````\nafter\n", "still"));
  ok("and the text after the long fence is prose again",
     has("````\n```\nhidden\n```\n````\nafter\n", "after"));
  ok("a tilde line does not close a backtick fence", !has("```\n~~~\nhidden\n```\n", "hidden"));
  ok("an unclosed fence runs to the end of the note", !has("a\n```\nhidden\n", "hidden"));
  ok("inline code is not prose", !has("see `hidden` here", "hidden"));
  ok("nor inline code fenced by two backticks around one", !has("see ``a`hidden`` here", "hidden"));
  ok("the words around inline code stay", has("see `x` here", "here"));
  ok("a fence keeps the count of lines, so a line of prose stays where it was",
     prose("a\n```\nx\n```\nb").split("\n")[4] === "b", JSON.stringify(prose("a\n```\nx\n```\nb")));
  ok("a fence closed in a file with CRLF line ends", has("```\r\nx\r\n```\r\nafter\r\n", "after"));
}

function sections(){
  ok("a section is the text under its heading",
     section("# A\n\n## Reason\n\nbody\n", "Reason")?.trim() === "body");
  ok("a heading that only starts with the name is another section",
     section("# A\n\n## Reasoning\n\nbody\n", "Reason") === null,
     JSON.stringify(section("# A\n\n## Reasoning\n\nbody\n", "Reason")));
  ok("a heading inside a fence is not a heading",
     section("# A\n\n```\n## Reason\n```\n", "Reason") === null);
  ok("nor inside a tilde fence", section("# A\n\n~~~\n## Reason\n~~~\n", "Reason") === null);
  ok("a heading on the first line is found",
     section("## Reason\n\nbody\n", "Reason")?.trim() === "body");
  ok("closing hashes and trailing spaces are not part of the name",
     section("## Reason ##  \n\nbody\n", "Reason")?.trim() === "body");
  ok("a section stops at the next heading of its level",
     section("## Reason\n\nbody\n\n## Next\n\nother\n", "Reason")?.trim() === "body");
  ok("and at a heading above it", section("## Reason\n\nbody\n\n# Top\n\nother\n", "Reason")?.trim() === "body");
  ok("a heading below it stays inside",
     section("## Reason\n\nbody\n\n### Detail\n\nmore\n", "Reason")?.includes("more"));
  ok("a heading-like line inside a fence of the section does not end it",
     section("## Reason\n\n```\n## Next\n```\n\nlast\n", "Reason")?.includes("last"));
  ok("a note without the heading has no such section at all", section("# A\n\nnone\n", "Reason") === null);
}

/* One heading rule for the reader, a section and a title: closing hashes
   are not part of the name anywhere. */
function headings(){
  ok("a heading has its level and its name", JSON.stringify(heading("## Name")) === JSON.stringify({ level: 2, name: "Name" }));
  ok("closing hashes are not part of the name", heading("# Name ##")?.name === "Name", JSON.stringify(heading("# Name ##")));
  ok("a hash without a space is no heading", heading("#hash") === null);
  ok("seven hashes are no heading", heading("####### x") === null);
  ok("a title is the first heading of level one", title("intro\n\n## Two\n\n# One\n") === "One");
  ok("a heading inside a fence is not the title",
     title("```sh\n# a comment\n```\n\n# Real\n") === "Real", String(title("```sh\n# a comment\n```\n\n# Real\n")));
  ok("nor one in front matter", title("---\n# keep\n---\n# D\n") === "D");
  ok("nor one in a comment", title("<!--\n# hidden\n-->\n# Seen\n") === "Seen");
  ok("the title keeps inline code the prose blanks", title("# The `kbdd` tool\n") === "The `kbdd` tool", String(title("# The `kbdd` tool\n")));
  ok("the title drops closing hashes", title("# Name #\n") === "Name");
  ok("an empty heading is no title", title("# \n# Named\n") === "Named");
  ok("no heading, no title", title("text\n") === null);
}

/* The keys the tool reads are plain scalars, so the parser is exact about
   scalars and nothing else. */
function front(){
  const read = (text: string, key: string) => frontMatter(text).fields.get(key);
  ok("a plain value", read("---\ntype: decision\n---\n# A\n", "type") === "decision");
  ok("a double-quoted value loses its quotes", read('---\ntype: "decision"\n---\n', "type") === "decision");
  ok("a single-quoted value loses its quotes", read("---\ntype: 'decision'\n---\n", "type") === "decision");
  ok("an escaped quote inside double quotes", read('---\ntitle: "a \\"b\\""\n---\n', "title") === 'a "b"',
     read('---\ntitle: "a \\"b\\""\n---\n', "title"));
  ok("a doubled quote inside single quotes", read("---\ntitle: 'it''s'\n---\n", "title") === "it's");
  ok("a comment after a plain value is not the value",
     read("---\ntype: decision # was a note\n---\n", "type") === "decision");
  ok("nor after a quoted one", read('---\ntype: "decision"  # note\n---\n', "type") === "decision");
  ok("a hash inside a word is part of it", read("---\ntag: c#sharp\n---\n", "tag") === "c#sharp");
  ok("a closing line at the very end of the file still closes",
     read("---\ntype: decision\n---", "type") === "decision");
  ok("an empty front matter is front matter", frontMatter("---\n---\n# A\n").body === "# A\n");
  ok("CRLF line ends", read("---\r\ntype: decision\r\n---\r\nbody\r\n", "type") === "decision");
  ok("a key nested under another is not a top-level key",
     read("---\nmeta:\n  type: inner\n---\n", "type") === undefined);
  ok("a key with no value on its line has an empty one", read("---\ntype:\n---\n", "type") === "");
  ok("the first of two equal keys wins", read("---\ntype: a\ntype: b\n---\n", "type") === "a");
  ok("no front matter: no fields, the whole text is the body",
     frontMatter("# A\n---\nx: y\n---\n").fields.size === 0 && frontMatter("# A\n").body === "# A\n");
  ok("an unclosed front matter is no front matter", frontMatter("---\ntype: a\n# A\n").fields.size === 0);
  ok("the body is the text after the closing line", frontMatter("---\na: b\n---\n# A\n").body === "# A\n");
  ok("front matter is not prose", !prose("---\nsource: [x](x.md)\n---\nbody\n").includes("x.md"));
  ok("and the prose keeps its lines", prose("---\na: b\n---\nbody").split("\n")[3] === "body");
  /* Windows editors and some exporters open a file with a byte-order mark. Left
     in, it hides the whole front matter: a note of `type: adr` reads as the
     default type and escapes every demand made of an ADR. */
  ok("a byte-order mark does not hide the front matter",
     read("\uFEFF---\ntype: adr\n---\n# A\n", "type") === "adr");
  ok("and is not part of the body", frontMatter("\uFEFF---\ntype: adr\n---\n# A\n").body === "# A\n"
     && frontMatter("\uFEFF# A\n").body === "# A\n");
  ok("and its front matter is not prose", !prose("\uFEFF---\nsource: [x](x.md)\n---\nbody\n").includes("x.md"));
}

/* A comment is not shown by the reader, so it is not prose either. */
function comments(){
  ok("a comment on its own line is not prose", !has("a\n<!-- hidden -->\nb\n", "hidden"));
  ok("nor one inside a line", !has("a <!-- hidden --> b\n", "hidden"));
  ok("nor one over several lines", !has("a\n<!--\nhidden\n-->\nb\n", "hidden"));
  ok("the words after a comment stay", has("a <!-- x --> after\n", "after"));
  ok("a comment keeps the count of lines", prose("<!--\nx\n-->\nb").split("\n")[3] === "b");
  ok("a comment shown in code is code, not a comment that hides what follows",
     has("`<!--` shown\n\nafter -->\n", "after"));
  const kept = uncommented("a <!-- x --> b\n```\n<!-- code -->\n```\n");
  ok("without comments: a comment in prose goes, one in code stays",
     !kept.includes("<!-- x -->") && kept.includes("<!-- code -->"), JSON.stringify(kept));
  ok("and the text keeps its length", kept.length === "a <!-- x --> b\n```\n<!-- code -->\n```\n".length);
}

code();
sections();
headings();
front();
comments();
report();
