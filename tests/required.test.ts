/* What a note is obliged to carry, and who has to fix it when it does not.
 *
 *     node tests/required.test.ts
 *
 * The rule belongs to the corpus, not to the tool: it holds for what a base
 * declared and for nothing else (ADR-0001). Silence and an empty list are
 * different sentences — «nobody asked» against «considered, nothing is required»
 * — and both leave every note alone (ADR-0010).
 *
 * Presence is checked, never the value. A label line often carries a sentence
 * after the value, and a declared vocabulary of values would call every such
 * line wrong.
 */
import "./machine-guard.ts";
import type { Base, Demand } from "../core/base.ts";
import { unmet } from "../core/required.ts";
import type { RequiredNote } from "../core/required.ts";
import { section } from "../core/text.ts";
import { ok, report } from "./harness.ts";

const CLOSES: Demand = { when: { type: null, status: ["superseded", "resolved"] },
                 section: "Чем закрыт", label: null, backlink: true, id: null };
const LABELLED: Demand = { when: { type: "adr", status: null },
                   section: null, label: "Область", backlink: false, id: null };
const ASKS: Demand = { when: { type: "adr", status: ["proposed"] },
               section: "Что нужно узнать", label: null, backlink: false, id: null };

const base = (required: Base["required"]) => ({ required, bases: {} });
const note = (path: string, type: string, status: string, body: string): RequiredNote =>
  ({ path, type, status, body });

/* Every complaint as one string: indexing into the list would throw when a
   mutation empties it, and a suite that crashes says less than one that fails. */
const why = (notes: RequiredNote[], said: ReturnType<typeof base>) =>
  unmet(notes, said).map((c) => `${c.note}: ${c.why}`).join(" | ");
const blame = (notes: RequiredNote[], said: ReturnType<typeof base>) =>
  unmet(notes, said).map((c) => `${c.note}<-${c.hand}`).join(" | ");

function slicing(){
  ok("a section is the text under its heading",
     section("# A\n\n## Х\n\nтело\n", "Х")?.trim() === "тело",
     JSON.stringify(section("# A\n\n## Х\n\nтело\n", "Х")));
  ok("and stops at the next heading",
     section("# A\n\n## Х\n\nтело\n\n## Y\n\nдругое\n", "Х")?.trim() === "тело",
     JSON.stringify(section("# A\n\n## Х\n\nтело\n\n## Y\n\nдругое\n", "Х")));
  ok("a note without the heading has no such section at all",
     section("# A\n\nбез\n", "Х") === null);
}

function labels(){
  const carried = [note("a.md", "adr", "accepted",
                        "# A\n\n## Связи\n\n- Область: ссылки\n")];
  ok("a note carrying the label satisfies the demand",
     why(carried, base([LABELLED])) === "", why(carried, base([LABELLED])));

  /* A list item may open with `-`, `*` or `+`, and the reader shows all
     three as one. */
  for (const mark of ["*", "+"]){
    const marked = [note("a.md", "adr", "accepted", `# A\n\n${mark} Область: ссылки\n`)];
    ok(`a label written as a ${mark} item counts`, why(marked, base([LABELLED])) === "", why(marked, base([LABELLED])));
  }

  /* The whole point of presence over conformance: prose after the value. */
  const prosy = [note("a.md", "adr", "accepted",
                      "# A\n\n- Область: ссылки и карта. Это решение о том, где они встречаются\n")];
  ok("and so does one whose value carries a sentence after it",
     why(prosy, base([LABELLED])) === "", why(prosy, base([LABELLED])));

  const bare = [note("a.md", "adr", "accepted", "# A\n\nничего\n")];
  ok("a note missing it is named, with the type that was asked",
     why(bare, base([LABELLED])) === "a.md: carries no «Область:», required of adr",
     why(bare, base([LABELLED])));
  ok("and it is its own to fix",
     blame(bare, base([LABELLED])) === "a.md<-a.md", blame(bare, base([LABELLED])));

  /* The label is a list item, not any occurrence of the word: a sentence
     mentioning the rule is not the rule being followed. */
  const mentioned = [note("a.md", "adr", "accepted",
                          "# A\n\nЗдесь надо писать Область: ссылки.\n")];
  ok("a mention inside a paragraph is not a label",
     why(mentioned, base([LABELLED])).includes("carries no"),
     why(mentioned, base([LABELLED])));

  /* Code is cut out, exactly as it is for links next door: a note that
     documents the syntax does not thereby obey it. */
  const shown = [note("a.md", "adr", "accepted",
                      "# A\n\n```yaml\n- Область: ссылки\n```\n")];
  ok("and neither is a line inside a code block",
     why(shown, base([LABELLED])).includes("carries no"),
     why(shown, base([LABELLED])));
}

