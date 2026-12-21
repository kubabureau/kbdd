/* Tests for several bases on one map.
 *
 *     node tests/compose.test.ts
 *
 * One rule decides what an atlas shows of a NEIGHBOUR: a note survives if it
 * reaches across a boundary, and the rest of that base collapses into a single
 * node. Most of what follows is that rule and its two edges — with no cross-base
 * links it leaves one node per base, and it never leaves everything.
 *
 * The base you stand in is not subject to it. Its notes are all there, because
 * that is the base whose notes are edited on this screen (ADR-0006), and the
 * arrangement belongs to the atlas rather than to any base it draws.
 *
 * The composed payload is the same shape a single base produces, because the
 * page that draws it is the same page. That is the property worth guarding: an
 * atlas that needed its own page would be a second map to keep in step.
 */
import "./machine-guard.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { BASE_RADIUS, BASE_TYPE, baseBody } from "../core/atlas.ts";
import { composePayload } from "../core/compose.ts";
import { PAYLOAD_VERSION } from "../core/payload.ts";
import type { Payload, Position } from "../core/payload.ts";
import { noteLinks } from "../core/links.ts";
import { readNotes } from "../core/spa.ts";
import { matches } from "../core/plane.ts";
import { sayer } from "../core/words/index.ts";
import { BASE_FILE, REGISTRY } from "../shell/paths.ts";
import { neighbourAt, readAtlas, readBase } from "../shell/read-base.ts";
import { ok, report, ROOT, temporary } from "./harness.ts";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

const ATLAS_MAP_LAYOUT = "data/map/atlas.json";

type Files = { path: string; text: string }[];

/* A base as composition reads it. The payload carries only the fields the atlas
   is made from, so it is a Payload by cast: a whole one would be built here for
   nothing to read the rest. */
function base(name: string, files: Files, declared: Record<string, string>, layout: Record<string, Position> = {}){
  const notes = readNotes(files, { known: ["index", "adr"], default: "index" },
                          (p, t) => noteLinks(p, t, declared));
  return {
    name,
    declared,
    page: `../${name}/kb.html`,
    payload: {
      title: name, notes,
      groups: { index: { label: "Указатели" }, adr: { label: "Решения" } },
      types: { known: ["index", "adr"], default: "index" },
      layout: { path: "data/map/layout.json", nodes: layout },
    } as unknown as Payload,
  };
}

const note = (path: string, text: string) => ({ path, text });
const LEFT = [
  note("out.md", "# Наружу\n\n[туда](right:far.md)\n"),
  note("also.md", "# Тоже наружу\n\n[к свёрнутой](right:hidden.md)\n"),
  note("inside.md", "# Внутри\n\n[сосед](out.md)\n"),
  note("quiet.md", "# Тихая\n"),
];
const RIGHT = [
  note("far.md", "# Далёкая\n\n[обратно](left:out.md)\n"),
  note("hidden.md", "# Скрытая\n"),
];

/* The base standing in the middle. Two notes, one of which reaches out and one
   of which reaches nobody — the second is the one a neighbour would fold away. */
const HOME = [
  note("README.md", "# Дом\n\n[к соседу](left:out.md) и [к своей](kept.md)\n"),
  note("kept.md", "# Своя тихая\n"),
];

const home = (files = HOME, declared = { left: "../left", right: "../right" }, layout = {}) => {
  const it = base("home", files, declared, layout);
  return { name: it.name, payload: it.payload, declared: it.declared, address: "home" };
};

const compose = (layout = { path: ATLAS_MAP_LAYOUT, text: null }) => composePayload({
  id: "atlas", title: "Атлас", layout,
  own: home(),
  bases: [base("left", LEFT, { right: "../right" }), base("right", RIGHT, { left: "../left" })],
});

/* A base may declare a type called `base`: its notes keep their own
   chip, with the label the base gave it, and a filter that keeps the type
   out does not take the collapsed bases with it, nor the other way round. */
