/* How the connection screen asks the server, without a browser.
 *
 *     node tests/connection-screen-client.test.ts
 *
 * The URLs and the bodies are the server's contract with the screen; the
 * refusal is read back as the server's own text, because the reason is what the
 * person needs to see. */
import "./machine-guard.ts";
import { sayer } from "../core/words/index.ts";
import { createClient, reason } from "../templates/connection-screen/client.ts";
import { ok, report } from "./harness.ts";

const calls: { url: string; init?: RequestInit }[] = [];
let next: Response;
/* As much of a Response as the client reads. */
const answer = (body: unknown, { ok: good = true, status = 200, text = "" } = {}) =>
  ({ ok: good, status, json: async () => body, text: async () => text }) as unknown as Response;
const headers = (at: number) => calls[at].init?.headers as Record<string, string>;
const client = createClient(async (url, init) => { calls.push({ url, init }); return next; }, sayer("ru"));

next = answer({ bases: [] });
const got = await client.roster();
ok("the roster is a GET of /bases", calls[0].url === "/bases" && !calls[0].init, JSON.stringify(calls[0]));
ok("and its answer is handed back as it came", got.bases.length === 0);

next = answer({ bases: [] });
await client.act({ do: "connect", path: "/h/aside", name: "aside", readOnly: false });
ok("an action is a POST of /bases", calls[1].url === "/bases" && calls[1].init?.method === "POST");
ok("with JSON said as JSON", headers(1)["content-type"] === "application/json"
   && calls[1].init?.body === JSON.stringify({ do: "connect", path: "/h/aside", name: "aside", readOnly: false }));

next = answer({});
await client.folders(null);
ok("the first walk asks for no folder", calls[2].url === "/folders?at=", calls[2].url);
await client.folders("/h/a b");
ok("a folder is encoded into the address", calls[3].url === "/folders?at=%2Fh%2Fa%20b", calls[3].url);
await client.inside("my base", "docs/a b");
ok("the walk inside names the base and the place, encoded",
   calls[4].url === "/inside?base=my%20base&at=docs%2Fa%20b", calls[4].url);

next = answer(null, { ok: false, status: 400, text: "folder is not a base" });
let refused: Error | null = null;
try { await client.act({ do: "connect", path: "/h/plain", name: "plain", readOnly: false }); } catch (err){ refused = err as Error; }
ok("a refusal is an error carrying the server's text", refused?.message === "folder is not a base",
   String(refused?.message));

next = answer(null, { ok: false, status: 500, text: "" });
refused = null;
try { await client.roster(); } catch (err){ refused = err as Error; }
ok("a refusal with nothing said names the status", refused?.message === "сервер ответил 500",
   String(refused?.message));

const english = createClient(async () => next, sayer("en"));
refused = null;
try { await english.roster(); } catch (err){ refused = err as Error; }
ok("and says it in the language the screen speaks", refused?.message === "the server answered 500",
   String(refused?.message));

ok("a reason is an error's message", reason(new Error("нет")) === "нет");
ok("and anything else as text", reason("так") === "так");

report();
