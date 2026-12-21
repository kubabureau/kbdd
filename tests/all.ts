/* Every unit suite, in one run.
 *
 *     node tests/all.ts
 *
 * The list is the directory, not a constant: a suite added here is run here,
 * and there is no second place to remember. Every suite runs even after one
 * fails - a run that stops at the first failure hides how much is broken, and
 * the summary at the end is the thing to read rather than the last line.
 */
import "./machine-guard.ts";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = new URL(".", import.meta.url).pathname;
const suites = readdirSync(DIR).filter((name) => name.endsWith(".test.ts")).sort();
const failed = [];

/* A clean machine before each suite, because a suite may connect a base to it.
   `connect()` writes into the registry the tests own, and one of them registers
   a folder that is deliberately not a base — which is the case it is about. Left
   standing, the next suite's server refuses to start over somebody else's
   fixture, and the failure names a temporary directory nobody recognises.

   This runner alone cannot hold the rule: a suite run by hand after another one
   walks past it, and meets a base the other connected and deleted. So a suite
   puts the machine back itself — the harness restores the registry on exit —
   and `machineChanged` below fails one that does not. The clean machine before
   each suite stays, for a suite killed before it could clean up. */
const MACHINE = join(DIR, "../tests-e2e/make-machine.ts");
const MACHINE_DIR = join(DIR, "../tests-e2e/machine");

/* Every file of the test machine and a digest of what is in it. */
function machine(){
  const out: Record<string, string> = {};
  const walk = (dir: string, rel: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })){
      const at = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), at);
      else out[at] = createHash("sha1").update(readFileSync(join(dir, entry.name))).digest("hex");
    }
  };
  if (existsSync(MACHINE_DIR)) walk(MACHINE_DIR, "");
  return out;
}

/* What a suite changed in the machine it shares with every other suite: files
   added, removed or rewritten. Empty is the only answer that passes. */
function machineChanged(before: Record<string, string>, after: Record<string, string>){
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    .filter((file) => before[file] !== after[file]);
}

/* A temporary directory of its own for each suite, and anything left in it is
   that suite's failure. Manual cleanup leaks, and a leak nobody sees comes
   back; a check that fails the suite on a leftover folder is what keeps it
   clean. Counting the shared temp dir before and after would race with anything
   else running there, the commit hook included; a directory nobody else knows
   about cannot be written to by anybody else.

   `TMP` and `TEMP` beside `TMPDIR` because `os.tmpdir()` reads the first on
   POSIX and the other two on Windows; it costs nothing to be right on both. */
function inOwnTemp(name: string){
  const own = mkdtempSync(join(tmpdir(), "kbdd-suite-"));
  try {
    const run = spawnSync(process.execPath, [join(DIR, name)], {
      stdio: "inherit",
      env: { ...process.env, TMPDIR: own, TMP: own, TEMP: own },
    });
    const left = readdirSync(own);
    if (left.length)
      process.stdout.write(`LEFT  ${left.length} thing(s) in its temp dir: `
                           + `${left.slice(0, 5).join(", ")}${left.length > 5 ? ", …" : ""}\n`);
    return run.status === 0 && !left.length;
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
}

for (const name of suites){
  process.stdout.write(`\n===== ${name} =====\n`);
  spawnSync(process.execPath, [MACHINE], { stdio: "ignore" });
  const before = machine();
  const green = inOwnTemp(name);
  const changed = machineChanged(before, machine());
  if (changed.length)
    process.stdout.write(`LEFT  the test machine changed: ${changed.join(", ")}\n`);
  if (!green || changed.length) failed.push(name);
}

process.stdout.write(`\n===== ${suites.length} suite(s) =====\n`);
process.stdout.write(failed.length ? `FAILED: ${failed.join(", ")}\n` : "all green\n");
process.exit(failed.length ? 1 : 0);