function declaredBase(){
  const types = { known: ["base", "index"], default: "index" };
  const notes = readNotes([note("README.md", "---\ntype: base\n---\n\n# Дом\n\n[к соседу](left:out.md)\n")], types,
                          (p, t) => noteLinks(p, t, { left: "../left" }));
  const own = { name: "home", declared: { left: "../left" }, address: "home",
                payload: { title: "home", notes, groups: { base: { label: "Основания", color: null } }, types,
                           layout: { path: "data/map/layout.json", nodes: {} } } as unknown as Payload };
  const p = composePayload({ id: "atlas", title: "Атлас", layout: { path: ATLAS_MAP_LAYOUT, text: null }, own,
                             bases: [base("left", LEFT, {}), base("right", RIGHT, {})] });
  ok("a declared type called base keeps its own chip and label", p.groups.base?.label === "Основания",
     JSON.stringify(p.groups));
  const mine = p.notes.find((n) => n.id === "home:README")!;
  const folded = p.notes.find((n) => n.collapsed)!;
  const typesOnly = { text: "", types: new Set(["base", "index"]), bases: false };
  ok("the chip of the type keeps its notes when the bases' chip is off",
     matches(mine, typesOnly) && !matches(folded, typesOnly));
  const basesOnly = { text: "", types: new Set<string>(), bases: true };
  ok("and the bases' chip keeps the bases when the type's is off", matches(folded, basesOnly) && !matches(mine, basesOnly));
}

function shape(){
  const p = compose();
  const by = Object.fromEntries(p.notes.map((n) => [n.id, n]));

  ok("the atlas is the same contract, at the same version", p.version === PAYLOAD_VERSION,
     String(p.version));

  ok("a base that collapsed leaves one node", p.notes.filter((n) => n.type === BASE_TYPE).length === 2);
  ok("only the notes that reach across survive, and only among the neighbours",
     JSON.stringify(p.notes.map((n) => n.id).sort())
     === JSON.stringify(["home:README", "home:kept",
                         "left", "left:also", "left:out", "right", "right:far"]),
     JSON.stringify(p.notes.map((n) => n.id)));
  ok("a note of a neighbour that stays home is not on the atlas",
     !by["left:inside"] && !by["left:quiet"]);
  /* The rule is about neighbours. Applied to the base you are standing in it
     would hide most of it — and that is the base this screen exists to edit. */
  ok("a note of your own base that reaches nobody is on the atlas anyway",
     !!by["home:kept"], JSON.stringify(Object.keys(by)));
  // The collapsed node is the only place the base can say how much it is hiding.
  ok("the collapsed node counts what it hides", by.left.collapsed?.hidden === 2, JSON.stringify(by.left.collapsed));
  ok("and offers the way in", by.left.page === "../left/kb.html", by.left.page);
  /* The counts and the way in are data, and the page words them: a body the
     build wrote in words would stay in them when the person switches the
     language. */
  ok("the collapsed node carries no words of its own", by.left.body === "", by.left.body);
  const en = baseBody(by.left, sayer("en")), ru = baseBody(by.left, sayer("ru"));
  ok("the page words its body: the title, the way in and the counts",
     en.startsWith(`# ${by.left.title}\n`) && en.includes("](../left/kb.html)")
     && en.includes("notes: 4") && en.includes("shown here: 2") && en.includes("collapsed: 2"), en);
  ok("and in the language it is asked for", ru.includes("заметок: 4") && ru.includes("](../left/kb.html)"), ru);

  ok("ids are qualified, so two READMEs are two nodes",
     p.notes.every((n) => n.type === BASE_TYPE || n.id.includes(":")));
  /* The base you stand in is where notes are edited, so a note of it says where
     its file is — and says it unqualified, because that is what its own prose
     writes when one of its notes links to another. */
  ok("its own notes keep the path their prose writes",
     by["home:kept"].path === "kept.md" && by["home:kept"].file === "kept.md",
     `${by["home:kept"].path} / ${by["home:kept"].file}`);
  ok("a note of a neighbour says which file it came from, and that it is not ours",
     by["left:out"].file === "out.md" && by["left:out"].foreign === true
     && by["home:kept"].foreign === undefined,
     JSON.stringify([by["left:out"].file, by["left:out"].foreign, by["home:kept"].foreign]));
  ok("every note says which base it belongs to, so the areas can be drawn",
     p.notes.every((n) => typeof n.base === "string"));
  ok("a note keeps its own type, because a note is the same kind of thing "
     + "whichever base it came from", by["left:out"].type === "index");
  ok("chips keep the labels the bases gave them", p.groups.index.label === "Указатели",
     JSON.stringify(p.groups));
  /* A collapsed base is no note of any type, so no type's chip names it: the
     page draws its chip itself, from `collapsed`. */
  ok("the collapsed bases are no type the chips name", !(BASE_TYPE in p.groups), JSON.stringify(p.groups));
  /* A chip for a type nobody has is a dead control, on an atlas as on one base:
     the fixture declares `adr` and uses none. */
  ok("a type no surviving note has draws no chip", !p.groups.adr, JSON.stringify(p.groups));
}