function sections(){
  const asked = [note("a.md", "adr", "proposed",
                      "# A\n\n## Что нужно узнать\n\n- [ ] что-то\n")];
  ok("a proposed adr with the section passes",
     why(asked, base([ASKS])) === "", why(asked, base([ASKS])));

  const silent = [note("a.md", "adr", "proposed", "# A\n\nбез раздела\n")];
  ok("one without it is named by its own status",
     why(silent, base([ASKS])) === "a.md: is proposed and has no «Что нужно узнать»",
     why(silent, base([ASKS])));

  /* Two different mistakes, two different words — the module next door draws
     the same distinction for a section that names nobody. */
  const hollow = [note("a.md", "adr", "proposed", "# A\n\n## Что нужно узнать\n\n\n")];
  ok("and a heading with nothing under it is a third thing, said in its own words",
     why(hollow, base([ASKS])) === "a.md: is proposed and says nothing under «Что нужно узнать»",
     why(hollow, base([ASKS])));
}

function whenMatches(){
  const other = [note("a.md", "sketch", "accepted", "# A\n\nничего\n")];
  ok("a demand about adr says nothing about a sketch",
     why(other, base([LABELLED])) === "", why(other, base([LABELLED])));

  const live = [note("a.md", "adr", "accepted", "# A\n\nничего\n")];
  ok("a demand about proposed says nothing about an accepted note",
     why(live, base([ASKS])) === "", why(live, base([ASKS])));

  /* Both keys together are «and», not «or»: an accepted adr matches the type
     and not the status, and one demand that fired on either would catch it. */
  ok("type and status together are «and»: matching one is not matching the demand",
     !why(live, base([ASKS])).includes("Что нужно узнать"), why(live, base([ASKS])));
  const proposedSketch = [note("s.md", "sketch", "proposed", "# S\n\nничего\n")];
  ok("and matching the other alone is not either",
     why(proposedSketch, base([ASKS])) === "", why(proposedSketch, base([ASKS])));
}

function closingStillWorks(){
  const pair = [
    note("a.md", "adr", "superseded", "# A\n\n## Чем закрыт\n\nЗаменён [B](b.md).\n"),
    note("b.md", "adr", "accepted", "# B\n\nЗаменяет [A](a.md).\n"),
  ];
  ok("a pair that names each other passes", why(pair, base([CLOSES])) === "",
     why(pair, base([CLOSES])));

  /* Word for word. Closing is one demand among others, and the sentence a
     closed note without its section is told is held here, so a change to the
     general wording does not change it unseen. */
  const bare = [note("a.md", "adr", "superseded", "# A\n\nничего\n"), pair[1]];
  ok("a closed note with no section is told this sentence, word for word",
     why(bare, base([CLOSES])) === "a.md: is superseded and has no «Чем закрыт»",
     why(bare, base([CLOSES])));

  const empty = [note("a.md", "adr", "resolved", "# A\n\n## Чем закрыт\n\nсловами\n"), pair[1]];
  ok("and one whose section names nobody does too",
     why(empty, base([CLOSES])) === "a.md: «Чем закрыт» names no note",
     why(empty, base([CLOSES])));

  const oneWay = [pair[0], note("b.md", "adr", "accepted", "# B\n\nмолчит\n")];
  ok("and a closer that stayed silent is named as the hand, not the note it left open",
     blame(oneWay, base([CLOSES])) === "a.md<-b.md", blame(oneWay, base([CLOSES])));

  /* A note is closed by a note of its own base: a decision is superseded by a
     decision of the base that made it, and a neighbour's word closing it would
     let another base change this one's decisions (ADR-0010). A link into a
     neighbour in the section names no closer. */
  const far = [note("a.md", "adr", "superseded",
                    "# A\n\n## Чем закрыт\n\nЗаменён [B](neighbour:x.md).\n")];
  const across = { required: [CLOSES], bases: { neighbour: ".." } };
  ok("a closer in another base does not close it",
     why(far, across) === "a.md: «Чем закрыт» names no note of this base: a note is closed by a note of its own base",
     why(far, across));
}

function silenceAndDeclaredEmptiness(){
  const bare = [note("a.md", "adr", "superseded", "# A\n\nничего\n")];
  ok("a base that declared nothing hears nothing", why(bare, base(null)) === "");
  /* Declared empty is a different sentence and, today, the same behaviour: it
     is the base's record that the question was considered (ADR-0010). */
  ok("and a base that declared an empty list hears nothing either",
     why(bare, base([])) === "");
}

function ordering(){
  const two = [note("c.md", "adr", "accepted", "# C\n\nничего\n"),
               note("a.md", "adr", "accepted", "# A\n\nничего\n")];
  ok("complaints come back in a fixed order, whatever order the notes were in",
     unmet(two, base([LABELLED])).map((c) => c.note).join(",") === "a.md,c.md",
     JSON.stringify(unmet(two, base([LABELLED])).map((c) => c.note)));

  /* One note can fall short of two demands, and both are said. */
  const short = [note("a.md", "adr", "proposed", "# A\n\nничего\n")];
  ok("a note failing two demands is complained about twice",
     unmet(short, base([LABELLED, ASKS])).length === 2,
     JSON.stringify(unmet(short, base([LABELLED, ASKS]))));
}

slicing();
labels();
sections();
whenMatches();
closingStillWorks();
silenceAndDeclaredEmptiness();
ordering();
report();
