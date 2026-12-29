import { defineConfig, devices } from "@playwright/test";

/* The artefacts are opened over file://, exactly the way a person opens them:
   double click, no server, no network.

   Nothing is started here. serve.spec.ts starts its own, one per worker, because
   the served base is a mode the tool ships and a test of it has to run
   against the thing rather than against a copy of it. */
export default defineConfig({
  testDir: "./tests-e2e",
  /* A spec spawns the command, and the command writes the registry of the
     machine place `KBDD_HOME` names, or the person's own without it. */
  globalSetup: "./tests-e2e/global-setup.ts",
  fullyParallel: true,
  /* No `retries`, deliberately.
   *
   * A retry turns a flake into a green run with a footnote, and a footnote is
   * read the way an unused indicator is read — not at all. A flake here is
   * found because a failure is loud, and it is a real defect: a test that
   * clicks nodes by index, a poll that throws instead of waiting, a page read
   * before its module ran.
   *
   * They are also invisible at rest: a defect that leaves twenty runs on a
   * quiet machine green turns four runs in ten red with the cores busy.
   * So the way to look for one is `npm run test:e2e` in a loop with the machine
   * under load, not a retry count. */
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  /* Every spec in both languages of the interface. The projects differ
     only by name: the `ru` project makes the person choose Russian before a page
     loads, in tests-e2e/words.ts, because a config cannot run an init script. */
  projects: (["en", "ru"] as const).map((name) => ({
    name,
    use: {
      ...devices["Desktop Chrome"],
      /* Geometry is measured, not guessed, so the size is part of the test:
         the label thresholds hold for this viewport and mean nothing without it. */
      viewport: { width: 1440, height: 900 },
      /* No name but this computer's own is found, so a test asks nothing of the web.
         The README of this base shows badges from it, and a page is loaded only when
         its pictures have come or failed: a slow site turned a reload red. */
      launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] },
    },
  })),
});
