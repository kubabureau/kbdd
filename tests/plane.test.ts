/* The rule every plane asks: does this note belong to what the person is
 * looking at?
 *
 *     node tests/plane.test.ts
 *
 * A type in the set, and a query that is empty or found in the title, the path
 * or the text, case aside. The tests pin the map's behaviour, not a retelling
 * of it. */
import "./machine-guard.ts";
import { indexOf, matches, query } from "../core/plane.ts";
import { ok, report } from "./harness.ts";

const note = (over = {}) => ({ type: "adr", title: "Правила ведения", path: "kb/00-meta/rules.md",
                               body: "# Правила ведения\n\nЗаметка отвечает на вопрос.\n", ...over });
const all = (text = "") => ({ text, types: new Set(["adr", "meta"]), bases: true });

ok("an empty query lets every note of an enabled type through", matches(note(), all()));
ok("a type outside the set is out whatever the text says",
   !matches(note({ type: "sketch" }), all("правила")));
ok("a note with no type is out: no set holds null", !matches(note({ type: null }), all()));
ok("the query is found in the title", matches(note(), all("ведения")));
ok("in the path", matches(note(), all("00-meta")));
ok("in the text", matches(note(), all("на вопрос")));
ok("case aside", matches(note(), all("ПРАВИЛА")));
ok("and spaces around it aside", matches(note(), all("  правила  ")));
ok("a query found nowhere keeps the note out", !matches(note(), all("бюджет")));
ok("the query a plane marks hits by is the trimmed, lower-cased text",
   query(all("  ПРАВИЛА ")) === "правила");
ok("an empty set of types keeps everything out", !matches(note(), { text: "", types: new Set(), bases: true }));

const twins = [{ id: "a", path: "x/a.md" }, { id: "x/a.md", path: "y/a.md" }];
ok("a link finds a note by id, then by path", indexOf([{ id: "a", path: "kb/a.md" }]).get("kb/a.md")?.id === "a");
ok("and the later note wins a clash, as the host's index does", indexOf(twins).get("x/a.md")?.path === "y/a.md");

report();
