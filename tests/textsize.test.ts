/* How big the note's text is, and remembering it.
 *
 *     node tests/textsize.test.ts
 */
import "./machine-guard.ts";
import { STEPS, keepScale, rememberedScale, stepScale } from "../templates/page/textsize.ts";
import { ok, report } from "./harness.ts";

/* As much of the browser's storage as the module calls. */
const store = new Map<string, string>();
const storage: Pick<Storage, "getItem" | "setItem"> = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); } };
globalThis.localStorage = storage as Storage;

ok("nothing kept is the default", rememberedScale() === 1);
keepScale(1.25);
ok("a step kept is the step read back", rememberedScale() === 1.25);
store.set("kbdd:text-size", "1.25abc");
ok("what is not a step reads as the default", rememberedScale() === 1);
store.set("kbdd:text-size", "3");
ok("and so does a number off the scale", rememberedScale() === 1);
ok("a step up from the default is the next on the scale", stepScale(1, 1) === 1.1);
ok("and stops at the top", stepScale(STEPS.at(-1)!, 1) === STEPS.at(-1));
ok("and at the bottom", stepScale(STEPS[0], -1) === STEPS[0]);
globalThis.localStorage = { getItem: () => { throw new Error("закрыто"); }, setItem: () => { throw new Error("закрыто"); } } as Pick<Storage, "getItem" | "setItem"> as Storage;
ok("a browser that keeps nothing reads the default", rememberedScale() === 1);
keepScale(1.5);
ok("and forgets without failing", true);

report();
