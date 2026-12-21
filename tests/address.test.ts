/* The page's address: which note and which plane, in the query and in the
 * history entry.
 *
 *     node tests/address.test.ts
 *
 * Only the pure half: what a place looks like as a query, and what a query or
 * an entry says back. Writing history needs a browser (history.spec.ts). */
import "./machine-guard.ts";
import { placeOf, queryOf, stateOf } from "../templates/page/address.ts";
import { ok, report } from "./harness.ts";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

ok("a note and a plane go into the query, spelt as a link spells them",
   queryOf({ note: "kb/a b.md", plane: "surroundings" }) === "?note=kb%2Fa%20b.md&plane=surroundings",
   queryOf({ note: "kb/a b.md", plane: "surroundings" }));
ok("the default plane is not written", queryOf({ note: "a.md", plane: null }) === "?note=a.md");
ok("a plane with no note is written alone", queryOf({ note: null, plane: "surroundings" }) === "?plane=surroundings");
ok("nothing to say is no query", queryOf({ note: null, plane: null }) === "");
ok("the query is read back", same(placeOf("?note=kb%2Fa%20b.md&plane=surroundings"),
                                  { note: "kb/a b.md", plane: "surroundings" }));
ok("a plus reads as a space, the way a browser's form writes one", placeOf("?note=a+b.md").note === "a b.md");
ok("an empty query is nowhere", same(placeOf(""), { note: null, plane: null }));
ok("an entry that names no plane reads as the default plane",
   same(stateOf({ note: "a.md" }), { note: "a.md", plane: null }));
ok("an entry the page did not write reads as nowhere",
   same(stateOf(null), { note: null, plane: null }) && same(stateOf("x"), { note: null, plane: null }));
ok("a field of the wrong kind is not taken", same(stateOf({ note: 3, plane: {} }), { note: null, plane: null }));
ok("a plane's name is read as written, whether or not a plane has it",
   placeOf("?note=a.md&plane=elsewhere").plane === "elsewhere"
   && stateOf({ note: "a.md", plane: "elsewhere" }).plane === "elsewhere");
ok("a plane named like a property of an object is taken as it is", placeOf("?plane=constructor").plane === "constructor");

report();
