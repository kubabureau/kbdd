/* Which base a caller meant.
 *
 * A base is named by a path, in `cli.ts <command> [base]` and in the MCP shell
 * alike. A path is also, on a machine where things are connected, the least
 * convenient way to say it: the registry already holds
 * every connected project by name with its path beside it (ADR-0006), and an
 * agent that cannot see that list has to be told a path by a person.
 *
 * So both, with the disk answering first. A folder that is a base at the path
 * given is that base; otherwise the word is looked for among the connected
 * names. Disk first and not registry first, because the other order lets a
 * folder in the working directory be shadowed by a name somebody connected
 * months ago — a surprise that would be silent.
 *
 * Without a registry there are no names, and paths still work. That is a machine
 * where nothing has been connected yet, not an error.
 */
import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { parseBase } from "../core/base.ts";
import type { Sorting } from "../core/categories.ts";
import { Refused } from "../core/refusal.ts";
import { BASE_FILE, isBase, onMachine, sameFile } from "./paths.ts";
import { readInside } from "./walk.ts";

/* Which registry is in use is the caller's to say, and every function here
 * takes it as its first argument: the root of the connections base whose
 * `bases:` answers names.
 *
 * The machine's own is `REGISTRY`; `kbdd serve <registry>` holds another, and a
 * name written in a project's `bases:` has to be answered by the list the
 * process holds — two sources would make `--registry` half-honoured, a
 * neighbour both connected and missing. An argument, not a variable of this
 * module set by the server: a use case keeps no state, and an argument says at
 * every call which list is asked. */

/* Whether a base is the registry in use. A registry is one by role, not by
   address: the machine's own is the default, and a server told to hold another
   holds a real one. Both may name a path; a project may not (ADR-0006).
   Asked of the folder, not of the spelling: named in another case, the
   registry would be read by a project's rule. */
export const isRegistry = (registry: string, root: string) => sameFile(root, registry);

/* Whether a base is read by the machine's rule — absolute paths allowed — rather
   than a project's. One predicate for every place that asks: `onMachine` alone
   misses a registry handed in on the command line, and a copy of the question
   in each place would give different answers for the same file. */
export const byMachineRule = (registry: string, root: string) =>
  onMachine(root) || isRegistry(registry, root);

/* Name to root, for everything connected here. The connections base is in the
   list under its own folder's name: it is not a project of the person's, but it
   is a base, and its observations are as readable as anything else. */
export function connected(registry: string): Record<string, string> {
  const file = join(registry, BASE_FILE);
  /* No registry is no names, and nothing about it is wrong: it is a machine
     where nothing has been connected. A registry that cannot be read is the
     other thing entirely, and it throws — answering «nothing is connected» to a
     file that says otherwise would be a lie told quietly. Paths never come
     through here, so an unreadable registry costs only the names. */
  if (!existsSync(file)) return {};
  const said = parseBase(readInside(registry, BASE_FILE), BASE_FILE, { machine: true });
  /* With no prototype, so a word a person typed finds only what was connected.
     A plain object answers for `toString` and `constructor` too: `kbdd check
     toString` would find a function where a root should be, and a folder called
     `constructor` would be offered `constructor-2`. One place, because every
     lookup by a typed word goes through this list. */
  const out: Record<string, string> = Object.create(null);
  out[basename(registry)] = resolve(registry);
  for (const [name, where] of Object.entries(said.bases))
    out[name] = resolve(registry, where);
  return out;
}

/* A neighbour, by the name a project gave it — and by that alone.
 *
 * `baseAt` below asks the disk first, which is right for a command's argument
 * («build this folder») and wrong here: a project declaring a neighbour called
 * `kbdd` must not find whatever folder of that name happens to sit beside the
 * shell's working directory. The name in a config is a name, and the registry is
 * the only thing that answers for it (ADR-0007).
 *
 * `null` for a name nobody connected, and that is an ordinary state — a clone on
 * a machine that has no such project. What `kbdd check` makes of it is ADR-0008's. */
export function named(registry: string, name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return null;
  const at = connected(registry)[name.trim()];
  return at && isBase(at) ? at : null;
}

/* The root a word means, or null. The caller says what a refusal sounds like,
 * because the CLI and the agent shell speak to different clients: a person or a script, and an agent.
 *
 * Three answers, in a declared order: the disk, then the word this machine
 * connected the base under, then the name the base declares for itself.
 *
 * The third exists because `kbdd check` prints declared names (ADR-0007), and
 * the command has to take one back — otherwise the tool prints words nobody can
 * type, and a base connected under a word of somebody's choosing has no way of
 * being asked about by its own.
 *
 * The order is forced rather than chosen. The declared name answers last, so it
 * takes no word from the two answers before it: it fires only where there would
 * otherwise be a refusal. And where one word is both — connected here as
 * `review` while another project declares itself `review` — the local word
 * wins, because a person at this machine chose it and a stranger's repository
 * chose the other. The same argument already puts the disk first.
 *
 * Two bases declaring one name resolve to neither, as a project's neighbour
 * does. Which of the two circumstances it was — nobody, or several — is
 * `declaring`'s to say, and the refusal is the caller's to word. */
