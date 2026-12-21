/* The server's ears: which change of a base an open page hears about.
 *
 *     node tests/watch.test.ts
 *
 * The watcher reads the real disk, so the bases here are folders and the page
 * is a stand-in that writes down what it was sent. */
import "./machine-guard.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

import type { Held } from "../shell/serve/held.ts";
import { createWatch } from "../shell/serve/watch.ts";
import { ok, report, temporary } from "./harness.ts";

const held = (root: string, knowledge: string[]): Held =>
  ({ name: "notes", root, knowledge, open: true, near: [], absent: null });

/* A page listening to one base: what it was told, and a way to hang up. */
function page(watching: ReturnType<typeof createWatch>, name: string){
  const told: string[] = [];
  const closers: (() => void)[] = [];
  const response = { writeHead(){ return response; }, write(chunk: string){ told.push(chunk); return true; } };
  const request = { on(event: string, run: () => void){ if (event === "close") closers.push(run); return request; } };
  watching.listen(request as unknown as IncomingMessage, response as unknown as ServerResponse, [name]);
  return { changed: () => told.filter((c) => c.startsWith("data: changed")).length, close: () => closers.forEach((c) => c()) };
}

const quiet = (ms: number) => new Promise((done) => setTimeout(done, ms));
/* Until the page is told, or long enough that it will not be. */
async function toldWithin(listener: { changed(): number }, from: number, ms = 3000){
  for (let waited = 0; waited < ms; waited += 50){
    if (listener.changed() > from) return true;
    await quiet(50);
  }
  return false;
}

/* A path declared after the base was first watched is read like the rest:
   the watcher asks what the base declares now, not what it declared
   when it started. */
async function declaredLater(){
  const root = temporary("kbdd-watch-");
  mkdirSync(join(root, "kb")); mkdirSync(join(root, "later"));
  const watching = createWatch(true);
  watching.follow([held(root, ["kb"])]);
  const listener = page(watching, "notes");
  /* The disk reports the folders made above a moment late, and `kb` is
     news: what was said before the first write here is not counted. */
  await quiet(1000);
  const settled = listener.changed();

  writeFileSync(join(root, "later", "a.md"), "# A\n");
  await quiet(600);
  ok("a change outside the declared knowledge is not news", listener.changed() === settled,
     `${listener.changed()} after ${settled}`);

  /* The screen declares `later/`: the list is read again, and a base's held
     record is a new object. */
  watching.follow([held(root, ["kb", "later"])]);
  writeFileSync(join(root, "later", "b.md"), "# B\n");
  ok("a change under a path declared later reloads the page", await toldWithin(listener, settled));

  /* And taken back: what is no longer declared is no longer news. */
  watching.follow([held(root, ["kb"])]);
  await quiet(300);
  const after = listener.changed();
  writeFileSync(join(root, "later", "c.md"), "# C\n");
  await quiet(600);
  ok("and a path taken back out of the knowledge is quiet again", listener.changed() === after,
     `${listener.changed()} after ${after}`);

  /* A base held at another root under the same word is watched there. */
  const moved = temporary("kbdd-watch-moved-");
  mkdirSync(join(moved, "kb"));
  watching.follow([held(moved, ["kb"])]);
  await quiet(1000);
  const before = listener.changed();
  writeFileSync(join(moved, "kb", "d.md"), "# D\n");
  ok("a word that now names another folder is heard in that folder", await toldWithin(listener, before));

  listener.close();
  watching.follow([]);
}

/* The registry's word is the folder name of a registry given on the command
   line, which may hold any character: written into the script raw, a `"`
   would break it. The names are a string literal of the script, and no `<` in
   them can close the element. */
{
  const script = createWatch(true).live(['a"b', "</script><b>"]);
  const literal = /new EventSource\(("(?:[^"\\]|\\.)*")\)/.exec(script);
  let parsed: unknown = null;
  try { parsed = literal ? JSON.parse(literal[1]) : null; } catch { parsed = null; }
  ok("names go into the live-reload script as one string literal",
     parsed === "/events?bases=" + encodeURIComponent('a"b') + "," + encodeURIComponent("</script><b>"), script);
  ok("and cannot close the element", script.indexOf("</script>") === script.lastIndexOf("</script>"), script);
}

await declaredLater();
report();
