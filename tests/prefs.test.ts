/* What the page keeps in this browser, and the one line every template reads
 * before its bundle.
 *
 *     node tests/prefs.test.ts
 *
 * The theme is set by a line in each template's <head>, before any script, so a
 * dark page does not flash light first. That line cannot import the key,
 * so this holds it to the one the bundle writes. */
import "./machine-guard.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PREF } from "../templates/js/prefs.ts";
import { ROOT, ok, report } from "./harness.ts";

for (const page of ["base.html", "connection-screen.html"]){
  const text = readFileSync(join(ROOT, "templates", page), "utf8");
  const head = text.slice(0, text.indexOf("</head>"));
  ok(`${page} sets the kept theme in its head`, head.includes(`localStorage.getItem("${PREF.theme}")`), head);
}

/* One scheme: `kbdd:<what>[:<which>]`. */
const keys = [PREF.lang("x"), PREF.textSize, PREF.place(), PREF.place("x"), PREF.theme,
              PREF.layout("x"), PREF.snapshotLayout("x")];
ok("every key is kbdd:<what>[:<which>]", keys.every((k) => /^kbdd:[a-z-]+(:[^:]+)?$/.test(k)), JSON.stringify(keys));
ok("and no two kinds share a key", new Set(keys).size === keys.length, JSON.stringify(keys));

report();