export function baseAt(registry: string, said: unknown): string | null {
  if (typeof said !== "string" || !said.trim()) return null;
  const path = resolve(said);
  if (isBase(path)) return path;
  const here = connected(registry)[said.trim()];
  if (here && isBase(here)) return here;
  return declared(registry, said.trim());
}

/* A base that could not be read, under the word it is connected by here: that
   is the word a person will look for it by. */
export interface Unreadable { word: string; root: string; why: string }
export interface Declaring { found: string[]; unreadable: Unreadable[] }

/* Every connected base that calls itself this.
 *
 * The name a project writes in its `bases:` is the neighbour's own, not the one
 * it happens to be plugged in under here: a project is versioned and must assert
 * nothing about a machine, and a connection name is such an assertion — weaker
 * than a path, and the same kind (ADR-0007). So the registry answers for it by
 * reading what the connected bases declare about themselves.
 *
 * A list, not a root. A machine may hold two projects claiming one identity, and
 * «nobody declares this» and «two do» are different circumstances the caller has
 * to be able to tell apart; picking one of the two would be the quiet kind of
 * wrong this whole decision is about.
 *
 * A base that cannot be read declares nothing, and the walk does not die on it:
 * a sweep that threw here would take every other base's answer with it. But it
 * is reported rather than skipped. Silently dropping it makes «nobody declares
 * this name» out of «I could not ask everybody», and those are the same sentence
 * only when every base answered.
 */
export function declaring(registry: string, name: unknown): Declaring {
  const out: Declaring = { found: [], unreadable: [] };
  if (typeof name !== "string" || !name.trim()) return out;
  const wanted = name.trim();
  for (const [word, root] of Object.entries(connected(registry))){
    if (!isBase(root)) continue;
    try {
      const said = parseBase(readInside(root, BASE_FILE), BASE_FILE,
                             { machine: byMachineRule(registry, root) });
      if (said.name === wanted) out.found.push(root);
    } catch (trouble) {
      out.unreadable.push({ word, root, why: (trouble as Error).message });
    }
  }
  return out;
}

/* The one base that calls itself this, or nothing — when none does, and equally
   when more than one does. Which of the two it was is `declaring`'s to say. */
export const declared = (registry: string, name: unknown): string | null => {
  const { found } = declaring(registry, name);
  return found.length === 1 ? found[0] : null;
};

/* The word a base is connected read-only under on this machine, or null when it
 * is writable here (ADR-0012).
 *
 * Asked by the folder, not by a word: every way in names a base differently — a
 * path, a connection word, a declared name, a page's address — and each ends at
 * a root. A root connected under two words is read-only if either word is: the
 * guard does not guess which one the caller meant, and a write it lets through
 * cannot be taken back.
 *
 * The connections base is never read-only: it is the list, and connecting
 * anything writes into it (ADR-0012). A registry that cannot be read throws, as
 * `connected` does: «writable» is not an answer this can give without reading
 * it. */
export function readOnlyAs(registry: string, root: string): string | null {
  /* By the folder's identity, so one base reached two ways — a link, another
     case of its name — is one base. */
  if (sameFile(root, registry)) return null;
  const file = join(registry, BASE_FILE);
  if (!existsSync(file)) return null;
  const said = parseBase(readInside(registry, BASE_FILE), BASE_FILE, { machine: true });
  return said.readOnly.find((word) => sameFile(resolve(registry, said.bases[word]), root)) ?? null;
}

/* The words this machine connected read-only, for a listing that names bases
   by word. No registry is nothing connected, and nothing marked. */
export function marked(registry: string): Set<string> {
  if (!existsSync(join(registry, BASE_FILE))) return new Set();
  return new Set(parseBase(readInside(registry, BASE_FILE), BASE_FILE, { machine: true }).readOnly);
}

/* How this machine sorts its bases, for the shells that list them (ADR-0027).
   No registry is nothing connected, and nothing sorted. */
export function sorting(registry: string): Sorting {
  if (!existsSync(join(registry, BASE_FILE))) return { filed: [], fault: null };
  return parseBase(readInside(registry, BASE_FILE), BASE_FILE, { machine: true }).sorting;
}

/* The one guard of every write into a base: called first by each use case that
 * writes — a note saved, knowledge declared, a base built, the page's write —
 * so a refusal stops the write before anything changes on disk. One refusal for
 * every shell: the CLI prints its sentence, the agent's shell returns it as an
 * error, the server answers it with 403 and its code (ADR-0020, ADR-0012).
 *
 * `kbdd check` does not call it: it writes nothing. */
export function writable(registry: string, root: string): void {
  const word = readOnlyAs(registry, root);
  if (word !== null)
    throw new Refused("base-read-only", { name: word },
                      `'${word}' is connected read-only on this machine: nothing is written into it. `
                      + "A person changes that from the command line or the connection screen");
}
