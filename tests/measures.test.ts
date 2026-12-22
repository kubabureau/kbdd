/* Tests for the numbers a base takes about its neighbours.
 *
 *     node tests/measures.test.ts
 *
 * A measurement is the half of a connections base that does not accumulate: it
 * is recomputed and overwritten. That is the property worth guarding — a
 * measurement that appended would turn the base into the pile of notes it exists
 * to avoid, and nothing else would notice.
 */
import "./machine-guard.ts";
import { KINDS, MEASURES, crossBase, sameButForReadings, parseMeasure } from "../core/measures.ts";
import { noteLinks } from "../core/links.ts";
import { readNotes } from "../core/spa.ts";
import { block, bodyOf, inject } from "../core/block.ts";
import { ok, rejects, report } from "./harness.ts";

const GOOD = "id: cross-base\ntitle: Базы\ntarget_note: measures.md\nkind: cross-base\n";

function declaring(){
  const measure = parseMeasure(GOOD, "test.yaml");
  ok("a measurement declares where it goes", measure.target_note === "measures.md");
  ok("and which computation it is", measure.kind === "cross-base");

  const bad = (name: string, text: string, expect: string) =>
    rejects(name, () => parseMeasure(text, "test.yaml"), expect);
  for (const field of ["id", "title", "target_note", "kind"])
    bad(`rejects: no ${field}`, GOOD.split("\n").filter((l) => !l.startsWith(`${field}:`)).join("\n"),
        `missing required field '${field}'`);
  /* The declaration is data and the computation is code. A kind nobody
     implements is an error naming both, not a quietly empty block — an empty
     block reads as "measured, nothing to report". */
  bad("rejects: a computation nobody implements",
      GOOD.replace("kind: cross-base", "kind: vibes"), "unknown kind 'vibes'");
  /* And the other way round: every kind a file may name is one the build can
     take. As two separate lists, a kind in the first alone would parse and
     then fail the build calling nothing. */
  const orphans = KINDS.filter((kind) => typeof MEASURES[kind] !== "function");
  ok("every kind a measure may name has a computation", !orphans.length, JSON.stringify(orphans));
  bad("rejects: a top level that is not a mapping", "- a\n", "must be a mapping");
}

const note = (path: string, text: string) => ({ path, text });
const asBase = (name: string, files: { path: string; text: string }[], bases: Record<string, string>) => ({
  name,
  notes: readNotes(files, { known: ["index"], default: "index" },
                   (p, t) => noteLinks(p, t, bases)),
  bases,
});

function counting(){
  const left = asBase("left", [
    note("a.md", "# A\n\n[туда](right:x.md) и [ещё](right:y.md)\n"),
    note("b.md", "# B\n\n[внутрь](a.md)\n"),
    note("c.md", "# C\n"),
  ], { right: "../right" });
  const right = asBase("right", [
    note("x.md", "# X\n\n[обратно](left:a.md)\n"),
    note("y.md", "# Y\n"),
  ], { left: "../left" });

  const out = crossBase([left, right], "ru");
  ok("a base is one row", out.includes("| left | 3 | 1 |"), out);
  ok("a note is counted once however many links it has across",
     out.includes("| left | 3 | 1 | 33% |"), out);
  ok("the other base too", out.includes("| right | 2 | 1 | 50% |"), out);
  ok("and the pair has a total", out.includes("| **всего** | **5** | **2** | **40%** |"), out);
  // Direction matters: which base leans on which is the whole question.
  ok("links are counted by direction", out.includes("| left | right | 2 |"), out);
  ok("both directions appear", out.includes("| right | left | 1 |"), out);
  ok("a link inside a base is not a link across it", !out.includes("| left | left |"), out);

  const alone = crossBase([asBase("alone", [note("a.md", "# A\n")], {})], "ru");
  ok("a base with no neighbours measures as zero, not as an error",
     alone.includes("| alone | 1 | 0 | 0% |"), alone);
  ok("and no direction table is drawn for nothing", !alone.includes("Откуда"), alone);
  /* Nothing to divide by is not zero: a base with no notes has no share, and
     printing 0% there would read as an answer rather than as its absence. */
  const empty = crossBase([asBase("empty", [], {})], "ru");
  ok("a base with no notes has no share at all", empty.includes("| empty | 0 | 0 | — |"), empty);

  /* A base name is the base's own declaration, and a vertical bar in it would
     close the cell early: the row gets a column too many and the table breaks. */
  const barred = crossBase([asBase("a|b", [note("a.md", "# A\n\n[x](c|d:x.md)\n")], { "c|d": "../cd" })], "en");
  ok("a vertical bar in a base name is escaped in its row", barred.includes("| a\\|b | 1 | 1 | 100% |"), barred);
  ok("and in the direction table", barred.includes("| a\\|b | c\\|d | 1 |"), barred);

  /* The table is written into the base's notes, so it speaks the base's
     language and nothing else (ADR-0019). */
  const english = crossBase([left, right], "en");
  ok("the readings table of an English base is English",
     english.includes("| Base | Notes | Crossing | Share |") && english.includes("| **total** | **5**")
     && english.includes("| From | To | Links |"), english);
  ok("and has no Russian in it", !/[а-яё]/i.test(english), english);
  ok("the readings table of a Russian base is Russian",
     out.includes("| База | Заметок | Пограничных | Доля |") && out.includes("| Откуда | Куда | Ссылок |"), out);
  /* A base language the tool has no words for gets English, and a region does
     not hide the words it has. */
  ok("the readings table of a German base is English",
     crossBase([left, right], "de").includes("| Base | Notes | Crossing | Share |"));
  ok("the readings table of a base in ru-RU is Russian",
     crossBase([left, right], "ru-RU").includes("| База | Заметок | Пограничных | Доля |"));
}