function edges(){
  const p = compose();
  const by = Object.fromEntries(p.notes.map((n) => [n.id, n]));

  ok("a boundary note is joined to its own base", by["left:out"].links.includes("left"));
  ok("and to what it reaches across", by["left:out"].links.includes("right:far"));
  /* The far note collapsed, so the link lands on its base. The connection is
     real and its far end is not on this map; pointing at nothing would lose it. */
  ok("reaching a note that collapsed lands on that base",
     by["left:also"].links.includes("right") && !by["left:also"].links.includes("right:hidden"),
     JSON.stringify(by["left:also"].links));
  ok("a link inside a neighbour is not drawn on the atlas",
     !by["left:out"].links.some((l) => l.startsWith("left:")), JSON.stringify(by["left:out"].links));
  /* Links between your own notes are drawn: that base is here whole, so both
     ends of such a link are on the map. */
  ok("a link inside your own base is an edge here",
     by["home:README"].links.includes("kept.md"), JSON.stringify(by["home:README"].links));
  ok("and so is one reaching from your own base into a neighbour",
     by["home:README"].links.includes("left:out"), JSON.stringify(by["home:README"].links));
}

/* The collapsed base is a circle in the middle of the area it owns, and the
   boundary notes are in orbit around it. A note left under it is not hidden by
   accident — two nodes on one spot are one node as far as the eye is concerned,
   and this one would be the way into a base (ADR-0006). */
function theHole(){
  /* A curated arrangement that puts a boundary note exactly where the circle
     goes, and another one far out. Only the first may move. */
  const p = composePayload({
    id: "a", title: "A", layout: { path: ATLAS_MAP_LAYOUT, text: null }, own: home(),
    bases: [base("left", LEFT, { right: "../right" }, { out: [0, 0], also: [600, 0] }),
            base("right", RIGHT, { left: "../left" })],
  });
  const at = p.layout.nodes;
  const away = (id: string) => Math.hypot(at[id][0] - at.left[0], at[id][1] - at.left[1]);

  ok("the collapsed base sits in the middle of the area it owns",
     Math.abs(at.left[0] - (at["left:out"][0] + at["left:also"][0]) / 2) <= 1,
     `${at.left} between ${at["left:out"]} and ${at["left:also"]}`);
  ok("no note of it is left under the circle",
     p.notes.filter((n) => n.base === "left" && n.type !== BASE_TYPE)
       .every((n) => away(n.id) > BASE_RADIUS),
     JSON.stringify(p.notes.filter((n) => n.base === "left" && n.type !== BASE_TYPE)
       .map((n) => [n.id, Math.round(away(n.id))])));
  ok("and one that was already clear of it does not move",
     Math.round(away("left:also")) === 300, String(Math.round(away("left:also"))));
  ok("the way into the base travels with it",
     p.notes.find((n) => n.id === "left")?.page === "../left/kb.html");
}

