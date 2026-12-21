/* The surroundings of a note: who links to it and where it links.
 *
 *     node tests/surroundings.test.ts
 */
import "./machine-guard.ts";
import { surroundings, projectSurroundings, startHere } from "../core/planes/surroundings.ts";
import type { Group } from "../core/planes/surroundings.ts";
import type { Note } from "../core/payload.ts";
import { ok, report } from "./harness.ts";

const note = (id: string, type: string, links: string[], title: string, over: Partial<Note> = {}): Note => ({ id, path: `kb/${id}.md`, title, type, status: "",
                                                       updated: "", body: "", links, files: [], ...over });
const N = [
  note("a", "adr", ["kb/b.md", "c"], "Альфа"),   // to b by path, to c by id
  note("b", "adr", ["a"], "Бета"),               // and back: mutual
  note("c", "meta", [], "Гамма"),
  note("d", "sketch", ["a"], "Дельта"),
  note("e", "meta", [], "Эпсилон"),              // joined only by an edge of the models
  note("f", "adr", ["nowhere"], "Фи"),
  note("g", "adr", ["a"], "Аврора"),
];
const SEM = [{ s: "e", t: "a" }, { s: "a", t: "c" }];
const ALL = { text: "", types: new Set(["adr", "meta", "sketch"]), bases: true };
const GROUPS = { adr: { label: "Решения", color: null }, meta: { label: "Мета", color: null }, sketch: { label: "Наброски", color: null } };
const said = (groups: Group[]) => groups.map((g) => `${g.type}:${g.cards.map((c) => c.note.id + (c.semantic ? "*" : "")).join(",")}`).join(" ");

const r = surroundings(N, SEM, "a", ALL, GROUPS, "ru");
ok("the centre is the note asked for", r.centre?.id === "a");
ok("where it links: by path and by id, a link and an edge to one note are one card",
   said(r.outgoing) === "adr:b meta:c*", said(r.outgoing));
ok("who links to it: by link and by edge, groups in the base's order, cards by title",
   said(r.incoming) === "adr:g,b meta:e* sketch:d", said(r.incoming));
ok("a group is named by the base's label", r.outgoing.map((g) => g.label).join() === "Решения,Мета");
ok("nothing is hidden by a filter that keeps everything", r.hidden.incoming === 0 && r.hidden.outgoing === 0);
ok("the centre is found by its path too", surroundings(N, SEM, "kb/a.md", ALL, GROUPS, "ru").centre?.id === "a");
ok("a link that leads nowhere makes no neighbour",
   surroundings(N, SEM, "f", ALL, GROUPS, "ru").outgoing.length === 0);
const none = surroundings(N, SEM, null, ALL, GROUPS, "ru");
ok("nothing read is no centre and no neighbours",
   none.centre === null && !none.incoming.length && !none.outgoing.length);
ok("a centre the base does not have is no centre", surroundings(N, SEM, "zzz", ALL, GROUPS, "ru").centre === null);

const adrOnly = surroundings(N, SEM, "a", { text: "", types: new Set(["adr"]), bases: true }, GROUPS, "ru");
ok("the filter keeps neighbours out and counts them",
   said(adrOnly.incoming) === "adr:g,b" && adrOnly.hidden.incoming === 2
   && said(adrOnly.outgoing) === "adr:b" && adrOnly.hidden.outgoing === 1,
   JSON.stringify([said(adrOnly.incoming), adrOnly.hidden]));
const metaOnly = surroundings(N, SEM, "a", { text: "", types: new Set(["meta"]), bases: true }, GROUPS, "ru");
ok("the centre stands even when the filter keeps its type out",
   metaOnly.centre?.id === "a" && said(metaOnly.incoming) === "meta:e*");
ok("the text of the query filters too",
   said(surroundings(N, SEM, "a", { ...ALL, text: "дельта" }, GROUPS, "ru").incoming) === "sketch:d");

/* The atlas: a neighbour base's note is a card like any other, and a base
   collapsed into one node is one too. */
const left = { id: "left:x", path: "x.md", title: "Чужая", type: "adr", status: null, updated: null, body: "",
               links: [], base: "left", files: [], foreign: true, file: "x.md" };
const right = { id: "right", path: "right", title: "right", type: "base", status: null, updated: null, body: "",
                links: [], base: "right", files: [], collapsed: { notes: 4, shown: 0, hidden: 4 } };
const atlas = [{ ...N[0], links: ["left:x", "right"] }, left, right];
ok("a neighbour base's note and a collapsed base are neighbours",
   said(surroundings(atlas, [], "a", { text: "", types: new Set(["adr"]), bases: true },
               { adr: { label: "Решения", color: null } }, "ru").outgoing) === "null:right adr:left:x");
/* A collapsed base is no note of any type: it is not grouped with a
   base's own type that is called `base`, and the bases come first, as their
   chip does. */
const typed = { ...left, id: "left:y", type: "base" };
ok("a collapsed base is not grouped with a type called base",
   said(surroundings([{ ...N[0], links: ["left:x", "right", "left:y"] }, left, right, typed], [], "a",
                     { text: "", types: new Set(["adr", "base"]), bases: true },
                     { adr: { label: "Решения", color: null }, base: { label: "Основания", color: null } }, "ru").outgoing)
   === "null:right adr:left:x base:left:y");

ok("with nothing read, the most connected come first, ties by title",
   startHere(N, SEM, ALL, "ru", 3).map((n) => n.id).join() === "a,g,b",
   startHere(N, SEM, ALL, "ru", 3).map((n) => n.id).join());
ok("and only what the filter keeps",
   startHere(N, SEM, { text: "", types: new Set(["meta"]), bases: true }, "ru").map((n) => n.id).join() === "c,e");
ok("twenty at most by default", startHere(Array.from({ length: 30 }, (_, i) =>
   note(`n${i}`, "adr", [], `Н${i}`)), [], ALL, "ru").length === 20);
ok("the projection carries the edges of the models",
   projectSurroundings({ semantic: SEM, language: "ru" }).semantic === SEM);
ok("and the base language", projectSurroundings({ semantic: SEM, language: "en" }).baseLanguage === "en");

/* Titles are written in the base language, so they sort by its rules: a
   domain module that names one locale would sort every base as Russian. */
const mixed = [note("z", "adr", [], "Zeta"), note("r", "adr", [], "Альфа"), note("l", "adr", [], "alpha")];
const hub = note("h", "meta", ["z", "r", "l"], "Hub");
ok("titles sort by the rules of an English base",
   said(surroundings([hub, ...mixed], [], "h", ALL, GROUPS, "en").outgoing) === "adr:l,z,r");
ok("and of a Russian one", said(surroundings([hub, ...mixed], [], "h", ALL, GROUPS, "ru").outgoing) === "adr:r,l,z");
ok("the start screen breaks ties by the same rules",
   startHere(mixed, [], ALL, "en").map((n) => n.id).join() === "l,z,r"
   && startHere(mixed, [], ALL, "ru").map((n) => n.id).join() === "r,l,z");

report();
