/* The disk walk, the name in the field, connecting and creating — without a
 * browser.
 *
 *     node tests/connection-screen-folders.test.ts */
import "./machine-guard.ts";
import { createFolders } from "../templates/connection-screen/folders.ts";
import type { Folders } from "../templates/connection-screen/client.ts";
import { createRoster } from "../templates/connection-screen/roster.ts";
import { ok, report } from "./harness.ts";
import { base, line, roster, scripted, settle, words } from "./connection-screen-fake.ts";

const folder = (at: string, more: Partial<Folders> = {}): Folders => ({ at, parent: "/h", ceiling: "/h", home: "/h", named: null, entries: [], ...more });

function made(){
  const { client, asked } = scripted();
  const { heard, show } = line();
  const list = createRoster({ client, show, t: words });
  const shown = { language: "ru" as "ru" | "en" };
  const store = createFolders({ client, roster: list, show, interfaceLanguage: () => shown.language });
  return { store, list, asked, heard, shown };
}

{
  const { store, asked } = made();
  const walking = store.walk(null);
  ok("the first walk asks for no folder", JSON.stringify(asked[0].what) === '{"folders":null}');
  const here = folder("/h/My Project");
  asked[0].resolve(here);
  await walking;
  ok("the walk is the server's answer", store.state().found === here);
  ok("a folder that is no base offers its own name", store.state().name === "my-project",
     store.state().name);
}

{
  const { store, asked } = made();
  const walking = store.walk("/h/kbdd");
  asked[0].resolve(folder("/h/kbdd", { base: true, named: "tool" }));
  await walking;
  ok("a base offers the name it gives itself", store.state().name === "tool", store.state().name);
}

{
  const { store, asked, heard } = made();
  const walking = store.walk("/h/locked");
  asked[0].resolve(folder("/h/locked", { error: "EACCES: locked" }));
  await walking;
  ok("a walk answering with a refusal says it as bad", heard.join() === "bad: EACCES: locked", heard.join());
}

{
  const { store, asked, heard } = made();
  const first = store.walk(null);
  const here = folder("/h");
  asked[0].resolve(here);
  await first;
  const second = store.walk("/h/gone");
  asked[1].reject(new Error("ENOENT"));
  await second;
  ok("a failed walk says why", heard.join() === "bad: ENOENT", heard.join());
  ok("and stays where it was", store.state().found === here);
}

{
  const { store } = made();
  let told = 0;
  store.subscribe(() => { told++; });
  store.setName("left");
  ok("the name typed is held and heard", store.state().name === "left" && told === 1);
}

/* The race. */
{
  const { store, asked } = made();
  const a = store.walk("/h/a");
  const b = store.walk("/h/b");
  asked[1].resolve(folder("/h/b"));
  await b;
  asked[0].resolve(folder("/h/a"));
  await a;
  ok("an older walk answering late does not take the folder back", store.state().found?.at === "/h/b",
     String(store.state().found?.at));
  ok("nor the name", store.state().name === "b", store.state().name);
}

{
  const { store, asked, heard } = made();
  const a = store.walk("/h/a");
  const b = store.walk("/h/b");
  asked[0].reject(new Error("старое"));
  await a;
  asked[1].resolve(folder("/h/b"));
  await b;
  ok("an older walk failing late says nothing", heard.length === 0, heard.join());
}

/* Connecting and creating. */
for (const how of ["connect", "create"] as const){
  const { store, asked, heard } = made();
  const walking = store.walk("/h/aside");
  asked[0].resolve(folder("/h/aside"));
  await walking;
  store.setName("  side  ");
  const acting = store[how]();
  ok(`«${how}» sends the folder and the name, trimmed`,
     JSON.stringify(asked[1].what) === JSON.stringify({ act: how === "create"
       ? { do: how, path: "/h/aside", name: "side", language: "ru" }
       : { do: how, path: "/h/aside", name: "side", readOnly: false } }),
     JSON.stringify(asked[1].what));
  asked[1].resolve(roster(base("side")));
  await settle();
  ok(`and after «${how}» the same folder is walked again`,
     JSON.stringify(asked[2]?.what) === '{"folders":"/h/aside"}', JSON.stringify(asked[2]?.what));
  asked[2].resolve(folder("/h/aside", { base: true, named: "side" }));
  await acting;
  ok(`and «${how}» is said`, heard[0]?.startsWith("ok: "), heard.join());
}

