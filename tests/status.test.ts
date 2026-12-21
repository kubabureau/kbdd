/* The page's status line as a store: the host writes it as it writes
 * an element, and the foot reads it.
 *
 *     node tests/status.test.ts
 */
import "./machine-guard.ts";
import { createStatus } from "../templates/page/status.ts";
import { ok, report } from "./harness.ts";

const status = createStatus();
ok("it starts silent", status.textContent === "");
let heard = 0;
const stop = status.subscribe(() => { heard++; });
status.textContent = "Сохранено: a.md";
ok("what is written is what is read", status.textContent === "Сохранено: a.md");
ok("and is heard", heard === 1);
status.textContent = null;
ok("nothing written is the empty line, as an element's textContent is", status.textContent === "");
stop();
status.textContent = "ещё";
ok("a listener that left hears nothing more", heard === 2);

report();
