/* JSON-RPC 2.0 over a pipe, which is all the MCP stdio transport is.
 *
 *     node tests/rpc.test.ts
 *
 * Written by hand rather than taken from the SDK, and this file is the reason
 * that is affordable: the surface is `initialize`, `tools/list`, `tools/call`
 * and a notification, and every rule of the framing fits in one suite. The SDK
 * brings express, hono, jose and fourteen more for transports this server does
 * not have (ADR-0014).
 *
 * The transport's own rule, from the specification: messages are delimited by
 * newlines and must not contain embedded ones.
 */
import "./machine-guard.ts";
import { PassThrough } from "node:stream";

import { answer, pump } from "../shell/rpc.ts";
import type { Methods } from "../shell/rpc.ts";
import { ok, report } from "./harness.ts";

const METHODS: Methods = {
  echo: (params) => ({ said: (params as { what?: string } | undefined)?.what ?? null }),
  boom: () => { throw new Error("это не работает"); },
  picky: () => { throw Object.assign(new Error("не тот аргумент"), { code: -32602 }); },
  noted: () => "и молчим",
};

/* An answer as these checks read it: either half, by its field. A notification's
   answer is null, and the checks that send one compare with null first. */
interface Answer {
  jsonrpc: string;
  id: unknown;
  result: { said?: unknown };
  error: { code: number; message: string };
}
const said = async (message: unknown) => (await answer(message, METHODS)) as unknown as Answer;

async function answering(){
  const one = await said({ jsonrpc: "2.0", id: 7, method: "echo", params: { what: "да" } });
  ok("a request is answered under the id it came with",
     one.id === 7 && one.jsonrpc === "2.0" && one.result.said === "да", JSON.stringify(one));

  ok("a notification is not answered at all",
     (await said({ jsonrpc: "2.0", method: "noted" })) === null);
  /* Not even when it fails. A notification has no id to answer under, and a
     response to one is a message the client cannot place. */
  ok("and a notification that throws is still not answered",
     (await said({ jsonrpc: "2.0", method: "boom" })) === null);
  ok("nor is a notification to a method nobody has",
     (await said({ jsonrpc: "2.0", method: "нет-такого" })) === null);

  const missing = await said({ jsonrpc: "2.0", id: 1, method: "нет-такого" });
  ok("a method nobody has is -32601, and says which",
     missing.error.code === -32601 && missing.error.message.includes("нет-такого"),
     JSON.stringify(missing));
  /* The table is a plain object, so it answers for what every object inherits:
     `toString` would come back a success reading "[object Undefined]",
     `constructor` an empty object, and `__proto__` an internal error. */
  for (const name of ["toString", "constructor", "hasOwnProperty", "__proto__"]){
    const inherited = await said({ jsonrpc: "2.0", id: 3, method: name });
    ok(`and so is ${name}, which the table only inherits`,
       inherited.error?.code === -32601, JSON.stringify(inherited));
  }

  const thrown = await said({ jsonrpc: "2.0", id: 2, method: "boom" });
  ok("a handler that throws is -32603, carrying what it said",
     thrown.error.code === -32603 && thrown.error.message.includes("это не работает"),
     JSON.stringify(thrown));

  const coded = await said({ jsonrpc: "2.0", id: 3, method: "picky" });
  ok("and an error that names its own code keeps it",
     coded.error.code === -32602, JSON.stringify(coded));

  for (const [name, message] of [["not an object", "просто строка"],
                                 ["the wrong version", { jsonrpc: "1.0", id: 4, method: "echo" }],
                                 ["no method at all", { jsonrpc: "2.0", id: 5 }]]){
    const bad = await said(message);
    ok(`rejects: ${name} is -32600`, bad.error.code === -32600, JSON.stringify(bad));
  }
  ok("and a request that is not one is still answered under its id",
     (await said({ jsonrpc: "2.0", id: 5 })).id === 5);
}

