/* The form of CHANGELOG.md, which an installer reads between two versions (ADR-0021).
 *
 *     node tests/changelog.test.ts
 *
 * The parser lives here and not in the tool: kbdd never reads its own
 * changelog, and an installer brings its own parser. What the two share is the
 * grammar ADR-0021 states, and this suite keeps the file inside it. */
import "./machine-guard.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ok, report, ROOT } from "./harness.ts";

type Kind = "red" | "opt-in" | "eased";
interface Version { name: string; bases: { kind: Kind; text: string }[] | "none" | null }

const HEADING = /^## \[(Unreleased|\d+\.\d+\.\d+)\](?: - (\d{4}-\d{2}-\d{2}))?$/;
const ITEM = /^- \*\*(red|opt-in|eased):\*\* (.+)$/;
const semver = (name: string) => name.split(".").map(Number) as [number, number, number];

/* Each version and what its `### Bases` section says; `null` when it has none. */
function versions(text: string, problems: string[]): Version[] {
  const out: Version[] = [];
  let current: Version | null = null;
  let inBases = false;
  for (const line of text.split("\n")){
    if (line.startsWith("## ")){
      const m = HEADING.exec(line);
      if (!m){ problems.push(`a version heading out of form: ${line}`); current = null; continue; }
      if (m[1] !== "Unreleased" && !m[2]) problems.push(`a released version without its date: ${line}`);
      if (m[1] === "Unreleased" && m[2]) problems.push(`Unreleased with a date: ${line}`);
      current = { name: m[1], bases: null };
      out.push(current);
      inBases = false;
    } else if (line.startsWith("### ")){
      inBases = line === "### Bases";
      if (inBases && current){
        /* A second section would let an installer that reads the first miss what the second says. */
        if (current.bases !== null) problems.push(`${current.name}: two Bases sections`);
        current.bases = [];
      }
    } else if (inBases && current && line.trim()){
      if (line === "None."){
        if (Array.isArray(current.bases) && current.bases.length) problems.push(`${current.name}: None. after items`);
        current.bases = "none";
        continue;
      }
      const m = ITEM.exec(line);
      if (!m || current.bases === "none"){ problems.push(`${current.name}: a line in Bases out of form: ${line}`); continue; }
      (current.bases as { kind: Kind; text: string }[]).push({ kind: m[1] as Kind, text: m[2] });
    }
  }
  return out;
}

/* Everything wrong with a changelog for a package at `version`; empty when it is in form. */
function problems(text: string, version: string): string[] {
  const found: string[] = [];
  if (!text.startsWith("# Changelog\n")) found.push("the file does not open with its title");
  if (!text.includes("ADR-0021")) found.push("the file does not name the rule it follows");
  const all = versions(text, found);
  for (const v of all){
    if (v.bases === null) found.push(`${v.name}: no Bases section`);
    else if (Array.isArray(v.bases) && !v.bases.length) found.push(`${v.name}: an empty Bases section`);
    else if (Array.isArray(v.bases))
      for (const item of v.bases)
        if (item.kind === "red" && !/Migration: \S/.test(item.text)) found.push(`${v.name}: a red item without its migration`);
  }
  all.forEach((v, i) => { if (v.name === "Unreleased" && i > 0) found.push("Unreleased is not first"); });
  const released = all.filter((v) => v.name !== "Unreleased");
  if (!released.length) found.push("no released version");
  else if (released[0].name !== version) found.push(`the newest version is ${released[0].name}, the package is ${version}`);
  for (let i = 1; i < released.length; i++){
    const [newer, older] = [semver(released[i - 1].name), semver(released[i].name)];
    const descends = newer[0] - older[0] || newer[1] - older[1] || newer[2] - older[2];
    if (descends <= 0) found.push(`${released[i - 1].name} does not come after ${released[i].name}`);
    const red = Array.isArray(released[i - 1].bases) && (released[i - 1].bases as { kind: Kind }[]).some((b) => b.kind === "red");
    const raised = older[0] === 0 ? newer[0] > 0 || newer[1] > older[1] : newer[0] > older[0];
    if (red && !raised) found.push(`${released[i - 1].name} turns a base red without raising the ${older[0] === 0 ? "minor" : "major"}`);
  }
  return found;
}

