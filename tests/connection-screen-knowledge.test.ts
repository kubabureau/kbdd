/* Which base's knowledge is open, and where the walk inside it stands, without
 * a browser.
 *
 *     node tests/connection-screen-knowledge.test.ts
 *
 * A toggle, a walk from the project's root, a refusal said — and two rules: a
 * walk takes the answer to its last question only, and the panel closes when
 * its base has left the list. */
import "./machine-guard.ts";
import { createKnowledge } from "../templates/connection-screen/knowledge.ts";
import type { Inside } from "../templates/connection-screen/client.ts";
import { createRoster } from "../templates/connection-screen/roster.ts";
import { ok, report } from "./harness.ts";
import { base, line, roster, scripted, settle, words } from "./connection-screen-fake.ts";

const inside = (at: string, more: Partial<Inside> = {}): Inside => ({ at, parent: at ? "" : null, entries: [], ...more });

/* A screen's worth: a roster already loaded with `names`, and the panel over it. */
async function made(names = ["a", "b"]){
  const { client, asked } = scripted();
  const { heard, show } = line();
  const list = createRoster({ client, show, t: words });
  const loading = list.load();
  asked[0].resolve(roster(...names.map((n) => base(n))));
  await loading;
  asked.length = 0;
  const store = createKnowledge({ client, roster: list, show });
  return { store, list, asked, heard };
}

{
  const { store, asked } = await made();
  const opening = store.toggle("a");
  ok("a toggle opens the panel at once, before the walk answers",
     store.state().open === "a" && store.state().at === "" && store.state().walk === null);
  ok("and asks for the project's root", JSON.stringify(asked[0].what) === '{"inside":["a",""]}',
     JSON.stringify(asked[0].what));
  const root = inside("");
  asked[0].resolve(root);
  await opening;
  ok("the walk is the server's answer", store.state().walk === root);

  await store.toggle("a");
  ok("the same toggle closes it", store.state().open === null && store.state().at === null
     && store.state().walk === null);
  ok("and asks nothing", asked.length === 1, String(asked.length));
}

{
  const { store, asked } = await made();
  const one = store.toggle("a");
  asked[0].resolve(inside(""));
  await one;
  store.toggle("b");
  ok("another base's toggle opens that one from its root, with no walk yet",
     store.state().open === "b" && store.state().at === "" && store.state().walk === null);
  ok("and asks about it", JSON.stringify(asked[1].what) === '{"inside":["b",""]}');
}

{
  const { store, asked, heard } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside("", { error: "EACCES: docs" }));
  await opening;
  ok("a walk that answers with a refusal is drawn", store.state().walk?.error === "EACCES: docs");
  ok("and said as bad", heard.join() === "bad: EACCES: docs", heard.join());
}

{
  const { store, asked, heard } = await made();
  const opening = store.toggle("a");
  const root = inside("");
  asked[0].resolve(root);
  await opening;
  const stepping = store.step("docs");
  asked[1].reject(new Error("no base is called 'a'"));
  await stepping;
  ok("a failed step says why", heard.join() === "bad: no base is called 'a'", heard.join());
  ok("and leaves the walk where it was", store.state().walk === root);
}

/* The race: the answer asked last wins, not the answer arrived last. */
{
  const { store, asked } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside(""));
  await opening;
  const first = store.step("x");
  const second = store.step("y");
  asked[2].resolve(inside("y"));
  await second;
  asked[1].resolve(inside("x"));
  await first;
  ok("an older step answering late does not take the walk back", store.state().at === "y",
     String(store.state().at));
}

{
  const { store, asked, heard } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside(""));
  await opening;
  const first = store.step("x");
  const second = store.step("y");
  asked[1].reject(new Error("старое"));
  await first;
  asked[2].resolve(inside("y"));
  await second;
  ok("an older step failing late says nothing", heard.length === 0, heard.join());
}

{
  const { store, asked } = await made();
  const a = store.toggle("a");
  store.toggle("b");
  asked[0].resolve(inside("from-a"));
  await a;
  ok("a's walk arriving after b opened is not drawn under b",
     store.state().open === "b" && store.state().walk === null, JSON.stringify(store.state()));
}

{
  const { store, asked } = await made();
  const a = store.toggle("a");
  await store.toggle("a");
  asked[0].resolve(inside("late"));
  await a;
  ok("a walk arriving after its panel closed leaves it closed and empty",
     store.state().open === null && store.state().walk === null, JSON.stringify(store.state()));
}

/* The base that left. */
{
  const { store, list, asked } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside(""));
  await opening;
  const acting = list.act({ do: "disconnect", name: "a" });
  asked[1].resolve(roster(base("b")));
  await acting;
  ok("the panel closes when its base has left the list",
     store.state().open === null && store.state().walk === null && store.state().at === null,
     JSON.stringify(store.state()));
}

{
  const { store, list, asked } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside(""));
  await opening;
  const stepping = store.step("docs");
  const acting = list.act({ do: "disconnect", name: "a" });
  asked[2].resolve(roster(base("b")));
  await acting;
  asked[1].resolve(inside("docs"));
  await stepping;
  ok("and a walk of the base that left, answering after, does not open it again",
     store.state().open === null && store.state().walk === null, JSON.stringify(store.state()));
}

{
  const { store, list, asked } = await made();
  const opening = store.toggle("a");
  const root = inside("");
  asked[0].resolve(root);
  await opening;
  const acting = list.act({ do: "declare", name: "a", path: "docs" });
  asked[1].resolve(roster(base("a", { knowledge: ["docs"] }), base("b")));
  await acting;
  ok("a base still in the list keeps its panel and its walk",
     store.state().open === "a" && store.state().walk === root);
  ok("and declaring does not walk again", asked.length === 2, String(asked.length));
}

{
  const { store, list, asked } = await made();
  const opening = store.toggle("a");
  asked[0].resolve(inside(""));
  await opening;
  const acting = list.act({ do: "declare", name: "a", path: "docs" });
  asked[1].reject(new Error("refused"));
  await acting;
  ok("a refused declaration leaves the panel open", store.state().open === "a");
}

await settle();
report();
