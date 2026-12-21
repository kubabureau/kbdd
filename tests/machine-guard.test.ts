/* No test run writes into the person's own machine place.
 *
 *     KBDD_HOME=tests-e2e/machine node tests/machine-guard.test.ts
 *
 * Each entry point imports `tests/machine-guard.ts` first, and a run without
 * `KBDD_HOME`, or with it on `~/.kbdd`, stops before anything is written. The
 * refusals are asked of real runs under a home folder made here, so that a
 * guard broken by a mutation writes into that folder and not into a real one.
 */
import "./machine-guard.ts";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ok, report, temporary } from "./harness.ts";

/* Every way a test run starts: each unit suite alone, the runner of all of
   them, and the machine script the browser fixtures begin with. */
const ENTRY_POINTS = [
  ...readdirSync(join(ROOT, "tests")).filter((name) => name.endsWith(".test.ts")).map((name) => `tests/${name}`),
  "tests/all.ts",
  "tests-e2e/make-machine.ts",
  "tests-e2e/global-setup.ts",
];

for (const file of ENTRY_POINTS){
  const first = readFileSync(join(ROOT, file), "utf8").split("\n").find((line) => line.startsWith("import "));
  ok(`${file} imports the guard before anything else`,
     first === `import "./machine-guard.ts";` || first === `import "../tests/machine-guard.ts";`, first);
}
ok("Playwright starts with the guard",
   readFileSync(join(ROOT, "playwright.config.ts"), "utf8").includes(`globalSetup: "./tests-e2e/global-setup.ts"`));

/* A run under a home of its own, with `KBDD_HOME` as given or not at all. A
   temp dir of its own too, which goes on exit: Playwright leaves a transform
   cache in its temp dir even when the run is refused. */
function run(args: string[], home: string, kbddHome: string | null){
  const own = temporary("guard-tmp-");
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, TMPDIR: own, TMP: own, TEMP: own };
  delete env.KBDD_HOME;
  if (kbddHome !== null) env.KBDD_HOME = kbddHome;
  const done = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", env });
  return { code: done.status, err: done.stderr, out: done.stdout };
}

/* A suite that connects bases, as it is run by hand. */
const SUITE = [join(ROOT, "tests/read-only.test.ts")];

{
  const home = temporary("guard-home-");
  const unset = run(SUITE, home, null);
  ok("a suite without KBDD_HOME is refused",
     unset.code === 2 && unset.err.includes("KBDD_HOME is not set"), JSON.stringify(unset));
  ok("and writes nothing into the home", readdirSync(home).length === 0, readdirSync(home).join(", "));
}

{
  const home = temporary("guard-home-");
  const real = run(SUITE, home, join(home, ".kbdd"));
  ok("a suite with KBDD_HOME on ~/.kbdd is refused",
     real.code === 2 && real.err.includes("your real registry"), JSON.stringify(real));
  ok("and writes nothing into the home", readdirSync(home).length === 0, readdirSync(home).join(", "));
}

{
  const home = temporary("guard-home-");
  mkdirSync(join(home, ".kbdd"));
  const elsewhere = temporary("guard-link-");
  symlinkSync(join(home, ".kbdd"), join(elsewhere, "machine"));
  const linked = run(SUITE, home, join(elsewhere, "machine"));
  ok("a link to ~/.kbdd is refused as ~/.kbdd",
     linked.code === 2 && linked.err.includes("your real registry"), JSON.stringify(linked));
  const inside = run(SUITE, home, join(home, ".kbdd", "inner"));
  ok("a place inside ~/.kbdd is refused",
     inside.code === 2 && inside.err.includes("your real registry"), JSON.stringify(inside));
  ok("and nothing is written into it", readdirSync(join(home, ".kbdd")).length === 0,
     readdirSync(join(home, ".kbdd")).join(", "));
}

/* `tests/all.ts` is held by its import above and not run here: with the guard
   broken it would run this suite again, which would run it again. */
{
  const home = temporary("guard-home-");
  const fixtures = run([join(ROOT, "tests-e2e/make-machine.ts")], home, join(home, ".kbdd"));
  ok("the fixtures' machine script is refused on ~/.kbdd",
     fixtures.code === 2 && fixtures.err.includes("your real registry"), JSON.stringify(fixtures));
  /* Playwright under a home of its own finds no browser, so a broken guard
     would fail too — but with another message, which is what is checked. */
  const browser = run([join(ROOT, "node_modules/@playwright/test/cli.js"), "test", "root.spec.ts"], home, null);
  ok("Playwright is refused without KBDD_HOME",
     browser.code !== 0 && (browser.err + browser.out).includes("KBDD_HOME is not set"), JSON.stringify(browser));
  ok("and nothing is written into the home", readdirSync(home).length === 0, readdirSync(home).join(", "));
}

report();