/* A neighbour none of whose notes reach across: the rule's own edge, where a
   base is one node and nothing else. Read off a box of no points, its middle
   is no number at all — the node would go out as `[null,null]`, and
   the map would draw no circle for the base. */
function nobodyAcross(){
  const LONE = [note("a.md", "# Одна\n"), note("b.md", "# Другая\n\n[своя](a.md)\n")];
  const p = composePayload({
    id: "a", title: "A", layout: { path: ATLAS_MAP_LAYOUT, text: null }, own: home(),
    bases: [base("left", LEFT, { right: "../right" }), base("lone", LONE, {}),
            base("right", RIGHT, { left: "../left" })],
  });
  const at = p.layout.nodes;
  ok("a base that reaches nobody is one node and nothing else",
     JSON.stringify(p.notes.filter((n) => n.base === "lone").map((n) => n.id)) === '["lone"]',
     JSON.stringify(p.notes.filter((n) => n.base === "lone").map((n) => n.id)));
  /* Through JSON, as the page gets it: NaN is a number until it is written. */
  const sent = JSON.parse(JSON.stringify(at)) as Record<string, unknown[]>;
  ok("and it has a place, as every node does",
     Object.values(sent).every((xy) => xy.every(Number.isFinite)),
     JSON.stringify(Object.entries(sent).filter(([, xy]) => !xy.every(Number.isFinite))));
  /* It still owns an area: a base with nothing to show is not a base that is
     not there, and two circles on one spot read as one. */
  const near = p.notes.filter((n) => n.id !== "lone")
    .map((n) => Math.hypot(at[n.id][0] - at.lone[0], at[n.id][1] - at.lone[1]));
  ok("and that place is clear of every other node", Math.min(...near) > BASE_RADIUS * 2,
     String(Math.round(Math.min(...near))));
}

/* The arrangement belongs to the atlas. Inherited from each base the first time,
   and after that the atlas's own file has the last word — on an atlas it is the
   atlas's arrangement that moves, not the note (ADR-0005). */
function arrangement(){
  const inherited = composePayload({
    id: "a", title: "A", layout: { path: ATLAS_MAP_LAYOUT, text: null },
    own: home(HOME, { left: "../left", right: "../right" }, { README: [10, 20], kept: [30, 40] }),
    bases: [base("left", LEFT, { right: "../right" }), base("right", RIGHT, { left: "../left" })],
  });
  ok("the atlas names a file of its own, not the base's",
     inherited.layout.path === ATLAS_MAP_LAYOUT, inherited.layout.path);
  ok("a position is inherited from the base that curated it",
     inherited.layout.nodes["home:kept"][0] - inherited.layout.nodes["home:README"][0] === 20,
     JSON.stringify([inherited.layout.nodes["home:README"], inherited.layout.nodes["home:kept"]]));

  const saved = JSON.stringify({ nodes: { "home:kept": [-500, -500] } });
  const own = composePayload({
    id: "a", title: "A", layout: { path: ATLAS_MAP_LAYOUT, text: saved },
    own: home(HOME, { left: "../left", right: "../right" }, { README: [10, 20], kept: [30, 40] }),
    bases: [base("left", LEFT, { right: "../right" }), base("right", RIGHT, { left: "../left" })],
  });
  ok("what the atlas saved wins over what it inherited",
     JSON.stringify(own.layout.nodes["home:kept"]) === "[-500,-500]",
     JSON.stringify(own.layout.nodes["home:kept"]));
  ok("and a node the atlas never saved keeps the place it inherited",
     JSON.stringify(own.layout.nodes["home:README"])
     === JSON.stringify(inherited.layout.nodes["home:README"]),
     JSON.stringify(own.layout.nodes["home:README"]));
  /* Same loader as the base's own map, so a hand-mangled file is a failure and
     not a silent fall back to the algorithm. */
  let refused = "";
  try { composePayload({ id: "a", title: "A", own: home(),
                         layout: { path: ATLAS_MAP_LAYOUT, text: '{"nodes":{"home:kept":[1.5,2]}}' },
                         bases: [base("left", LEFT, { right: "../right" }),
                                 base("right", RIGHT, { left: "../left" })] }); }
  catch (err){ refused = (err as Error).message; }
  ok("a broken arrangement is refused rather than ignored",
     refused.includes("pair of whole numbers"), refused || "accepted");
}