/* No checks on the connections base itself: it lives on the machine
   (ADR-0006), and a check against whatever is in somebody's home directory is
   not a check.
 *
 * One property is not about that base at all: a build rewrites the block rather than adding a second one. It is what
 * lets a generated region live inside a hand-written note (ADR-0002), and it is
 * tested here, on nothing but text. */
function idempotent(){
  const note = "---\ntype: index\n---\n\n# Заметка\n\nПроза, которую генератор не трогает.\n";
  const once = inject(note, "m", block("m", "data/measures/m.yaml", "первое тело"));
  const twice = inject(once, "m", block("m", "data/measures/m.yaml", "второе тело"));

  ok("a second build rewrites the block instead of adding one",
     twice.split("kbdd:begin id=m").length - 1 === 1, twice);
  ok("and it holds what the second build made",
     twice.includes("второе тело") && !twice.includes("первое тело"));
  ok("the prose around it is untouched", twice.startsWith(note.trimEnd()), twice);
  /* A note that never had the block gets one appended, which is how the first
     build of a note works — and the only case where the region is created. */
  ok("a note without the block gets one", once.includes("kbdd:begin id=m"));

  /* A block is found by the tool's own marker and by nothing else. A comment
     that only looks like a fence is the person's prose: the note gets the
     block appended and the comment stays as written. */
  const foreign = "# A\n\n<!-- other:begin id=m -->\nтекст\n<!-- other:end id=m -->\n";
  const beside = inject(foreign, "m", block("m", "data/measures/m.yaml", "тело"));
  ok("a fence that is not the tool's marker is prose: the block is appended beside it",
     beside.startsWith(foreign) && beside.split("kbdd:begin id=m").length - 1 === 1, beside);
}

/* A reading is what a measurement gave at the last build, and it falls behind
   when a neighbour changes: the base itself changed nothing. So a note that
   differs from its built text in its readings alone is told apart from drift
   (ADR-0024), and the telling is one rule over two texts. */
function staleReadings(){
  const M = { id: "m", source: "data/measures/m.yaml" };
  const G = { id: "g", source: "data/graphs/g.yaml" };
  const prose = "# Note\n\nProse a person wrote.\n";
  const made = (reading: string, drawing: string) =>
    inject(inject(prose, G.id, block(G.id, G.source, drawing)), M.id, block(M.id, M.source, reading));
  const built = made("| a | 2 |", "graph LR\n  a --> b");

  ok("a block's body is read back as it was written",
     bodyOf(built, M.id, M.source) === "| a | 2 |" && bodyOf(built, G.id, G.source) === "graph LR\n  a --> b",
     String(bodyOf(built, M.id, M.source)));
  ok("and a block of two lines of nothing has an empty body, not none",
     bodyOf(block("e", "s.yaml", ""), "e", "s.yaml") === "");
  ok("a text without the block has no body", bodyOf(prose, M.id, M.source) === null);
  ok("and neither has a block written from another source",
     bodyOf(built, M.id, "data/measures/other.yaml") === null);

  ok("a note behind in a reading alone is its built text but for the reading",
     sameButForReadings(made("| a | 1 |", "graph LR\n  a --> b"), built, [M]));
  ok("a note behind in a diagram is not that",
     !sameButForReadings(made("| a | 2 |", "graph LR\n  a --> c"), built, [M]));
  ok("nor is a note behind in both",
     !sameButForReadings(made("| a | 1 |", "graph LR\n  a --> c"), built, [M]));
  /* A measurement declared and never built is the base's own change: its
     block is not in the note at all. */
  ok("nor is a note that does not hold the measurement's block",
     !sameButForReadings(inject(prose, G.id, block(G.id, G.source, "graph LR\n  a --> b")), built, [M]));
  /* The frame of a block names the file it is built from, and that file is the
     base's own: a measure file renamed is drift. */
  const renamed = inject(inject(prose, G.id, block(G.id, G.source, "graph LR\n  a --> b")),
                         M.id, block(M.id, "data/measures/old.yaml", "| a | 2 |"));
  ok("nor is a note whose block names another source file", !sameButForReadings(renamed, built, [M]));
  ok("a note behind with no measurement in it is not that either",
     !sameButForReadings(made("| a | 1 |", "graph LR\n  a --> b"), built, []));
  /* Two measurements in one note: each may be behind, and a third block may not. */
  const N = { id: "n", source: "data/measures/n.yaml" };
  const two = (m: string, n: string, drawing: string) => inject(made(m, drawing), N.id, block(N.id, N.source, n));
  ok("two readings behind in one note are the built text but for readings",
     sameButForReadings(two("old", "older", "d"), two("new", "newer", "d"), [M, N]));
  ok("and two readings behind beside a diagram behind are not",
     !sameButForReadings(two("old", "older", "d"), two("new", "newer", "e"), [M, N]));
  /* A reading is text of the neighbours' making: a `$` in it is not a
     replacement pattern. */
  ok("a reading with a dollar sign in it is put back as it is",
     sameButForReadings(made("costs $& and $1", "d"), made("costs nothing", "d"), [M]));
}

declaring();
counting();
idempotent();
staleReadings();
report();