/* The changelog this repository ships. */
const FILE = join(ROOT, "CHANGELOG.md");
const pkg = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string }).version;
ok("the repository has a changelog", existsSync(FILE));
const own = existsSync(FILE) ? problems(readFileSync(FILE, "utf8"), pkg) : ["missing"];
ok("the changelog is in the form ADR-0021 states", !own.length, JSON.stringify(own));

/* Each refusal, once, on a changelog made for it. */
const head = "# Changelog\n\nThe form is ADR-0021.\n\n";
const says = (name: string, text: string, version: string, fragment: string) => {
  const found = problems(head + text, version);
  ok(name, found.some((p) => p.includes(fragment)), JSON.stringify(found));
};
const inForm = problems(head
  + "## [Unreleased]\n\n### Bases\n\nNone.\n\n"
  + "## [0.2.0] - 2026-12-20\n\n### Bases\n\n- **red:** a key is required. Migration: add it.\n- **opt-in:** a new key.\n\n"
  + "## [0.1.1] - 2026-12-15\n\n### Fixed\n\nA typo.\n\n### Bases\n\n- **eased:** a rule is softer.\n\n"
  + "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.2.0");
ok("a changelog in form passes", !inForm.length, JSON.stringify(inForm));
says("a version without Bases is refused", "## [0.1.0] - 2026-12-14\n\n### Added\n\nAll.\n", "0.1.0", "no Bases section");
says("a red item names its migration", "## [0.2.0] - 2026-12-20\n\n### Bases\n\n- **red:** a key is required.\n\n## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.2.0", "without its migration");
says("an unknown label is refused", "## [0.1.0] - 2026-12-14\n\n### Bases\n\n- **breaking:** x\n", "0.1.0", "out of form");
says("versions descend", "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n\n## [0.2.0] - 2026-12-20\n\n### Bases\n\nNone.\n", "0.1.0", "does not come after");
says("the newest version is the package's", "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.1.1", "the package is 0.1.1");
says("a red change raises the minor while 0.x", "## [0.1.1] - 2026-12-20\n\n### Bases\n\n- **red:** x. Migration: y.\n\n## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.1.1", "without raising the minor");
says("and the major after", "## [1.1.0] - 2026-12-20\n\n### Bases\n\n- **red:** x. Migration: y.\n\n## [1.0.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "1.1.0", "without raising the major");
says("a released version carries its date", "## [0.1.0]\n\n### Bases\n\nNone.\n", "0.1.0", "without its date");
says("None. after the items does not erase them", "## [0.1.0] - 2026-12-14\n\n### Bases\n\n- **opt-in:** x\nNone.\n", "0.1.0", "None. after items");
says("an item after None. is refused", "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n- **opt-in:** x\n", "0.1.0", "out of form");
says("a version holds one Bases section", "## [0.1.0] - 2026-12-14\n\n### Bases\n\n- **opt-in:** x\n\n### Bases\n\nNone.\n", "0.1.0", "two Bases sections");
says("an empty Bases section is refused", "## [0.1.0] - 2026-12-14\n\n### Bases\n\n### Added\n\nAll.\n", "0.1.0", "an empty Bases section");
says("the migration says what to change", "## [0.2.0] - 2026-12-20\n\n### Bases\n\n- **red:** x. `Migration:` none\n\n## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.2.0", "without its migration");
says("Unreleased carries no date", "## [Unreleased] - 2026-12-14\n\n### Bases\n\nNone.\n\n## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.1.0", "Unreleased with a date");
says("a version appears once", "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n\n## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n", "0.1.0", "does not come after");
says("Unreleased comes first", "## [0.1.0] - 2026-12-14\n\n### Bases\n\nNone.\n\n## [Unreleased]\n\n### Bases\n\nNone.\n", "0.1.0", "Unreleased is not first");

report();