/* The framing, which is the whole of the transport. */
function pumped(){
  const input = new PassThrough();
  const output = new PassThrough();
  const lines: string[] = [];
  output.on("data", (chunk) => lines.push(...String(chunk).split("\n").filter(Boolean)));
  pump(input, output, (message) => answer(message, METHODS));
  return { input, output, lines };
}

const settle = () => new Promise((done) => setTimeout(done, 20));

async function framing(){
  let { input, lines } = pumped();
  input.write('{"jsonrpc":"2.0","id":1,"method":"echo","params":{"what":"раз"}}\n');
  await settle();
  ok("a line in is a line out", lines.length === 1 && JSON.parse(lines[0]).result.said === "раз",
     JSON.stringify(lines));

  ({ input, lines } = pumped());
  input.write('{"jsonrpc":"2.0","id":1,"method":"echo","params":{"what":"a"}}\n'
              + '{"jsonrpc":"2.0","id":2,"method":"echo","params":{"what":"b"}}\n');
  await settle();
  ok("two messages in one chunk are both answered, in the order they came",
     lines.length === 2 && JSON.parse(lines[0]).id === 1 && JSON.parse(lines[1]).id === 2,
     JSON.stringify(lines));

  ({ input, lines } = pumped());
  input.write('{"jsonrpc":"2.0","id":9,"meth');
  await settle();
  ok("half a message is not a message yet", lines.length === 0, JSON.stringify(lines));
  input.write('od":"echo","params":{"what":"целое"}}\n');
  await settle();
  ok("and is answered once the rest of it arrives",
     lines.length === 1 && JSON.parse(lines[0]).result.said === "целое", JSON.stringify(lines));

  ({ input, lines } = pumped());
  input.write("не json\n");
  await settle();
  const broken = JSON.parse(lines[0]);
  ok("a line that is not JSON is -32700, under a null id",
     broken.error.code === -32700 && broken.id === null, JSON.stringify(broken));

  ({ input, lines } = pumped());
  input.write("\n   \n");
  await settle();
  ok("an empty line is not a message and is answered with nothing",
     lines.length === 0, JSON.stringify(lines));

  /* The transport's own rule: a message must not contain an embedded newline.
     `JSON.stringify` escapes them, and this is the test that says so out loud —
     one raw newline in an answer and every message after it is misread. */
  ({ input, lines } = pumped());
  input.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "echo",
                               params: { what: "две\nстроки" } }) + "\n");
  await settle();
  ok("an answer holding a newline is still one line",
     lines.length === 1 && JSON.parse(lines[0]).result.said === "две\nстроки",
     JSON.stringify(lines));

  /* The handler the MCP shell hands in does not throw, but the pump must not
     depend on it: one handler that throws would reject the queue, and every
     message after it would be dropped without a word. */
  const output = new PassThrough();
  const out: string[] = [];
  output.on("data", (chunk) => out.push(...String(chunk).split("\n").filter(Boolean)));
  const thrower = new PassThrough();
  pump(thrower, output, (message) => {
    if ((message as { method?: string }).method === "crash") throw new Error("handler fell over");
    return answer(message, METHODS);
  });
  thrower.write('{"jsonrpc":"2.0","id":1,"method":"crash"}\n'
                + '{"jsonrpc":"2.0","method":"crash"}\n'
                + '{"jsonrpc":"2.0","id":2,"method":"echo","params":{"what":"дальше"}}\n');
  await settle();
  const first = out[0] ? JSON.parse(out[0]) : null;
  ok("a handler that throws is answered as an internal error under the request's id",
     first?.id === 1 && first?.error.code === -32603 && first?.error.message === "handler fell over", JSON.stringify(out));
  ok("a notification whose handler throws is answered with nothing, as ever",
     out.length === 2, JSON.stringify(out));
  ok("and the messages after it are still answered",
     JSON.parse(out.at(-1) ?? "{}").result?.said === "дальше", JSON.stringify(out));
}

await answering();
await framing();
report();
