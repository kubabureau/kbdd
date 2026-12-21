/* The machine the tests own.
 *
 *     node tests-e2e/make-machine.ts
 *
 * A registry holds absolute paths — it is the one file that is about this
 * machine and never leaves it (ADR-0006) — so it cannot be committed. The tests
 * need one anyway: a project names its neighbours and the registry is what
 * answers (ADR-0007), and reading the person's own registry would make every
 * test depend on what happens to be connected here.
 *
 * So it is generated beside the fixtures, pointed at by KBDD_HOME, and ignored
 * by git like everything else derived.
 */
import "../tests/machine-guard.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));
const HOME = join(ROOT, "tests-e2e/machine");
const AT = join(HOME, "connections/.kbdd/data/base.yaml");

const BASES = {
  kbdd: ROOT,
  "atlas-fixture": join(ROOT, "tests-e2e/atlas-fixture"),
  neighbour: join(ROOT, "tests-e2e/atlas-neighbour"),
  "one-note-fixture": join(ROOT, "tests-e2e/one-note-fixture"),
};

mkdirSync(dirname(AT), { recursive: true });
writeFileSync(AT, `# Собрано командой, не рукой: пути абсолютные и у каждого свои.
# См. tests-e2e/make-machine.ts.

name: connections

types:
  - {id: observation, label: Наблюдения}
  - {id: index, label: Указатели}

default: index

knowledge: []

bases:
${Object.entries(BASES).map(([n, at]) => `  ${n}: ${at}`).join("\n")}
`, "utf8");
process.stdout.write(`  made  ${AT}\n`);