function placing(){
  const withLayout = composePayload({
    id: "a", title: "A", layout: { path: ATLAS_MAP_LAYOUT, text: null }, own: home(),
    bases: [base("left", LEFT, { right: "../right" }, { out: [0, 0], also: [400, 300] }),
            base("right", RIGHT, { left: "../left" })],
  });
  const spots = withLayout.layout.nodes;
  ok("every shown note is placed", withLayout.notes.every((n) => spots[n.id]),
     JSON.stringify(Object.keys(spots)));
  /* A base that curated its own map keeps it; the offset moves the cluster and
     changes nothing inside it. */
  ok("a curated arrangement survives the move",
     spots["left:also"][0] - spots["left:out"][0] === 400,
     `${spots["left:also"]} vs ${spots["left:out"]}`);
  // The boundary is the point of the atlas, so the clusters may not overlap.
  const left = withLayout.notes.filter((n) => n.id.startsWith("left")).map((n) => spots[n.id][0]);
  const right = withLayout.notes.filter((n) => n.id.startsWith("right")).map((n) => spots[n.id][0]);
  const own = withLayout.notes.filter((n) => n.base === "home").map((n) => spots[n.id][0]);
  /* The base you stand in sits between the neighbours, which is what "drawn
     around it" means with two of them. */
  ok("your own base sits between the neighbours",
     Math.max(...left) < Math.min(...own) && Math.max(...own) < Math.min(...right),
     `${Math.max(...left)} < ${Math.min(...own)} < ${Math.min(...right)}`);
  ok("the clusters do not overlap", Math.max(...left) < Math.min(...right),
     `${Math.max(...left)} < ${Math.min(...right)}`);
  ok("the arrangement of the atlas is the atlas's own file",
     withLayout.layout.path === ATLAS_MAP_LAYOUT, withLayout.layout.path);

  /* A base that never arranged one is still placed, or the page's own force
     layout would scatter it through the base that did — and a place every node
     shares is no place: they would all sit on one another. */
  const none = compose();
  const ring = none.notes.filter((n) => n.id.startsWith("right"))
    .map((n) => String(none.layout.nodes[n.id]));
  ok("a base with no arrangement is placed anyway",
     none.notes.every((n) => none.layout.nodes[n.id]));
  ok("and its notes are placed apart from each other",
     new Set(ring).size === ring.length, JSON.stringify(ring));
}

/* Composed from a registry that lives in the repository, not from the machine's
   own: the real connections base holds whatever is connected on this machine and
   is not there at all on a fresh clone (ADR-0006). This one declares the two real
   corpora, so the map is real and the same in every checkout. */
const FIXTURE = "tests-e2e/atlas-fixture";