/* Read-only is said with the connection, and only with it: a base made here is
   made to be written (ADR-0012). */
{
  const { store, asked } = made();
  const walking = store.walk("/h/shipped");
  asked[0].resolve(folder("/h/shipped", { base: true, named: "shipped" }));
  await walking;
  ok("a connection is writable unless the person says otherwise", store.state().readOnly === false);
  store.setReadOnly(true);
  ok("and the store holds what the person said", store.state().readOnly === true);
  void store.connect();
  ok("«connect» sends read-only when it was asked for",
     (asked[1].what.act as { readOnly?: boolean }).readOnly === true, JSON.stringify(asked[1].what));
  asked[1].reject(new Error("refused"));
  await settle();
  void store.create();
  ok("and «create» never sends it",
     !("readOnly" in (asked[2].what.act as object)), JSON.stringify(asked[2].what));
}

/* A base made after a switch declares the language the screen shows then. */
{
  const { store, asked, shown } = made();
  const walking = store.walk("/h/aside");
  asked[0].resolve(folder("/h/aside"));
  await walking;
  shown.language = "en";
  void store.create();
  ok("a base is created in the language the screen shows when it is made",
     (asked[1].what.act as { language?: string }).language === "en", JSON.stringify(asked[1].what));
}

/* A person who moved on while the server was connecting stays where they went:
   the walk after an action is asked where the walk stands now, not where the
   button was pressed. */
{
  const { store, asked } = made();
  const walking = store.walk("/h/aside");
  asked[0].resolve(folder("/h/aside"));
  await walking;
  const acting = store.connect();
  const away = store.walk("/h/elsewhere");
  asked[2].resolve(folder("/h/elsewhere"));
  await away;
  asked[1].resolve(roster(base("aside")));
  await settle();
  ok("a walk taken while connecting is where the walk after it goes",
     JSON.stringify(asked[3]?.what) === '{"folders":"/h/elsewhere"}', JSON.stringify(asked[3]?.what));
  asked[3]?.resolve(folder(asked[3].what.folders ?? "/h"));
  await acting;
  ok("and the screen stays there", store.state().found?.at === "/h/elsewhere", String(store.state().found?.at));
}

/* And a walk that failed is not where it stands: going again after an action
   would only say the same failure over the line that says the action worked. */
{
  const { store, asked, heard } = made();
  const walking = store.walk("/h/aside");
  asked[0].resolve(folder("/h/aside"));
  await walking;
  const gone = store.walk("/h/gone");
  asked[1].reject(new Error("ENOENT"));
  await gone;
  const acting = store.connect();
  asked[2].resolve(roster(base("aside")));
  await settle();
  ok("after a failed walk the walk after an action goes where the screen stands",
     JSON.stringify(asked[3]?.what) === '{"folders":"/h/aside"}', JSON.stringify(asked[3]?.what));
  asked[3]?.resolve(folder("/h/aside"));
  await acting;
  ok("and says nothing bad", !heard.slice(1).some((h) => h.startsWith("bad")), heard.join(" | "));
}

{
  const { store, asked } = made();
  const walking = store.walk("/h/plain");
  asked[0].resolve(folder("/h/plain"));
  await walking;
  const acting = store.connect();
  asked[1].reject(new Error("folder is not a base"));
  await acting;
  ok("a refused connection walks nowhere", asked.length === 2, String(asked.length));
}

{
  const { store, asked } = made();
  await store.connect();
  ok("before the first walk answered there is nothing to connect, and nothing is sent",
     asked.length === 0, String(asked.length));
}

report();
