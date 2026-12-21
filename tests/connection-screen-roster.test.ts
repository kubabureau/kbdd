/* What is connected, without a browser.
 *
 *     node tests/connection-screen-roster.test.ts
 *
 * The list is the server's answer and is replaced by it whole after every
 * action; a refusal changes nothing and is said as the server said it. */
import "./machine-guard.ts";
import type { Act } from "../templates/connection-screen/client.ts";
import { createRoster } from "../templates/connection-screen/roster.ts";
import { ok, report } from "./harness.ts";
import { base, line, roster, scripted, settle, words } from "./connection-screen-fake.ts";
import { createLang } from "../core/words/index.ts";

{
  const { client, asked } = scripted();
  const { heard, show } = line();
  const store = createRoster({ client, show, t: words });
  ok("nothing is known before the roster arrives", store.state() === null);
  const loading = store.load();
  const answer = roster(base("left"));
  asked[0].resolve(answer);
  ok("load answers true when the roster came", (await loading) === true);
  ok("and holds it", store.state() === answer);
  ok("and says nothing", heard.length === 0, heard.join());
}

{
  const { client, asked } = scripted();
  const { heard, show } = line();
  const store = createRoster({ client, show, t: words });
  const loading = store.load();
  asked[0].reject(new Error("нет связи"));
  ok("load answers false when the roster could not be read", (await loading) === false);
  ok("and says why, as bad", heard.join() === "bad: нет связи", heard.join());
  ok("and knows nothing still", store.state() === null);
}

const PHRASES = {
  create: "База создана и подключена.",
  connect: "База подключена.",
  disconnect: "База убрана из реестра. Файлы на месте.",
  declare: "Объявлено. Инструмент читает этот путь как заметки.",
  undeclare: "Путь больше не знание. Файлы на месте.",
  open: "Готово.",
  close: "Готово.",
};
/* Each action as the screen says it, whole: a cast would let a field the type
   asks for go missing here and nowhere else. */
const saying = (what: Act["do"]): Act => {
  switch (what){
    case "create": return { do: what, name: "left", path: "x", language: "ru" };
    case "connect": return { do: what, name: "left", path: "x", readOnly: false };
    case "declare": case "undeclare": return { do: what, name: "left", path: "x" };
    case "open": case "close": case "disconnect": return { do: what, name: "left" };
  }
};
for (const [what, phrase] of Object.entries(PHRASES) as [Act["do"], string][]){
  const { client, asked } = scripted();
  const { heard, show } = line();
  const store = createRoster({ client, show, t: words });
  let told = 0;
  store.subscribe(() => { told++; });
  const acting = store.act(saying(what));
  ok(`«${what}» is sent as it was said`, asked[0].what.act?.do === what);
  const answer = roster(base("left", { open: what !== "close" }));
  asked[0].resolve(answer);
  ok(`«${what}» answers true`, (await acting) === true);
  ok(`«${what}» takes the server's list whole`, store.state() === answer);
  ok(`«${what}» is heard`, told === 1, String(told));
  ok(`«${what}» says «${phrase}»`, heard.join() === `ok: ${phrase}`, heard.join());
}

{
  const { client, asked } = scripted();
  const { heard, show } = line();
  const store = createRoster({ client, show, t: words });
  const loading = store.load();
  asked[0].resolve(roster(base("left")));
  await loading;
  const before = store.state();
  const acting = store.act({ do: "connect", path: "/h/plain", name: "plain", readOnly: false });
  asked[1].reject(new Error("folder is not a base"));
  ok("a refused action answers false", (await acting) === false);
  ok("and leaves the list as it was", store.state() === before);
  ok("and says the server's reason as bad", heard.join() === "bad: folder is not a base", heard.join());
  await settle();
}

/* The phrase follows the language the screen speaks now, asked at the moment of
   saying: a switch between the click and the answer is heard in the answer. */
{
  const { client, asked } = scripted();
  const { heard, show } = line();
  const lang = createLang("en");
  const store = createRoster({ client, show, t: lang.t });
  const acting = store.act({ do: "connect", path: "/h/aside", name: "aside", readOnly: false });
  lang.set("ru");
  asked[0].resolve(roster(base("aside")));
  await acting;
  ok("the phrase is said in the language of the moment it is said", heard.join() === "ok: База подключена.", heard.join());
  const again = store.act({ do: "close", name: "aside" });
  lang.set("en");
  asked[1].resolve(roster(base("aside", { open: false })));
  await again;
  ok("and in English after a switch back", heard[1] === "ok: Done.", heard.join());
}

report();
