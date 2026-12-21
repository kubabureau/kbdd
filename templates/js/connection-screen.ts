/* The entry of the connection screen, `/`: the server client, the
   stores, the root. What the screen is and why lives in
   templates/connection-screen/; this only wires. */
import { createClient } from "../connection-screen/client.ts";
import { createFolders } from "../connection-screen/folders.ts";
import { createKnowledge } from "../connection-screen/knowledge.ts";
import { createRoster } from "../connection-screen/roster.ts";
import { createStatusLine } from "../connection-screen/status-line.ts";
import { mountScreen } from "../connection-screen/screen.tsx";
import { frame } from "../page/frame.ts";
import { createLang, startingLang } from "../../core/words/index.ts";
import { PREF, keep, stored } from "./prefs.ts";


/* The language the screen opens in: the person's own choice, else the
   connections base's declaration, which the server wrote into `<html lang>`, by
   the one rule (`startingLang`). */
const LANG_KEY = PREF.lang("connections");
const lang = createLang(startingLang(stored(LANG_KEY), document.documentElement.lang));
/* The name in the bar is the server's text, written in the registry's language
   like the title; said again here, or a person who chose another language sees
   it above headings in theirs. Its first text node only: the count beside it
   is React's (`#sub`). */
const brand = frame("brand");
const named = brand.firstChild instanceof Text ? brand.firstChild
  : brand.insertBefore(document.createTextNode(""), brand.firstChild);
const retitle = () => {
  document.documentElement.lang = lang.lang();
  document.title = lang.t("connection_screen.bases");
  named.textContent = lang.t("connection_screen.bases");
};
retitle();
lang.subscribe(() => { retitle(); keep(LANG_KEY, lang.lang()); });

const status = createStatusLine();
/* Called as a plain function, never as a method of something else: `fetch`
   taken off `window` and called on another object throws. */
const client = createClient((url, init) => fetch(url, init), lang.t);
const roster = createRoster({ client, show: status.show, t: lang.t });
const knowledge = createKnowledge({ client, roster, show: status.show });
const folders = createFolders({ client, roster, show: status.show, interfaceLanguage: lang.lang });

mountScreen(frame("connection-screen"), { roster, knowledge, folders, status, lang,
                             frames: { sub: frame("sub"), nav: frame("nav"), tools: frame("tools") } });

/* The roster first, because it carries the home directory the walk is written
   against. Two requests racing would sometimes draw the first folder with the
   absolute path and then correct itself. And no walk when the roster could not
   be read: the reason is on the line, and a walk under it would say nothing. */
(async () => {
  if (await roster.load()) await folders.walk(null);
})();
