/* The map's graph, its force layout and its layout file, in the domain.
 *
 *     node tests/map.test.ts
 *
 * Derived in the domain and not in the page, so no browser is needed to check
 * them. The layout is held to a golden to the last bit: a different order of
 * floating-point operations would shift every node of every base that has no
 * saved arrangement, and nobody would know why. The golden is made again only
 * on purpose, by a change of the algorithm that says why in its commit. */
import "./machine-guard.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { areasOf, boundsOf, graphOf, layout, layoutText, place, positions, projectMap, visible } from "../core/planes/map.ts";
import type { MapNode, MapNote } from "../core/planes/map.ts";
import { readBase } from "../shell/read-base.ts";
import { isBase } from "../templates/planes/map/render.ts";
import { ok, report, ROOT } from "./harness.ts";
import { REGISTRY } from "../shell/paths.ts";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

/* Neither a base's note, whose status is never null, nor an atlas note, which
   names its base: the map reads none of those three fields, so the test leaves
   them unfilled and says what the note is by cast. */
const note = (path: string, links: string[] = [], type: string | null = "note", extra: object = {}) =>
  ({ path, id: path.replace(/\.md$/, ""), title: path, type, status: null, updated: null,
     body: "", links, ...extra }) as unknown as MapNote;

function graphing(){
  const a = note("a.md", ["b.md", "a.md", "nowhere.md"]);
  const b = note("b.md", ["a"]);
  const c = note("c.md");
  const g = graphOf([a, b, c], [{ s: "c", t: "a" }]);
  ok("every note is a node, in the notes' order", g.nodes.map((n) => n.id).join() === "a,b,c");
  ok("a model's edge comes first and says so", g.edges[0].s === "c" && g.edges[0].t === "a" && g.edges[0].sem);
  ok("a link resolves by path and by id, and two ways of one link are one edge",
     g.edges.filter((e) => !e.sem).length === 1, JSON.stringify(g.edges));
  ok("a link to itself or to nowhere is no edge", !g.edges.some((e) => e.s === e.t));
  ok("degree counts both kinds", g.by.get("a")!.deg === 2 && g.by.get("c")!.deg === 1);
  ok("the node holds the note itself, not a copy", g.by.get("a")!.note === a);
  g.by.get("a")!.x = 7; g.by.get("a")!.y = 9;
  const again = graphOf([a, b, c], [], g.by);
  ok("rebuilt, a node keeps where it was", again.by.get("a")!.x === 7 && again.by.get("a")!.y === 9);
  ok("and a new one starts at the origin", graphOf([note("d.md")], [], g.by).nodes[0].x === 0);
}

function laying(){
  const golden = JSON.parse(readFileSync(join(ROOT, "tests/map-layout.golden.json"), "utf8"));
  const { payload } = readBase(HELD, join(ROOT, "tests-e2e/labels-fixture"));
  const g = graphOf(payload.notes, payload.semantic);
  ok("the graph is the page's graph", JSON.stringify(g.edges) === JSON.stringify(golden.edges)
     && JSON.stringify(Object.fromEntries(g.nodes.map((n) => [n.id, n.deg]))) === JSON.stringify(golden.deg));
  layout(g, 500);
  const at = Object.fromEntries(g.nodes.map((n) => [n.id, [n.x, n.y]]));
  ok("the layout is the golden's to the last bit", JSON.stringify(at) === JSON.stringify(golden.at));
  const empty = { nodes: [], edges: [] };
  layout(empty, 5);
  ok("an empty graph is left alone", empty.nodes.length === 0);
}

/* A collapsed base is known by what it carries, not by its type's word: a base
   that declares its own type `base` has notes of it, and they are notes. */
function collapsing(){
  const own = graphOf([note("ours.md", [], "base")], []).nodes[0];
  const folded = graphOf([note("near.md", [], "base", { collapsed: { notes: 3, shown: 1, hidden: 2 } })], []).nodes[0];
  ok("a note whose type is `base` is a note", !isBase(own));
  ok("and a base folded on the atlas is a base", isBase(folded));
}

