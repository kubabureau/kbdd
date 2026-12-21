/* Tests for the model layer: validation must fail loudly, projection must be exact.
 *
 *     node tests/entities.test.ts
 *
 * Validation is the only thing keeping this layer from becoming a pile of ad-hoc
 * YAML, so most of these tests assert that bad input is *rejected* rather than
 * quietly accepted.
 *
 * The hand-written graph has such rules too, and the one real graph file
 * exercises none of them, because it happens to be valid.
 */
import "./machine-guard.ts";
import { parseDomain, project } from "../core/entities.ts";
import { parseGraph } from "../core/graph.ts";
import { isId, opensBlock } from "../core/block.ts";
import { noteLinks } from "../core/links.ts";
import { renderMermaid } from "../core/mermaid.ts";
import { ok, rejects, report } from "./harness.ts";

const SCHEMA = `
id: t
title: Test
entities:
  person:
    label: Люди
    color: "5"
    attributes:
      standing: {type: enum, values: [я, подрядчик], required: true}
      joined: {type: date}
  role:
    label: Роли
    color: "4"
    attributes:
      load: {type: enum, values: [высокая, низкая]}
      rate: {type: money}
      hours: {type: number}
relations:
  fills: {label: закрывает, from: person, to: role}
`;

const GOOD = `
schema: t
entities:
  - {id: p1, type: person, label: Я, standing: я, joined: "2026-01-15"}
  - {id: r1, type: role, label: Продажи, load: высокая, rate: "1000 USD / месяц", hours: 20}
  - {id: r2, type: role, label: Учёт, load: низкая}
  - {id: r3, type: role, label: Без нагрузки}
relations:
  - {type: fills, from: p1, to: r1}
  - {type: fills, from: p1, to: r2}
views:
  - id: v-all
    title: Всё
    group_by: type
    summary_from: load
  - id: v-load
    title: По нагрузке
    entity_types: [role]
    relation_types: []
    group_by: load
    legend: false
`;

/* The notes of the base the domain sits in: a `note` names one of them. */
const NOTES = new Set(["01-people/me.md", "02-roles/sales.md"]);

const build = (data = GOOD, schema = SCHEMA) =>
  parseDomain({ text: data, where: "t.yaml" }, { t: { text: schema, where: "t.yaml" } }, NOTES);

const refuses = (name: string, expect: string, { data = GOOD, schema = SCHEMA } = {}) =>
  rejects(`rejects: ${name}`, () => build(data, schema), expect);

const by = <T extends { id: string }>(items: T[]) => Object.fromEntries(items.map((x) => [x.id, x]));

const GRAPH = `
id: demo
title: Демо
layers:
  - id: top
    label: Верх
    color: "4"
nodes:
  - id: a
    label: Первая
    layer: top
  - id: b
    label: Вторая
edges:
  - from: a
    to: b
    label: ведёт
`;

