/* The validator the MCP contract's tests check answers with.
 *
 *     node tests/schema.test.ts
 *
 * Each rule of the subset, once accepting and once refusing, and the path a
 * refusal names: a mismatch deep in `kbdd check` that said only «invalid» would
 * send whoever reads it through every base of the answer by hand. */
import "./machine-guard.ts";
import type { Schema } from "../shell/mcp.ts";
import { strangers, validate } from "./schema.ts";
import { ok, report } from "./harness.ts";

const says = (schema: Schema, value: unknown, fragment: string) => {
  const why = validate(schema, value);
  return why !== null && why.includes(fragment) ? true : `answered: ${why}`;
};

function types(){
  ok("a value of the declared type passes", validate({ type: "string" }, "x") === null);
  const wrong = says({ type: "string" }, 1, "$: expected string, got number");
  ok("a value of another type is refused, saying both", wrong === true, wrong);
  ok("a list of types takes each of them",
     validate({ type: ["string", "null"] }, null) === null
     && validate({ type: ["string", "null"] }, "x") === null);
  ok("and nothing else", says({ type: ["string", "null"] }, false, "expected string or null") === true);
  ok("an array is not an object", says({ type: "object" }, [], "got array") === true);
  ok("null is not an object", says({ type: "object" }, null, "got null") === true);
  ok("an integer is a whole number", validate({ type: "integer" }, 3) === null);
  ok("and 1.5 is not one", says({ type: "integer" }, 1.5, "expected integer") === true);
}

function objects(){
  const pair: Schema = { type: "object", properties: { a: { type: "string" } }, required: ["a"] };
  ok("a missing required field is refused by name", says(pair, {}, "$.a: required") === true);
  const closed: Schema = { ...pair, additionalProperties: false };
  ok("a field the schema does not know is refused when the schema is closed",
     says(closed, { a: "x", b: 1 }, "$.b: not in the schema") === true);
  ok("and taken when it is open", validate(pair, { a: "x", b: 1 }) === null);
  ok("a field that is there is checked against its own schema",
     says(pair, { a: 1 }, "$.a: expected string") === true);
  /* A map: keys nobody can list ahead, each value of one shape. The neighbours
     a base declares are one, link word to declared name. */
  const map: Schema = { type: "object", additionalProperties: { type: "string" } };
  ok("a map takes any key whose value fits", validate(map, { a: "x", b: "y" }) === null);
  ok("and an empty one", validate(map, {}) === null);
  ok("and refuses a value that does not fit, by its key",
     says(map, { a: "x", b: 2 }, "$.b: expected string") === true);
  ok("a named field is held to its own schema, not to the map's",
     validate({ ...map, properties: { n: { type: "integer" } } }, { n: 1, a: "x" }) === null);
}

function arrays(){
  const strings: Schema = { type: "array", items: { type: "string" } };
  ok("every item is checked", validate(strings, ["a", "b"]) === null);
  ok("and a wrong one is named by its index", says(strings, ["a", 2], "$[1]: expected string") === true);
  const twin: Schema = { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 };
  ok("a pair takes two", validate(twin, ["a", "b"]) === null);
  ok("and refuses one", says(twin, ["a"], "at least 2") === true);
  ok("and refuses three", says(twin, ["a", "b", "c"], "at most 2") === true);
}

function choices(){
  ok("a value from the enum passes", validate({ enum: ["many", "none"] }, "none") === null);
  ok("and one outside it is refused", says({ enum: ["many", "none"] }, "some", "not one of") === true);
  const either: Schema = { anyOf: [
    { type: "object", properties: { away: { enum: [true] } }, required: ["away"], additionalProperties: false },
    { type: "object", properties: { no: { type: "string" } }, required: ["no"], additionalProperties: false },
  ] };
  ok("anyOf passes on its second branch", validate(either, { no: "unreadable" }) === null);
  ok("and refuses what fits no branch", says(either, { away: true, no: "x" }, "fits none of 2") === true);
}

function depth(){
  const deep: Schema = { type: "object", properties: { bases: { type: "array", items: {
    type: "object", properties: { declares: { type: ["string", "null"] } } } } } };
  ok("a deep mismatch names its whole path",
     says(deep, { bases: [{ declares: "a" }, { declares: 2 }] }, "$.bases[1].declares") === true);
}

function strangeness(){
  ok("a schema in the subset has no strangers",
     strangers({ type: "object", properties: { a: { type: "array", items: { type: "string" },
                                                    minItems: 2, maxItems: 2 } },
                 required: ["a"], additionalProperties: false }).length === 0);
  const found = strangers({ type: "object", properties: { a: { prefixItems: [] } as Schema } });
  ok("a keyword outside the subset is named with its path",
     found.length === 1 && found[0] === "$.properties.a.prefixItems", found);
  const inMap = strangers({ type: "object", additionalProperties: { pattern: "x" } as Schema });
  ok("and so is one inside the schema of a map's values",
     inMap.length === 1 && inMap[0] === "$.additionalProperties.pattern", inMap);
}

types();
objects();
arrays();
choices();
depth();
strangeness();
report();
