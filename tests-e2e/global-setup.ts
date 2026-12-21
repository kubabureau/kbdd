/* Playwright's first step: the tests' machine, or no run at all.
 *
 * The guard acts on import (its header says why), so this file only has to be
 * loaded: a run without `KBDD_HOME`, or with it on the person's own `~/.kbdd`,
 * stops here, before a worker starts or a spec spawns the command.
 */
import "../tests/machine-guard.ts";

export default function globalSetup(){}
