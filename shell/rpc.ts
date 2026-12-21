/* JSON-RPC 2.0 over a pipe, which is the whole of the MCP stdio transport.
 *
 * Written by hand rather than taken from `@modelcontextprotocol/sdk`, whose
 * seventeen direct dependencies — express, hono, cors, jose, ajv, zod and the
 * rest — exist for HTTP transports and OAuth this server does not have. It
 * speaks over a pipe to a process on the same machine, and the installed
 * package promises one dependency (ADR-0014).
 *
 * Two things live here and nothing else: what a message is answered with, and
 * how messages are cut out of a stream. Neither knows a base exists. That split
 * is what lets the framing be tested without a base and the tools be
 * tested without a pipe.
 *
 * The transport's own rule, from the specification: messages are delimited by
 * newlines and must not contain embedded ones. `JSON.stringify` escapes them,
 * and one raw newline in an answer would misalign every message after it.
 */

/* The codes the specification uses, named so the call sites read as sentences. */
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const NO_SUCH_METHOD = -32601;
const INTERNAL_ERROR = -32603;

type Id = string | number | null;

export interface Request { jsonrpc: "2.0"; id?: Id; method: string; params?: unknown }
export interface Success { jsonrpc: "2.0"; id: Id; result: unknown }
export interface Fault { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } }
export type Response = Success | Fault;

/* What a method gets is whatever the client sent as `params`, unread: checking
   it is the method's business, because only the method knows what it needs. */
export type Methods = Record<string, (params: unknown) => unknown>;

const fault = (id: Id | undefined, code: number, message: string, data?: unknown): Fault =>
  ({ jsonrpc: "2.0", id: id ?? null, error: data ? { code, message, data } : { code, message } });

/* A message with no `id` is a notification, and a notification is never
   answered — not when it succeeds, not when it fails, not when nobody has the
   method. There is no id to answer under, and a response the client cannot
   place is worse than silence. */
const isNotification = (message: Request) => message.id === undefined || message.id === null;

const isRequest = (message: unknown): message is Request =>
  !!message && typeof message === "object" && !Array.isArray(message)
  && (message as Request).jsonrpc === "2.0" && typeof (message as Request).method === "string";

export async function answer(message: unknown, methods: Methods): Promise<Response | null> {
  if (!isRequest(message))
    return fault(message && typeof message === "object" ? (message as { id?: Id }).id : null,
                 INVALID_REQUEST, "not a JSON-RPC 2.0 request");

  /* Own names only: the table is a plain object, and a lookup by any name finds
     what every object inherits — `toString` answered as a method. */
  const run = Object.hasOwn(methods, message.method) ? methods[message.method] : undefined;
  if (!run)
    return isNotification(message) ? null
      : fault(message.id, NO_SUCH_METHOD, `no such method: ${message.method}`);

  try {
    const result = await run(message.params);
    // Not a notification, so the id is there: `isNotification` is the check.
    return isNotification(message) ? null : { jsonrpc: "2.0", id: message.id!, result };
  } catch (err){
    if (isNotification(message)) return null;
    /* An error that names its own code is answering for itself — a bad argument
       is the caller's fault and says so. Anything else is the server's. */
    const thrown = err as { code?: unknown; message?: unknown } | null | undefined;
    const code = thrown?.code;
    return fault(message.id, Number.isInteger(code) ? code as number : INTERNAL_ERROR,
                 String(thrown?.message || err));
  }
}

/* The two ends of the pipe, as little of a stream as is used: a test hands in
   a pair of its own rather than a process. */
interface Input {
  setEncoding?(encoding: "utf8"): unknown;
  on(event: "data", listener: (chunk: string) => void): unknown;
}
interface Output { write(text: string): unknown }
type Handle = (message: unknown) => Promise<Response | null | undefined> | Response | null | undefined;

/* A handler that throws is answered as the server's fault, as `answer` answers a
   method that throws. Let through, the rejection would stop the queue and drop
   every message after it without a word. */
async function handled(handle: Handle, message: unknown): Promise<Response | null | undefined> {
  try {
    return await handle(message);
  } catch (err){
    if (isRequest(message) && isNotification(message)) return null;
    const id = message && typeof message === "object" ? (message as { id?: Id }).id : null;
    return fault(id, INTERNAL_ERROR, String((err as { message?: unknown } | null)?.message || err));
  }
}

/* Lines in, lines out.
 *
 * Answers are written in the order the messages arrived. The specification
 * allows them in any order, but a queue costs one promise and takes away a
 * whole class of question about what happened first. */
export function pump(input: Input, output: Output, handle: Handle): () => Promise<void> {
  let rest = "";
  let queue = Promise.resolve();
  input.setEncoding?.("utf8");
  input.on("data", (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines){
      if (!line.trim()) continue;
      queue = queue.then(async () => {
        let message: unknown;
        try { message = JSON.parse(line); }
        catch { output.write(JSON.stringify(fault(null, PARSE_ERROR, "not JSON")) + "\n"); return; }
        const said = await handled(handle, message);
        if (said !== null && said !== undefined) output.write(JSON.stringify(said) + "\n");
      });
    }
  });
  return () => queue;
}
