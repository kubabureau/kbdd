/* The page's menu as a store: the map and the bar ask for it, the
 * page draws it.
 *
 *     node tests/menu.test.ts
 */
import "./machine-guard.ts";
import { hideMenu, menu, showMenu } from "../templates/page/menu.ts";
import { ok, report } from "./harness.ts";

ok("closed at first", menu.state() === null);
let heard = 0;
menu.subscribe(() => { heard++; });
const run = () => {};
showMenu(10, 20, [["Открыть", run, "почему"]]);
const at = menu.state();
ok("shown where it was asked, with its items", at?.x === 10 && at?.y === 20 && at.items[0][0] === "Открыть");
ok("and heard", heard === 1);
hideMenu();
ok("hidden", menu.state() === null && heard === 2);
hideMenu();
/* Every press on the page hides the menu (guards.ts): a closed menu told so
   would redraw on every press. */
ok("hiding a closed menu is not news", heard === 2);

report();
