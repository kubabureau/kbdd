/* Stops a test run that would write into the person's own machine place.
 *
 *     import "./machine-guard.ts";     // the first import of every test entry point
 *
 * The tests write into the machine place: `connect` adds bases to its registry.
 * `shell/paths.ts` takes that place from `KBDD_HOME` and falls back to
 * `~/.kbdd`, the person's real one. `npm test` sets `KBDD_HOME`, but a suite
 * run by hand — `node tests/read-only.test.ts`, to prove a mutation — does not,
 * and would connect its temporary bases into the real registry. A line in
 * the docs does not stop that, so the run itself refuses.
 *
 * It acts on import, which no other module here may do, because the import
 * is the one thing a test file cannot skip: a call is easy to forget, and an
 * import that comes first runs before any other module of the test is
 * evaluated. `tests/machine-guard.test.ts` holds that every entry point
 * imports it first, and that the refusal comes before anything is written.
 */
import { homedir, userInfo } from "node:os";
import { join, resolve, sep } from "node:path";
import { canonical } from "../shell/paths.ts";

/* Why this run may not go on, or null when it may.
 *
 * Two homes, because `homedir()` reads `HOME` and a changed `HOME` does not
 * move the person's real registry: the account's own home directory is asked
 * as well. Compared as real paths, so a link or another spelling of the same
 * folder does not slip past. A place inside `~/.kbdd` is refused too: it is
 * the person's versioned registry folder all the same. */
function machineRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  const home = env.KBDD_HOME;
  if (!home)
    return "KBDD_HOME is not set, so the tests would write into ~/.kbdd, your real registry. "
      + "Run them through npm, or name the tests' machine: "
      + "KBDD_HOME=tests-e2e/machine node tests/<suite>.test.ts";
  const at = canonical(resolve(home));
  for (const real of new Set([homedir(), userInfo().homedir].map((h) => canonical(join(h, ".kbdd")))))
    if (at === real || at.startsWith(real + sep))
      return `KBDD_HOME is ${home}, which is ${real}, your real registry. `
        + "Point it at the tests' machine: KBDD_HOME=tests-e2e/machine";
  return null;
}

const refused = machineRefusal();
if (refused){
  process.stderr.write(`refused: ${refused}\n`);
  process.exit(2);
}
