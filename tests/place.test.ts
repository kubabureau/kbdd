/* Where the reader stands, and remembering it.
 *
 *     node tests/place.test.ts
 */
import "./machine-guard.ts";
import { chooseStand, otherStand, rememberedStand } from "../templates/page/place.ts";
import { ok, report } from "./harness.ts";

/* As much of the browser's storage as the module calls. */
const store = new Map<string, string>();
const storage: Pick<Storage, "getItem" | "setItem"> = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); } };
globalThis.localStorage = storage as Storage;

ok("a base never asked stands at the edge", rememberedStand("a") === "right");
chooseStand("a", "centre");
ok("a choice is kept for the base", rememberedStand("a") === "centre");
ok("and a base never asked takes the last answer given anywhere", rememberedStand("b") === "centre");
chooseStand("b", "right");
ok("a base's own answer beats the last one given", rememberedStand("a") === "centre");
store.set("kbdd:place:c", "wide");
ok("what is not a place reads as the last answer", rememberedStand("c") === "right");
ok("the other of two", otherStand("right") === "centre" && otherStand("centre") === "right");

report();