function graphs(){
  /* A hand-written graph, and every way of writing one wrong. */
  const graph = parseGraph(GRAPH, "demo.yaml");
  ok("a graph carries its id and title", graph.id === "demo" && graph.title === "Демо");
  ok("a node keeps its layer",
     JSON.stringify(graph.nodes.map((n) => n.layer)) === JSON.stringify(["top", null]));
  ok("an edge names its ends",
     graph.edges[0].source === "a" && graph.edges[0].target === "b");
  ok("direction defaults to top-down", graph.direction === "TD");
  ok("a hand-written graph always draws its legend", graph.legend === true);

  const bad = (name: string, text: string, expect: string) => rejects(name, () => parseGraph(text, "demo.yaml"), expect);
  bad("rejects: a top level that is not a mapping", "- a\n- b\n", "must be a mapping");
  bad("rejects: no id", GRAPH.replace("id: demo\n", ""), "missing required field 'id'");
  bad("rejects: no title", GRAPH.replace("title: Демо\n", ""), "missing required field 'title'");
  bad("rejects: a node without a label", GRAPH.replace("    label: Вторая\n", ""),
      "missing required field 'label'");
  /* A graph's id is written into the markers of its block, so it is held
     to the id rule the markers are found by. */
  bad("rejects: a graph id with a space", GRAPH.replace("id: demo\n", "id: my demo\n"), "not a valid id");
  ok("a graph id may be in any script", parseGraph(GRAPH.replace("id: demo\n", "id: схема\n"), "demo.yaml").id === "схема");
  bad("rejects: the same node id twice", GRAPH.replace("  - id: b\n", "  - id: a\n"),
      "duplicate node id 'a'");
  bad("rejects: a node in a layer nobody declared", GRAPH.replace("    layer: top", "    layer: nowhere"),
      "undeclared layer");
  bad("rejects: an edge to a node that is not there", GRAPH.replace("    to: b", "    to: ghost"),
      "unknown node 'ghost'");
  bad("rejects: a colour outside the palette", GRAPH.replace('color: "4"', 'color: "9"'),
      "color must be a preset");
  bad("rejects: a hex colour of the wrong length", GRAPH.replace('color: "4"', 'color: "#12345"'),
      "color must be a preset");
  /* Four or seven characters after a hash is the shape of a hex, not a hex:
     '#zzz' would reach the page and paint nothing. */
  bad("rejects: a hex of the right length with letters outside hex", GRAPH.replace('color: "4"', 'color: "#zzz"'),
      "color must be a preset");
  bad("rejects: a long hex with one letter outside hex", GRAPH.replace('color: "4"', 'color: "#12345g"'),
      "color must be a preset");
  /* A field a person writes as text is text. A scalar YAML read as a
     number is the text it prints; a mapping or a list is refused, not drawn as
     `[object Object]` or carried to the page as a structure. */
  const scalars = parseGraph(GRAPH.replace("    label: Вторая", "    label: 2024\n    summary: 7\n    note: 12")
                                  .replace("    label: ведёт", "    label: 3"), "demo.yaml");
  ok("a number written as a label is text",
     scalars.nodes[1].label === "2024" && scalars.nodes[1].summary === "7" && scalars.nodes[1].note === "12"
     && scalars.edges[0].label === "3", JSON.stringify(scalars));
  bad("rejects: a note that is a mapping", GRAPH.replace("    label: Вторая", "    label: Вторая\n    note: {a: 1}"),
      "node b: 'note' is text, not a mapping");
  bad("rejects: a summary that is a list", GRAPH.replace("    label: Вторая", "    label: Вторая\n    summary: [a, b]"),
      "node b: 'summary' is text, not a list");
  bad("rejects: an edge label that is a mapping", GRAPH.replace("    label: ведёт", "    label: {x: 1}"),
      "'label' is text, not a mapping");
  bad("rejects: a node label that is a list", GRAPH.replace("    label: Вторая", "    label: [a]"),
      "'label' is text, not a list");
  bad("rejects: a layer label that is a mapping", GRAPH.replace("    label: Верх", "    label: {a: 1}"),
      "'label' is text, not a mapping");
  bad("rejects: a target note that is a list", GRAPH.replace("title: Демо", "title: Демо\ntarget_note: [a.md]"),
      "'target_note' is text, not a list");
  for (const hex of ["#abc", "#A1b2C3"])
    ok(`a hex colour is accepted: ${hex}`, parseGraph(GRAPH.replace('color: "4"', `color: "${hex}"`), "demo.yaml").layers[0].color === hex);
}

/* A newline in a label, a summary, a layer's or an edge's label would break out
   of the Mermaid statement into raw lines of the note: a line that closes the
   fence, a block marker, or any text the data chooses. Each stays in its
   statement, and the legend's line stays one line. */
