/* The connection screen's status line, without a browser.
 *
 *     node tests/connection-screen-status-line.test.ts */
import "./machine-guard.ts";
import { createStatusLine } from "../templates/connection-screen/status-line.ts";
import { ok, report } from "./harness.ts";

const line = createStatusLine();
ok("the line starts empty and not bad", line.state().text === "" && line.state().bad === false);
let heard = 0;
line.subscribe(() => { heard++; });
line.show("Не вышло", true);
ok("a bad phrase is said as bad", line.state().text === "Не вышло" && line.state().bad === true);
ok("and the line is heard", heard === 1);
const before = line.state();
ok("the state is the same object until the next phrase", line.state() === before);
line.show("Готово.");
ok("a plain phrase is not bad, whatever came before", line.state().bad === false
   && line.state().text === "Готово.");
const off = line.subscribe(() => { heard += 10; });
off();
line.show("ещё");
ok("a listener taken off is not told", heard === 3, String(heard));

report();
