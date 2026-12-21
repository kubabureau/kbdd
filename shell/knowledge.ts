/* What a base reads as knowledge, and what changes that.
 *
 * The list a project declares in its own `.kbdd/data/base.yaml` — the one thing
 * a freshly connected project has to be told, because knowledge is declared and
 * never guessed at (ADR-0001). Written as text and not through a YAML round
 * trip: the file is hand-written and full of comments, and a round trip eats
 * them (ADR-0006).
 *
 * Beside `connections.ts` and deliberately not inside it. That module is about
 * the machine's list — which projects this machine names, by paths that only it
 * may hold (ADR-0006). This one is about a project's statement about itself,
 * which travels with the repository and may assert nothing about a machine. Two
 * files, two owners, two rules; one module for both would be named after the
 * technique they share rather than the thing either is about.
 *
 * One module for the HTTP handler and the agent shell alike, because a copy in
 * each diverges. The difference that matters: a copy that does not
 * refuse to touch what the connections base reads walks into a parse error and
 * reports a neighbour nobody touched.
 *
 * Data, like `built.ts` and `connections.ts`: nothing here prints and
 * nothing here decides an exit code. A refusal is thrown, because it has to stop
 * the write.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { type Hand, parseBase, steersAnAgent } from "../core/base.ts";
import { declareKnowledge, undeclareKnowledge } from "../core/declaration.ts";
import { Refused } from "../core/refusal.ts";
import { writeAtomic } from "./atomic.ts";
import { BASE_FILE } from "./paths.ts";
import { byMachineRule, isRegistry, writable } from "./registry.ts";
import { leadsOutside, readInside } from "./walk.ts";

/* The connections base comes with the tool, and so does what it reads: its
 * knowledge is the observations and the measures, made by the tool in the folder
 * the tool owns (ADR-0006). It is not a project of the person's, so there is no
 * hand here whose declaration this would be.
 *
 * Asked by root and not by name. Roots are what bases are compared by, because a
 * name belongs to whoever wrote it down (ADR-0007) — and the registry's *folder*
 * name would be a third word again.
 *
 * The server refuses closing this base too, in nearly these words, and that
 * sentence stays where it is: closing is state of a process and this is a file.
 * One constant for both refusals would say something false about one of them.
 */
const COMES_WITH_THE_TOOL =
  "the connections base comes with the tool, and so does what it reads";

/* Declaring and undeclaring take the same arguments, so one edit serves both. */
type Change = typeof declareKnowledge;

/* Both halves of one operation, and the order in it is the rule.
 *
 * The model is asked first, so the path is known to be inside the project before
 * the disk is asked about it: `paths()` in the core refuses a path that starts
 * at the root and one that climbs, and `join` on a path that climbs would be
 * asking the disk about somewhere else entirely.
 *
 * Then the disk, and only for declaring. A declared path that is not there stops
 * the base being built at all, so it is refused while somebody is looking rather
 * than left to break the page later. Undeclaring asks nothing of the disk: the
 * files stay exactly where they are, and a path already gone is the commonest
 * reason to be taking the line out.
 */
function edit(registry: string, root: string, path: unknown, change: Change, mustExist: boolean,
              by: Hand = "person"){
  if (isRegistry(registry, root)) throw new Refused("comes-with-the-tool", {}, COMES_WITH_THE_TOOL);
  /* A read-only connection's declaration is its author's, on their machine
     (ADR-0012). */
  writable(registry, root);
  const said = String(path ?? "").trim();
  /* Said here rather than left to the core, which is asked about a list and
     would answer about one: «'knowledge' has to be a list of paths» is a true
     sentence about the wrong question. */
  if (!said) throw new Refused("path-missing", {}, "path is missing");
  /* An agent declares neither a hidden path nor an instruction file: declared,
     either would be one `save_note` away from steering every later session
     (ADR-0012). A person declares them by hand. */
  const steering = by === "agent" ? steersAnAgent(said) : null;
  if (steering) throw steering;

  const file = join(root, BASE_FILE);
  /* By the rule of the place this base sits in, which is the one predicate that
     answers «by whose rule is this read»: the registry may hold a path, a
     project may not (ADR-0006). The registry never reaches this line, so the
     answer here is always a project's — but hardcoding it would be a second
     answer to a question one predicate already owns, and with a base kept in
     the machine's own folder the two would disagree. */
  const rule = { machine: byMachineRule(registry, root) };
  const next = change(readInside(root, BASE_FILE), said, BASE_FILE, rule);
  /* A link out of the base would be declared and then skipped by the walk:
     refused while somebody is looking, as a read or a write through it is. */
  const away = mustExist ? leadsOutside(root, said) : null;
  if (away) throw away;
  if (mustExist && !existsSync(join(root, said)))
    throw new Refused("no-such-path", { path: said }, `there is no '${said}' in this base`);
  /* Read before it is written: a file that does not read back is refused
     with the disk as it was, not found broken after. */
  const { knowledge } = parseBase(next, BASE_FILE, rule);
  writeAtomic(file, next);
  return { knowledge };
}

export const declare = (registry: string, root: string, path: unknown, by: Hand = "person") =>
  edit(registry, root, path, declareKnowledge, true, by);
export const undeclare = (registry: string, root: string, path: unknown) =>
  edit(registry, root, path, undeclareKnowledge, false);