function controlCharacters(){
  const block = renderMermaid(parseGraph(`
id: raw
title: Raw
target_note: kb/note.md
layers:
  - {id: one, label: "layer\\n\`\`\`"}
nodes:
  - {id: a, label: "x\\nssh-ed25519 AAAA", layer: one, note: kb/a.md, summary: "s\\n<!-- kbdd:end id=raw -->"}
  - {id: b, label: "b\\u0007"}
edges:
  - {from: a, to: b, label: "e\\n\`\`\`"}
`, "raw.yaml"));
  const lines = block.split("\n");
  ok("no line of the block starts with text a label carried",
     !lines.some((l) => /^(ssh-ed25519|<!-- kbdd:end|\`\`\`\S|s$)/.test(l.trim()) && !/^\`\`\`mermaid$/.test(l.trim())),
     block);
  ok("the fence opens and closes once", lines.filter((l) => l.startsWith("\`\`\`")).length === 2, block);
  ok("no control character reaches it", !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(block), JSON.stringify(block));
}

function drawing(){
  /* The mermaid block, on the two things the base never happens to contain. */
  const block = renderMermaid(parseGraph(`
id: tricky
title: Кавычки и решётки
target_note: 01-foundations/deep/note.md
layers:
  - id: one
    label: 'Слой "первый"'
nodes:
  - id: a
    label: 'Ветка #1'
    layer: one
    note: 00-meta/other.md
    summary: 'сноска "в кавычках"'
  - id: b
    label: Вторая
    layer: one
  - id: loose
    label: Сама по себе
  - id: bracket
    label: 'Массив [0]'
    note: 00-meta/arrays.md
edges:
  - {from: a, to: b, label: 'ведёт #куда-то'}
`, "tricky.yaml"));

  ok("a hash in a label is escaped", block.includes("Ветка #35;1"), block);
  ok("a quote in a label is escaped", block.includes("Слой #quot;первый#quot;"), block);
  // The order is the whole point of the comment in core/mermaid.ts: escape the
  // quote first and the '#' it introduces gets escaped again into '#35;quot;'.
  ok("escaping a quote does not escape itself", !block.includes("#35;quot;"), block);
  ok("a summary is escaped too", block.includes("сноска #quot;в кавычках#quot;"), block);
  ok("an edge label is escaped", block.includes("ведёт #35;куда-то"), block);

  // The legend is written from where the note that holds the block sits.
  ok("the legend points at the note relative to its home",
     block.includes("](../../00-meta/other.md)"), block);
  /* A `]` in a label would end the legend's link text early, and the link
     would be lost to the reader and to `kbdd check`. */
  ok("a bracket in a legend label is escaped", block.includes("- [Массив \\[0\\]](../../00-meta/arrays.md)"), block);
  ok("and the legend's link is still a link",
     noteLinks("01-foundations/deep/note.md", block).includes("00-meta/arrays.md"), block);
  ok("a subgraph keeps its direction", block.includes("direction LR"), block);
  ok("a dash in an id cannot break the flowchart",
     block.includes("-->") && block.includes("a --"), block);
  /* Mermaid ids allow letters, digits and underscores, so a dash and a dot are
     drawn as an underscore. Two ids that differ only there would be one node in
     the diagram, merged without a word; the render names them instead. */
  const close = (b: string) => () => renderMermaid(parseGraph(`
id: close
title: Close ids
layers:
  - {id: grp, label: Group}
nodes:
  - {id: a-b, label: dash, layer: grp}
  - {id: ${b}, label: other}
`, "close.yaml"));
  rejects("ids that differ only in a dash and an underscore are refused by name", close("a_b"), "node 'a-b' and node 'a_b'");
  rejects("and a dot too", close("a.b"), "node 'a-b' and node 'a.b'");
  rejects("a node cannot take the id of a layer either", close("grp"), "layer 'grp' and node 'grp'");
  ok("ids that stay apart draw", close("c")().includes("a_b[\"dash\"]"));
  /* Mermaid reads some words as its own grammar, and a node or a
     subgraph by such a name breaks the whole diagram: `end` closes a subgraph
     that never opened. Such an id is drawn under another name. */
  const keywords = renderMermaid(parseGraph(`
id: words
title: Words
layers:
  - {id: class, label: Group}
nodes:
  - {id: end, label: Last, layer: class}
  - {id: start, label: First}
edges:
  - {from: start, to: end}
`, "words.yaml"));
  ok("a node called end is drawn under another id", keywords.includes('_end["Last"]') && !/\bend\[/.test(keywords), keywords);
  ok("and its edges use that id", keywords.includes("start --> _end"), keywords);
  ok("a subgraph called class is drawn under another id", keywords.includes('subgraph _class["Group"]'), keywords);
  /* Mermaid's lexer takes the first rule that matches: an id that starts with
     `class` or `graph` is lexed as the keyword. `end` is bounded, and
     `default` may stand in an id. */
  const drawn = (id: string) => renderMermaid(parseGraph(`id: w\ntitle: W\nnodes:\n  - {id: ${id}, label: L}\n`, "w.yaml"));
  ok("an id that starts with class is drawn under another id", drawn("classes").includes('_classes["L"]'), drawn("classes"));
  ok("and one that starts with graph", drawn("graphql").includes('_graphql["L"]'), drawn("graphql"));
  ok("an id that only starts with end keeps its id", drawn("endpoint").includes('    endpoint["L"]'), drawn("endpoint"));
  ok("default keeps its id", drawn("default").includes('    default["L"]'), drawn("default"));
  ok("a link target word is a keyword too", drawn("_self").includes('__self["L"]'), drawn("_self"));
  ok("End with a capital is no keyword, and keeps its id",
     renderMermaid(parseGraph("id: w\ntitle: W\nnodes:\n  - {id: End, label: L}\n", "w.yaml")).includes('End["L"]'));
  rejects("a keyword's id that meets another is refused by name",
          () => renderMermaid(parseGraph("id: w\ntitle: W\nnodes:\n  - {id: end, label: A}\n  - {id: -end, label: B}\n", "w.yaml")),
          "node 'end' and node '-end'");
  // A node in no layer still has to be drawn, and there is no subgraph to put
  // it in: the catch-all exists so it is not silently dropped.
  ok("a node in no layer is drawn outside every subgraph",
     block.split("\n").some((line) => line === '    loose["Сама по себе"]'), block);
}

/* One rule for an id, the one the markers of a block are found by. */
function ids(){
  ok("a marker with an id in any script opens a block", opensBlock("<!-- kbdd:begin id=вид-1 -->") === "вид-1");
  ok("a marker with an id that is no id opens none", opensBlock("<!-- kbdd:begin id=-x -->") === null);
  ok("an id is letters and digits of any script, then _ . -", isId("Вид_2.a-b") && isId("9x"));
  ok("and starts with a letter or a digit", !isId("_x") && !isId(".x") && !isId("-x") && !isId(""));
}

function model(){
  const domain = build();
  ok("loads the valid domain", domain.entities.length === 4 && domain.relations.length === 2);
  ok("typed values survive", domain.entities[2].attrs.load === "низкая");
  ok("numbers stay numbers", domain.entities[1].attrs.hours === 20);
  ok("views parsed",
     JSON.stringify(domain.views.map((v) => v.id)) === JSON.stringify(["v-all", "v-load"]));
  ok("view defaults to every type",
     JSON.stringify([...domain.views[0].entity_types].sort()) === JSON.stringify(["person", "role"]));

  // ---------- projection: group by type ----------
  const g = project(domain, domain.views[0]);
  const nodes = by(g.nodes);
  ok("projection keeps every entity", g.nodes.length === 4);
  ok("layers follow declared type order",
     JSON.stringify(g.layers.map((l) => l.label)) === JSON.stringify(["Люди", "Роли"]));
  ok("node colour comes from its type", nodes.p1.color === "5" && nodes.r1.color === "4");
  ok("relation label becomes edge label", g.edges.every((e) => e.label === "закрывает"));
  ok("note is carried through", g.nodes.every((n) => n.note === null));
  ok("summary_from fills the second line", nodes.r1.summary === "высокая");
  ok("legend on by default", g.legend === true);

  // ---------- projection: group by attribute ----------
  const g2 = project(domain, domain.views[1]);
  const nodes2 = by(g2.nodes);
  ok("filters entities by type", g2.nodes.length === 3);
  ok("filters out excluded relations", g2.edges.length === 0);
  ok("groups follow the enum order in the schema",
     JSON.stringify(g2.layers.map((l) => l.label)) === JSON.stringify(["высокая", "низкая"]));
  /* In GOOD the enum order and the order the entities happen to be written in
     agree, so the check above cannot tell which of the two grouping follows.
     Here they disagree, and only the schema's order is right. */
  const shuffled = build(`
schema: t
entities:
  - {id: r1, type: role, label: Учёт, load: низкая}
  - {id: r2, type: role, label: Продажи, load: высокая}
views:
  - {id: v, title: V, entity_types: [role], group_by: load}
`);
  const order = project(shuffled, shuffled.views[0]).layers.map((l) => l.label);
  ok("and not the order the entities happen to be written in",
     JSON.stringify(order) === JSON.stringify(["высокая", "низкая"]), JSON.stringify(order));
  ok("entity lands in the group its value names", nodes2.r1.layer === g2.layers[0].id);
  ok("entity without the attribute is left ungrouped", nodes2.r3.layer === null);
  ok("group ids are ascii-safe despite Cyrillic labels",
     g2.layers.every((l) => /^[\x20-\x7e]+$/.test(l.id)), JSON.stringify(g2.layers.map((l) => l.id)));
  ok("legend can be switched off", g2.legend === false);
}

/* Provenance is carried by every entity whatever its type, so a view may arrange
   a map by it. Refusing that would make the one thing provenance exists for —
   telling a guess from a fact — the one thing a map cannot be grouped by: the
   natural view of a base that holds claims awaiting confirmation. */
function byProvenance(){
  const domain = build(`
schema: t
entities:
  - {id: r1, type: role, label: Учёт, state: proposed, by: agent.analyst}
  - {id: r2, type: role, label: Продажи, state: verified, by: alex}
  - {id: r3, type: role, label: Без пометки}
views:
  - {id: v, title: V, entity_types: [role], group_by: state, summary_from: by}
`);
  const g = project(domain, domain.views[0]);
  const nodes = by(g.nodes);
  ok("a map can be grouped by provenance",
     JSON.stringify(g.layers.map((l) => l.label)) === JSON.stringify(["proposed", "verified"]),
     JSON.stringify(g.layers.map((l) => l.label)));
  // The order is provenance's own, not the order the entities are written in:
  // proposed, then confirmed or disputed, then gone stale.
  ok("in the order provenance declares, not the order written",
     g.layers[0].label === "proposed");
  ok("an entity with no provenance is left ungrouped", nodes.r3.layer === null);
  /* Grouping by state does not replace the mark: the caption carries it wherever
     the node sits, because a map read at a glance is read by its nodes. */
  ok("summary_from takes a provenance field too", nodes.r1.summary?.startsWith("agent.analyst"),
     String(nodes.r1.summary));
  ok("and the unverified one is still marked", nodes.r1.summary === "agent.analyst · ?",
     String(nodes.r1.summary));
  ok("the confirmed one is not", nodes.r2.summary === "alex", String(nodes.r2.summary));
  ok("and nothing is said where there is nothing to say", !nodes.r3.summary,
     String(nodes.r3.summary));

  refuses("group_by that is neither an attribute nor provenance",
          "is not an attribute of any included type",
          { data: GOOD.replace("group_by: load", "group_by: mood") });
}

function schemaRules(){
  const bad = (name: string, expect: string, from: string, to: string) =>
    refuses(name, expect, { schema: SCHEMA.replace(from, to) });
  bad("attribute kind that does not exist", "unknown kind", "{type: number}", "{type: sparkles}");
  bad("enum without values", "non-empty 'values'",
      "{type: enum, values: [высокая, низкая]}", "{type: enum}");
  bad("attribute shadowing a reserved provenance name", "reserved by the core",
      "      joined: {type: date}", "      state: {type: text}");
  bad("attribute shadowing a core field", "reserved by the core",
      "      joined: {type: date}", "      note: {type: text}");
  bad("relation pointing at an undeclared type", "undeclared entity type",
      "from: person, to: role", "from: person, to: ghost");
  refuses("schema with no entity types", "no entity types", { schema: "id: t\ntitle: Empty\n" });
}

function entityRules(){
  const bad = (name: string, expect: string, from: string, to: string) => refuses(name, expect, { data: GOOD.replace(from, to) });
  bad("entity of an unknown type", "undeclared type", "type: person", "type: alien");
  bad("attribute not declared for the type", "is not declared for type",
      "label: Учёт, load: низкая", "label: Учёт, salary: 5");
  bad("missing a required attribute", "required attribute", ", standing: я", "");
  bad("enum value outside the declared set", "not in", "load: высокая", "load: средняя");
  bad("malformed date", "YYYY-MM-DD", 'joined: "2026-01-15"', 'joined: "15.01.2026"');
  bad("malformed money", "optionally", 'rate: "1000 USD / месяц"', 'rate: "тысяча долларов"');
  bad("number attribute given a string", "expected a number", "hours: 20", "hours: много");
  // A second entity with an id already taken, and nothing else wrong: renaming
  // r2 to r1 is caught by the relation pointing at an r2 that does not
  // exist, so the duplicate rule could be deleted and that test still pass.
  bad("duplicate entity id", "duplicate id",
      "  - {id: r3,", "  - {id: r1, type: role, label: Дубль}\n  - {id: r3,");
  bad("id with illegal characters", "not a valid id", "id: r2", "id: r 2");
  /* One id rule with the block markers, which take any letter first. */
  ok("an id may start with a letter of any script",
     build(GOOD.replace("id: r2", "id: ж2").replace("to: r2}", "to: ж2}")).entities.some((e) => e.id === "ж2"));
  bad("an id that starts with a dash", "not a valid id", "id: r2", "id: -r2");
  /* The fields the core owns are text, as a hand-written graph's are. */
  bad("an entity's note that is a list", "'note' is text, not a list", "label: Учёт, load: низкая", "label: Учёт, load: низкая, note: [a.md]");
  bad("an entity's label that is a mapping", "'label' is text, not a mapping", "label: Учёт, load: низкая", "label: {a: 1}, load: низкая");
  bad("a view's target note that is a mapping", "'target_note' is text, not a mapping", "title: Всё", "title: Всё\n    target_note: {a: 1}");
  refuses("a relation type's label that is a list", "'label' is text, not a list",
          { schema: SCHEMA.replace("fills: {label: закрывает,", "fills: {label: [a],") });
  refuses("an entity type's label that is a mapping", "'label' is text, not a mapping",
          { schema: SCHEMA.replace("    label: Люди", "    label: {a: 1}") });
  ok("a label written as a number is text", build(GOOD.replace("label: Учёт", "label: 1999")).entities[2].label === "1999");

  bad("relation of an unknown type", "undeclared relation type",
      "type: fills, from: p1, to: r1", "type: hugs, from: p1, to: r1");
  bad("relation to a nonexistent entity", "unknown entity", "from: p1, to: r1", "from: p1, to: nowhere");
  bad("relation endpoint of the wrong type", "only accepts", "from: p1, to: r1", "from: r2, to: r1");
  bad("unexpected field on a relation", "unexpected field",
      "{type: fills, from: p1, to: r1}", "{type: fills, from: p1, to: r1, weight: 3}");

  bad("view naming an unknown entity type", "unknown entity type",
      "entity_types: [role]", "entity_types: [ghost]");
  bad("view naming an unknown relation type", "unknown relation type",
      "relation_types: []", "relation_types: [hugs]");
  bad("group_by that is not an attribute anywhere", "is not an attribute of any included type",
      "group_by: load", "group_by: mood");
  bad("summary_from that is not an attribute anywhere", "summary_from",
      "summary_from: load", "summary_from: mood");
  refuses("a schema nobody declared", "not found", { data: GOOD.replace("schema: t", "schema: nosuch") });
}

/* A `note` names a note of the base, the entity's own field and an
   attribute of kind `note` alike. Unchecked, a typo would draw a
   legend link to nowhere, or nothing at all where no legend is drawn. */
function notes(){
  const schema = SCHEMA.replace("      joined: {type: date}", "      joined: {type: date}\n      about: {type: note}");
  const named = build(GOOD.replace("label: Я,", "label: Я, note: 01-people/me.md, about: 02-roles/sales.md,"), schema);
  ok("an entity's note and a note attribute that name notes of the base are kept",
     named.entities[0].note === "01-people/me.md" && named.entities[0].attrs.about === "02-roles/sales.md");
  refuses("an entity's note that is no note of the base", "note '01-people/ghost.md' is not a note of this base",
          { data: GOOD.replace("label: Я,", "label: Я, note: 01-people/ghost.md,") });
  refuses("a note attribute that is no note of the base", "about: '02-roles/ghost.md' is not a note of this base",
          { schema, data: GOOD.replace("label: Я,", "label: Я, about: 02-roles/ghost.md,") });
}

function provenance(){
  const domain = build(GOOD.replace(
    "{id: r2, type: role, label: Учёт, load: низкая}",
    "{id: r2, type: role, label: Учёт, load: низкая, state: verified, "
    + 'by: agent.accountant, at: "2026-08-31", source: [record:47]}'));
  const r2 = domain.entities.find((e) => e.id === "r2");
  ok("provenance is accepted on an entity",
     r2?.attrs.state === "verified" && JSON.stringify(r2.attrs.source) === JSON.stringify(["record:47"]));
  refuses("provenance state outside the allowed set", "must be one of",
          { data: GOOD.replace("load: низкая}", "load: низкая, state: probably}") });
}

const REL_SCHEMA = `
id: t
title: Flows
entities:
  party:
    label: Стороны
    attributes:
      role: {type: enum, values: [я, посредник]}
      place: {type: text}
relations:
  pays:
    label: платит
    from: party
    to: party
    attributes:
      rate: {type: number}
      basis: {type: enum, values: [за час, за месяц]}
      timing: {type: text}
`;

const REL_DATA = `
schema: t
entities:
  - {id: a, type: party, label: A, role: я, place: UA}
  - {id: b, type: party, label: B, role: посредник, place: EE}
relations:
  - {type: pays, from: b, to: a, rate: 100, basis: за час, timing: сразу, state: verified}
  - {type: pays, from: b, to: a, rate: 100, basis: за час, timing: потом, state: verified}
  - {type: pays, from: a, to: b, rate: 133, basis: за месяц, state: proposed}
views:
  - {id: v, title: V, edge_label_from: [rate, basis], summary_from: [role, place]}
  - {id: v2, title: V2, edge_label_from: rate}
`;

function relationAttributes(){
  const domain = build(REL_DATA, REL_SCHEMA);
  ok("relation attributes are kept", domain.relations[0].attrs.rate === 100);
  ok("provenance on a relation is kept", domain.relations[2].attrs.state === "proposed");

  const gv = project(domain, domain.views[0]);
  const labels = gv.edges.map((e) => e.label).sort();
  ok("edge label joins relation label and chosen attributes",
     labels.includes("платит · 100 · за час"), JSON.stringify(labels));
  ok("unverified relation is marked on the drawing",
     labels.includes("платит · 133 · за месяц · ?"), JSON.stringify(labels));
  ok("identical parallel edges collapse", gv.edges.length === 2, JSON.stringify(labels));
  ok("summary_from accepts a list", by(gv.nodes).a.summary === "я · UA");

  const gv2 = project(domain, domain.views[1]);
  ok("dropping an attribute from the caption re-merges edges", gv2.edges.length === 2);

  const bad = (name: string, expect: string, from: string, to: string) =>
    refuses(name, expect, { schema: REL_SCHEMA, data: REL_DATA.replace(from, to) });
  bad("attribute not declared for the relation type", "unexpected field",
      "rate: 100, basis: за час, timing: сразу", "rate: 100, weight: 3");
  bad("enum value outside the set on a relation", "not in", "basis: за месяц", "basis: за год");
  bad("number attribute given a string on a relation", "expected a number", "rate: 133", "rate: много");
  bad("edge_label_from naming a non-attribute", "edge_label_from",
      "edge_label_from: [rate, basis]", "edge_label_from: [rate, mood]");
  refuses("relation attribute shadowing a reserved name", "reserved by the core",
          { schema: REL_SCHEMA.replace("      timing: {type: text}", "      state: {type: text}"),
            data: REL_DATA });
}

/* A `ref` attribute names another entity of the same domain, the way a
   relation's ends do, and is held to the same rule: an id nobody declared is
   refused rather than drawn as a reference to nothing. */
const REF_SCHEMA = `
id: t
title: Refs
entities:
  person:
    attributes:
      mentor: {type: ref}
relations:
  knows:
    from: person
    to: person
    attributes:
      via: {type: ref}
`;
const REF_DATA = `
schema: t
entities:
  - {id: a, type: person, label: A, mentor: b}
  - {id: b, type: person, label: B}
  - {id: c, type: person, label: C}
relations:
  - {type: knows, from: a, to: b, via: c}
`;

function references(){
  const domain = build(REF_DATA, REF_SCHEMA);
  ok("a ref to an entity declared later is accepted", domain.entities[0].attrs.mentor === "b");
  ok("a ref on a relation is accepted", domain.relations[0].attrs.via === "c");
  refuses("a ref on an entity to an entity nobody declared", "'ghost' is not an entity",
          { schema: REF_SCHEMA, data: REF_DATA.replace("mentor: b", "mentor: ghost") });
  refuses("a ref on a relation to an entity nobody declared", "'ghost' is not an entity",
          { schema: REF_SCHEMA, data: REF_DATA.replace("via: c", "via: ghost") });
}

graphs();
ids();
drawing();
model();
byProvenance();
schemaRules();
entityRules();
notes();
controlCharacters();
provenance();
relationAttributes();
references();
report();