function shipped(){
  const root = join(ROOT, FIXTURE);
  const self = readBase(HELD, root);
  const p = readAtlas(HELD, root, "atlas-fixture", (name) => `/${name}`);
  /* Through the registry, like everything else: the fixture names its
     neighbours and where they are is the machine's answer (ADR-0007). */
  const bases = Object.entries(self.base.bases).map(([name, said]) =>
    ({ name, payload: readBase(HELD, neighbourAt(HELD, root, said)!).payload }));

  ok("the shipped bases compose", p.notes.length > 10, String(p.notes.length));
  ok("the atlas is titled as the atlas, not after the base it is drawn around",
     p.title === "Atlas" && p.title !== self.payload.title, p.title);
  ok("both neighbours are collapsed into a node",
     p.notes.filter((n) => n.type === BASE_TYPE).length === 2);
  ok("the base you stand in is there whole",
     p.notes.filter((n) => n.base === "atlas-fixture").length === self.payload.notes.length,
     `${p.notes.filter((n) => n.base === "atlas-fixture").length} of ${self.payload.notes.length}`);
  ok("the atlas draws fewer notes than the bases hold",
     p.notes.length < bases.reduce((n, b) => n + b.payload.notes.length, 0));
  /* What an atlas carries of a NEIGHBOUR is its boundary, not its contents — a
     consequence of the rule rather than a precaution, and worth knowing. */
  const shown = new Set(p.notes.map((n) => n.id));
  ok("and embeds only what it draws of them",
     bases.every((b) => b.payload.notes.some((n) => !shown.has(`${b.name}:${n.id}`))));
}

/* The atlas is a page of its own, and a page keeps its person's choices and its
   unsaved arrangement under its id. With the id of the base it is drawn around,
   an atlas and that base's map would write one key over each other. A folder
   that is not the declared name, so that an id taken from the folder cannot
   pass for one taken from the name. */
function ownName(){
  const root = join(temporary("kbdd-"), "folder-word");
  mkdirSync(join(root, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE),
                "name: calls-itself-this\nknowledge: [kb]\nbases:\n  far: nobody-declares-this\n",
                "utf8");
  mkdirSync(join(root, "kb"), { recursive: true });
  writeFileSync(join(root, "kb/a.md"), "# A\n", "utf8");
  const map = readBase(HELD, root).payload.id;
  const atlas = readAtlas(HELD, root, "calls-itself-this", () => "").id;
  ok("the atlas is not named as the map of the base it is drawn around",
     atlas !== map, `${atlas} / ${map}`);
  ok("and is named after what that base calls itself, not after its folder",
     atlas.includes("calls-itself-this") && !atlas.includes("folder-word"), atlas);

  /* A note's name and where its writes go are two fields (ADR-0018). The name
     qualifies node ids and goes into a versioned `atlas.json`, so it is what
     the base calls itself; the address is the word the server holds the base
     under. With one field for both, naming the base by its own name would send
     its writes where the server has nothing. */
  const served = readAtlas(HELD, root, "word-the-server-knows", () => "");
  const own = served.notes.filter((n) => !n.foreign);
  ok("on the server the atlas writes to the word the base is held under",
     served.ownAddress === "word-the-server-knows", String(served.ownAddress));
  ok("while its notes are still named by what the base calls itself",
     own.length > 0 && own.every((n) => n.base === "calls-itself-this"),
     JSON.stringify(own.map((n) => n.base)));
}

/* What the page needs to read a note of this base again after a save. The
   build lands its links into the neighbours and knows its base's vocabulary;
   the page, holding only the text, can do neither. */
function rereadable(){
  const p = compose();
  const by = Object.fromEntries(p.notes.map((n) => [n.id, n]));
  ok("an own note carries its landings in the neighbours apart from its text's links",
     JSON.stringify(by["home:README"].reaching) === '["left:out"]'
     && !by["home:README"].links.every((l) => by["home:README"].reaching?.includes(l)),
     JSON.stringify(by["home:README"]));
  ok("and one that reaches nobody carries none", by["home:kept"].reaching?.length === 0,
     JSON.stringify(by["home:kept"].reaching));
  ok("a neighbour's note carries none: it is not written here", !("reaching" in by["left:out"]));
  /* The atlas's own vocabulary defaults to a collapsed base. A note of this
     base read again by it, untyped, would become a base with no counts, and the
     map would die drawing it. */
  ok("the atlas carries its own base's vocabulary, which its own notes are read by",
     JSON.stringify(p.ownTypes) === '{"known":["index","adr"],"default":"index"}',
     JSON.stringify(p.ownTypes));
}

shape();
declaredBase();
rereadable();
edges();
placing();
theHole();
nobodyAcross();
arrangement();
shipped();
ownName();
report();
