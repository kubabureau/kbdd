/* The unit tests' harness: the smallest thing that can say what failed.
 *
 * One line per check, the name is a sentence, and the run ends with what
 * failed rather than with a count. A test framework would add a dependency, a vocabulary and a reporter,
 * and take away the property that a suite is a file you can read top to bottom.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const FAILS: string[] = [];

/* `detail` is whatever the check has to show, printed as it prints. */
export function ok(name: string, cond: unknown, detail: unknown = ""){
  process.stdout.write((cond ? "PASS  " : "FAIL  ") + name
    + (!cond && detail ? `  -> ${detail}` : "") + "\n");
  if (!cond) FAILS.push(name);
}

/* A rule is only a rule if breaking it is refused, so most checks here are
   refusals. `expect` is a fragment of the message: the wording is part of what
   the person gets, and an error that names nothing is barely better than none. */
export function rejects(name: string, run: () => unknown, expect: string){
  try {
    run();
  } catch (err){
    const message = (err as Error).message;
    ok(name, String(message).includes(expect), `message was: ${message}`);
    return;
  }
  ok(name, false, "accepted");
}

/* A temporary directory that goes when the process does.
 *
 * A suite that makes its own with `mkdtempSync` and removes it by hand leaks:
 * the cleanup is forgotten on some path, and nobody counts the folders.
 * `tests/all.ts` fails a suite that leaves anything in its temp dir; this is
 * the way not to. Removed on `exit` rather than in `report()`, so that a suite
 * which throws halfway still takes its folders with it — the run that crashes
 * is the one most likely to be repeated in a loop. */
const TEMPORARY: string[] = [];
process.on("exit", () => {
  for (const dir of TEMPORARY) rmSync(dir, { recursive: true, force: true });
});
export function temporary(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  TEMPORARY.push(dir);
  return dir;
}

/* A port nothing holds at this moment, for a server a suite starts.
 *
 * Asked of the system, not written in the suite: a port named by number is free
 * only until another server takes it, a `kbdd serve` left running or a second
 * run of the suites, and then the suite fails on a machine where nothing is
 * broken. `serve --port 0` is refused (the line it prints must say where it
 * answers), so the port is found here and handed over by number. Between the
 * probe's close and the server's start another process may take it; that is a
 * moment, where a fixed number is for ever. */
export function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

/* `never`, and a declaration rather than an arrow, so the compiler reads a call
   as the end of the run: a suite that reports from inside a `catch` has not
   fallen through to the checks below it. */
export function report(): never {
  process.stdout.write(`\nFAILED: ${FAILS.length ? JSON.stringify(FAILS) : "none"}\n`);
  process.exit(FAILS.length ? 1 : 0);
}

export const ROOT = new URL("../", import.meta.url).pathname;

/* What a child that exited non-zero left behind, as `execFileSync` throws it. */
export const childFailure = (err: unknown) =>
  err as { stdout?: string; stderr?: string; status: number | null };

/* The registry of the machine the tests share, and what it said when this suite
 * started. Put back when the process exits, whatever changed it: `connect`
 * below, the MCP shell's own `connect`, a child process started by the suite.
 * A suite that leaves its bases connected breaks the next one run by hand after
 * it — `serve` refuses a folder the suite before connected and deleted — and
 * rebuilding the machine between suites, as `tests/all.ts` does, only hides
 * that. So `tests/all.ts` fails a suite that leaves the machine changed; this
 * is the way not to. On `exit`, like `temporary`, so a suite that throws
 * halfway puts it back too. */
const REGISTRY = process.env.KBDD_HOME
  ? join(resolve(process.env.KBDD_HOME), "connections/.kbdd/data/base.yaml")
  : null;
const FOUND = REGISTRY && existsSync(REGISTRY) ? readFileSync(REGISTRY, "utf8") : null;
process.on("exit", () => {
  if (REGISTRY && FOUND !== null && readFileSync(REGISTRY, "utf8") !== FOUND)
    writeFileSync(REGISTRY, FOUND, "utf8");
});

/* Connect a base under a name, for the length of this run.
 *
 * A project names its neighbours and the registry answers for them (ADR-0007),
 * so a test that wants a neighbour has to connect one — the same act a person
 * performs on the connection screen. It writes into the machine the tests own,
 * `KBDD_HOME=tests-e2e/machine`, which is generated beside the fixtures and
 * never the person's: reading theirs would make every test depend on what
 * happens to be plugged in here.
 *
 * Appended rather than held in memory because `connected()` reads the file on
 * every call, which is what lets a test connect something made a moment ago.
 * «For the length of this run» is kept by the restore above. */
export function connect(name: string, root: string): string {
  if (!REGISTRY) throw new Error("KBDD_HOME is not set: run through npm, or the tests "
                                 + "would read the machine's own registry");
  const at = REGISTRY;
  const was = readFileSync(at, "utf8");
  const line = `  ${name}: ${resolve(root)}`;
  writeFileSync(at, was.includes(`\n  ${name}: `)
    ? was.replace(new RegExp(`\n  ${name}: .*`), `\n${line}`)
    : `${was.trimEnd()}\n${line}\n`, "utf8");
  return root;
}
