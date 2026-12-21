/* A refusal said to a person: the code the server sends and the words a page
 * says it in.
 *
 *     node tests/refusal.test.ts
 *
 * The CLI and the MCP shell print the English sentence and are not asked here;
 * their suites read those sentences. */
import "./machine-guard.ts";
import { Refused, answerOf, refusalSaid } from "../core/refusal.ts";
import { sayer } from "../core/words/index.ts";
import { ok, report } from "./harness.ts";

const refused = new Refused("type-undeclared", { type: "nonsense", declared: "note, adr" },
                            "a.md: type 'nonsense' is not declared by this base. Declared: note, adr");
const answer = JSON.stringify(answerOf(refused));

ok("a refusal keeps its English sentence for the CLI and the agent",
   refused.message.startsWith("a.md: type 'nonsense'") && refused instanceof Error);
ok("and travels as its code, its parameters and that sentence",
   JSON.parse(answer).refused === "type-undeclared" && JSON.parse(answer).params.type === "nonsense");

const ru = refusalSaid(sayer("ru"), answer, 400);
ok("a Russian page says it in Russian, with the parameters in place",
   ru.includes("nonsense") && /[а-я]/.test(ru) && !ru.includes("is not declared"), ru);
ok("an English page in English", refusalSaid(sayer("en"), answer, 400).includes("does not declare the type nonsense"));
ok("a sentence that is no refusal is said as it came", refusalSaid(sayer("ru"), "disk full", 500) === "disk full");
ok("and nothing at all is the status, in the page's words",
   refusalSaid(sayer("ru"), "", 502).includes("502") && /[а-я]/.test(refusalSaid(sayer("ru"), "", 502)));
ok("a JSON body with a code nobody words is said as it came",
   refusalSaid(sayer("en"), '{"refused":"no-such-code","params":{}}', 400) === '{"refused":"no-such-code","params":{}}');

report();