function placing(){
  const g = graphOf([note("a.md"), note("b.md")], []);
  place(g.nodes, { a: [10, 20], gone: [1, 1] });
  ok("a saved position moves its node", g.by.get("a")!.x === 10 && g.by.get("a")!.y === 20);
  ok("and only its node", g.by.get("b")!.x === 0);
}

function filtering(){
  const g = graphOf([note("a.md", [], "note"), note("b.md", [], "adr"), note("c.md", [], null)], []);
  const hit = visible(g.nodes, { text: "", types: new Set(["note", "adr"]), bases: true });
  ok("the filter's rule, over nodes", [...hit].sort().join() === "a,b");
  ok("a query narrows it", [...visible(g.nodes, { text: "B.MD", types: new Set(["note", "adr"]), bases: true })].join() === "b");
}

function filing(){
  const nodes = [{ id: "b", x: 1.4, y: 2.6 }, { id: "a", x: -0.5, y: 3 }];
  ok("positions are sorted and whole", JSON.stringify(positions(nodes)) === '{"a":[0,3],"b":[1,3]}',
     JSON.stringify(positions(nodes)));
  const text = layoutText(nodes, "Чей это файл");
  ok("the page's words come first, and the file ends with a newline",
     Object.keys(JSON.parse(text))[0] === "_comment" && JSON.parse(text)._comment === "Чей это файл"
     && text.endsWith("\n"), text);
}

/* What the plane is handed: the graph laid out by the algorithm and then by the
   repository's arrangement, and what the map reads of the payload. */
function projecting(){
  const { payload } = readBase(HELD, join(ROOT, "tests-e2e/labels-fixture"));
  const m = projectMap(payload);
  ok("the model carries the laid-out graph", m.graph.nodes.length === payload.notes.length);
  const saved = Object.entries(payload.layout.nodes)[0];
  ok("the repository's layout is laid over the algorithm",
     !!saved && m.graph.by.get(saved[0])!.x === saved[1][0] && m.graph.by.get(saved[0])!.y === saved[1][1],
     JSON.stringify(saved));
  ok("and what the map reads of the payload is in the model",
     m.id === payload.id && m.layout.path === payload.layout.path && m.snapshot === false
     && m.defaultType === payload.types.default && m.atlas === false && m.semantic === payload.semantic);
  ok("an atlas says it is one", projectMap({ ...payload, ownAddress: "home" }).atlas === true);
}

graphing();
projecting();
laying();
placing();
collapsing();
filtering();
filing();

/* The areas of an atlas: which base each node belongs to is settled
   once, when the map is drawn; where an area stands is asked on every frame
   of a drag, of the nodes as they are then. */
{
  const at = (id: string, base: string | null, x: number, y: number, collapsed = false): MapNode =>
    ({ id, deg: 0, x, y, note: { id, path: id, title: id, type: "t", status: null, updated: null, body: "", links: [], files: [],
                                 ...(base ? { base } : {}), ...(collapsed ? { collapsed: { notes: 1, shown: 0, hidden: 1 } } : {}) } as MapNode["note"] });
  const nodes = [at("a", "left", 0, 0), at("b", "left", 10, 20), at("right", null, 100, 100, true), at("c", "right", 120, 90)];
  const areas = areasOf(nodes);
  ok("each base is one area, a collapsed base in its own",
     JSON.stringify([...areas].map(([name, group]) => [name, group.map((n) => n.id)]))
     === JSON.stringify([["left", ["a", "b"]], ["right", ["right", "c"]]]));
  ok("a single base has no areas", areasOf([at("a", null, 0, 0), at("b", null, 1, 1)]).size === 0);
  const left = areas.get("left")!;
  ok("an area is its nodes' box with the padding around it",
     JSON.stringify(boundsOf(left, 5)) === JSON.stringify({ x: -5, y: -5, width: 20, height: 30 }));
  left[1].x = 40;
  ok("and follows a node that moved, with no new grouping", boundsOf(left, 5).width === 50);
}

report();
