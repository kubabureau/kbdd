#!/usr/bin/env node
/* kbdd - keep the notes and their diagrams in step with one source of truth.
 *
 *     kbdd build   regenerate every built artefact of a base
 *     kbdd check   fail if anything on disk is out of step
 *     kbdd spa     the page of the whole base, kb.html
 *     kbdd bases   what is connected on this machine; --json for a script
 *     kbdd init    make a base in an empty folder, and connect it
 *     kbdd connect name a base here; disconnect takes the name back
 *     kbdd serve   the application, for a person's browser
 *     kbdd mcp     the same base, for a person's agent
 *
 * Installed as a command, not pointed at: the command carries no path, and
 * neither does the project that calls it.
 *
 * A base to work on may follow the command; without one it is the working
 * directory. The tool serves more than one base, and saying which is an
 * argument rather than a directory to stand in — or `--all`, which is that same
 * question asked of every base the registry holds (ADR-0009).
 *
 * `kbdd check` returns 1 on drift or on a link that leads nowhere, so it can guard a
 * commit and stop both diagrams and cross-references from quietly rotting; 2
 * when it could not answer at all. A sweep takes the worst of what it met, and
 * a base named by the registry and absent from the disk is worth neither.
 *
 * A shell: it reads files, writes files and prints. Every rule it applies is the
 * core's, which is what lets the same rules answer a request from the server.
 */
import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { canonicalLanguage } from "../core/language.ts";

import { spaPage } from "./assemble.ts";
import { writeAtomic } from "./atomic.ts";
import { type Inspected, type Outcome, apply, inspect, sweep } from "./built.ts";
import { REGISTRY_MADE, connect, disconnect, init, listing } from "./connections.ts";
import { BUILT, BASE_FILE, REGISTRY, ROOT_FROM, isBase, sameFile } from "./paths.ts";
import { baseAt, connected, declaring, isRegistry, marked, readOnlyAs, sorting, writable } from "./registry.ts";
import { readBase } from "./read-base.ts";
import { leadsOutside } from "./walk.ts";

/* Every flag, the verbs that take it, and what it wants after it when it wants
   a value. One table, because a flag one verb reads and the others pass over
   is a flag somebody will believe on the wrong verb: passed over, `kbdd check
   --alll` checks the working folder alone and exits 0, so a hook meant to
   sweep every base passes in silence.

   `--all` is the quantifier and nothing else — the same verb asked of every
   base the registry holds instead of one (ADR-0009). It is not a default: a
   command that touches five repositories when given no argument is not what
   somebody typing `kbdd build` meant. `--json` is the listing for a script
   rather than a person: the agent's `bases` answer. `--read-only` connects a
   base to be read and never written into (ADR-0012); the mark belongs to the
   connection, and is made when the line is.

   A value is a flag's own and never the base: `--as` rather than a second
   bare word, because the argument of every other verb is a base, and two
   bare words, the first a base everywhere else, is the kind of argument list
   that gets memorised wrong. The values of `serve`'s two flags are
   checked by the server, which knows what a port is. */
interface Flag { verbs: string[]; wants?: string }
const FLAGS: Record<string, Flag> = {
  "--all": { verbs: ["build", "check"] },
  "--json": { verbs: ["bases"] },
  "--read-only": { verbs: ["connect"] },
  "--as": { verbs: ["connect"], wants: "the name to connect the base under" },
  "--name": { verbs: ["init"], wants: "the name the new base declares" },
  "--language": { verbs: ["init"], wants: "the language the new base declares, a tag such as en, ru or de-AT" },
  "--host": { verbs: ["serve"], wants: "the address to answer on" },
  "--port": { verbs: ["serve"], wants: "the port to answer on" },
};

/* What came after the verb: the flags with their values, and the bare words.
   A refusal is thrown as a sentence, and `run()` prints it with 2. */
function parse(verb: string, args: string[]){
  const flags = new Map<string, string | true>();
  const words: string[] = [];
  for (let i = 0; i < args.length; i++){
    const arg = args[i];
    if (!arg.startsWith("-")){ words.push(arg); continue; }
    const flag = Object.hasOwn(FLAGS, arg) ? FLAGS[arg] : null;
    if (!flag) throw new Error(`unknown flag '${arg}'; the flags are ${Object.keys(FLAGS).join(", ")}`);
    /* Said rather than ignored: a flag that silently means nothing is a flag
       somebody will believe. */
    if (!flag.verbs.includes(verb)) throw new Error(`${arg} is for ${flag.verbs.join(" and ")}; `
                                                     + `${verb} does not take it`);
    if (!flag.wants){ flags.set(arg, true); continue; }
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} wants ${flag.wants}`);
    flags.set(arg, value);
    i++;
  }
  return { flags, words };
}


/* One run of the command, parsed once and handed to the verb: no verb reads
   `process.argv` or a variable another function set first.

   `root` is the base the verb works on, resolved in `run()` inside its `try`
   and only for a verb that takes one: resolving a word can read the registry,
   and resolved at import, a registry that cannot be read would kill every verb,
   `bases` and `mcp` among them, with a stack and exit code 1 — the code that
   says «a base is red». For the other verbs it is the working folder, unread. */
interface Invocation {
  verb: string;
  flags: Map<string, string | true>;
  words: string[];
  root: string;
}

const isSweep = (call: Invocation) => call.flags.has("--all");
const valueOf = (call: Invocation, flag: string) => {
  const value = call.flags.get(flag);
  return typeof value === "string" ? value : null;
};
/* A path, the word this machine connected the base under, or the name it
   declares — the same three answers the MCP shell takes, resolved by the same
   rule, so «which base» does not mean two things depending on which way in was
   used. The order between them is argued in `baseAt`. */
const baseArg = (call: Invocation) => call.words[0] ?? process.cwd();

const OK = "  ok  ";
const CHANGED = "  updated";
/* The CLI's marker for every red line — drift, a broken link, an unmet
   required part. Output that scripts read, so it keeps its word (ADR-0021). */
const DRIFT = " DRIFT";
/* Neither ok nor drift: the registry names the base and it is not on this
   disk (ADR-0009). Its own word, because reusing DRIFT would put a
   circumstance and a defect under one colour. */
const ABSENT = "  absent";
/* A link into a neighbour that nothing here could look at: absent, under
   another word, or behind an unreadable base. Not broken, so not DRIFT
   (ADR-0008). */
const UNCHECKED = "  unchecked";
/* There, and unreadable: the tool could not answer for this base at all
   (ADR-0009). Not drift and not absence. */
const UNREADABLE = "  unreadable";
/* A base that was read, but whose answer is unfinished: a connected base
   could not be read, so some of its links cannot be told. The same word the
   summary counts it under. */
const UNANSWERED = "  unanswered";
/* A link out of the base the walk did not follow. Its own word, because it is
   neither a fault nor a neighbour: the base is fine, and what the link reaches
   is not this base's to read. */
const OUT = "  out ";
/* The notes are in another base language than the declared one. Its own word:
   not a fault, and nothing outside the base. */
const LANG = "  lang";
/* A note whose reading of the neighbours is behind them. Its own word: a
   neighbour changed and the base did not, so it is not DRIFT, and the code
   does not change (ADR-0024). */
const STALE = "  stale";
/* Connected read-only here, so `build --all` passes it by: not a fault and not
   absence, a base this machine reads and does not write (ADR-0012). */
const READ_ONLY = "  read-only";
/* A parser's complaint runs to several lines with a caret under the offending
   column. That belongs to `kbdd check` of that base; here one line is the thread to
   pull, and five would bury the base this report is actually about. */
const first = (why: unknown) => String(why).split("\n")[0].trim();

async function build(call: Invocation){
  if (!isSweep(call)){
    for (const { path, changed } of (await apply(REGISTRY, call.root)).files)
      process.stdout.write(changed ? `${CHANGED}  ${path}\n` : `${OK}${path}\n`);
    return 0;
  }

  /* A line per file is kept, because here it is the answer: build reports what
     changed, and check reports what is wrong (ADR-0009). Only the files that
     were rewritten are listed — the rest were already right, and saying so
     five bases over is noise, the same noise `kbdd check` leaves out. */
  let worst = 0;
  /* A read-only base is asked nothing: `apply` would refuse it, and the sweep
     would count the refusal as a base it could not read. */
  const buildOne = async (root: string) =>
    (readOnlyAs(REGISTRY, root) !== null ? { readOnly: true as const } : { built: await apply(REGISTRY, root) });
  for (const base of await sweep(REGISTRY, buildOne)){
    if (base.kind === "absent"){ process.stdout.write(`${ABSENT} ${base.name}\n`); continue; }
    if (base.kind === "unreadable"){
      process.stdout.write(`${UNREADABLE} ${base.name} — ${first(base.why)}\n`);
      worst = 2;
      continue;
    }
    if ("readOnly" in base.answer){ process.stdout.write(`${READ_ONLY} ${base.name} — not built here\n`); continue; }
    const { declares, files } = base.answer.built;
    const changed = files.filter((f) => f.changed);
    const called = declares ?? base.name;
    process.stdout.write(changed.length
      ? `${CHANGED}  ${called} — ${changed.length} of ${files.length} rewritten\n`
      : `${OK}${called} — ${files.length} already in step\n`);
    for (const file of changed) process.stdout.write(`${CHANGED}  ${file.path}\n`);
  }
  return worst;
}

/* One base, as the lines a person reads, and what that base is worth as an exit
 * code.
 *
 * It prints the fault, not the work. A line per built artefact, whether or not
 * anything is wrong, shows that the tool worked rather than answering what was
 * asked; at five bases the answer drowns in it. The count says what was looked
 * at, and says it better than a list: «46 notes» against an expected
 * forty-six is read, forty-six lines are scrolled past (ADR-0009).
 *
 * The code comes back rather than being decided here, so that one base returns
 * it and a sweep takes the worst of them. */
function speak(name: string, base: Outcome<Inspected>){
  /* Named by the registry, absent from the disk. Ordinary, and never a fault:
     the rule for a link nothing can check, held for a whole base (ADR-0008). */
  if (base.kind === "absent"){ process.stdout.write(`${ABSENT} ${name}\n`); return 0; }
  /* There and unreadable. That base's defect, and the tool could not answer —
     which is what 2 means here. */
  if (base.kind === "unreadable"){ process.stdout.write(`${UNREADABLE} ${name} — ${first(base.why)}\n`); return 2; }

  const found = base.answer;
  const faults = faultsOf(found);
  speakHeader(name, found, faults);
  speakFaults(name, found);
  speakUnchecked(found.unchecked);
  for (const path of found.outside)
    process.stdout.write(`${OUT} ${path} — a link out of the base, not read\n`);
  /* A notice: the code does not change. The build refreshes a reading, so the
     line names it — but not for a base this machine reads only, where that
     build is refused (ADR-0012). */
  for (const path of found.staleReadings)
    process.stdout.write(`${STALE} ${path} — a reading of the neighbours is behind them`
      + (found.readOnly ? " and read-only here: it is refreshed where the base is written\n"
                        : `. Run: kbdd build ${name}\n`));
  /* A notice: the code does not change. The tool writes into a base in the
     language it declares, so a base declaring the wrong one is told which to
     declare. */
  if (found.language)
    process.stdout.write(`${LANG} most notes are in ${found.language.notes}, and the base declares `
      + `${found.language.declared}. Declare \`language: ${found.language.notes}\` in ${BASE_FILE}\n`);
  /* Worse of the two, as everywhere else: a base may be red and also unable to
     say whether its neighbour exists, and the second is the one that means the
     answer is not to be trusted (ADR-0009). */
  if (found.silent) return 2;
  return faults.length ? 1 : 0;
}

/* The faults a base is red for, counted by kind. */
function faultsOf({ drift, broken, unmet }: Inspected): string[] {
  const faults = [];
  if (drift.length) faults.push(`${drift.length} out of step`);
  if (broken.length) faults.push(`${broken.length} broken`);
  if (unmet.length) faults.push(`${unmet.length} unmet`);
  return faults;
}

/* The one line every base gets: its word, what was looked at, and its faults. */
function speakHeader(name: string, { counted, unchecked, silent }: Inspected, faults: string[]){
  /* A number with its word. kb.html is not part of the build (ADR-0018),
     so most bases have a single built artefact, and «1 artefacts» on every line of a
     sweep is the report reading as if nobody had looked at it. */
  const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  /* «artefacts», not «built artefacts»: this line is the CLI's output, which
     scripts read, and it does not change with a glossary (ADR-0021). */
  const lookedAt = `${many(counted.notes, "note")}, ${many(counted.artefacts, "artefact")}`;
  /* Counted apart from the faults, because it is not one: nothing here is
     wrong with this base. It goes on the same line so that the header never
     reads `ok` over an answer the tool could not finish giving. */
  const unanswered = silent ? unchecked.filter((u) => u.why.kind === "unreadable").length : 0;
  const tally = [...faults, ...(unanswered ? [`${unanswered} unanswered`] : [])];
  /* Worst of what was met, as the codes are: silence outranks drift, because a
     red base is a thing you can go and fix and an unfinished answer is not a
     verdict at all. `unanswered` is the word 2 goes with here. */
  process.stdout.write(silent
    ? `${UNANSWERED} ${name} — ${lookedAt}: ${tally.join(", ")}\n`
    : faults.length
      ? `${DRIFT} ${name} — ${lookedAt}: ${faults.join(", ")}\n`
      : `${OK}${name} — ${lookedAt}\n`);
}

/* A line per fault, and for drift the way to mend it. */
function speakFaults(name: string, { drift, broken, noSection, unmet, readOnly }: Inspected){
  for (const path of drift) process.stdout.write(`${DRIFT} ${path}\n`);
  /* The command, not a script: a base has no package.json of its own
     (ADR-0009). Not for a base this machine reads only: that build is refused
     here, and the copy is rebuilt where the base is written (ADR-0012). Still
     red: the drift is real, and only its remedy is elsewhere. */
  if (drift.length) process.stdout.write(readOnly
    ? "       out of step with its build and read-only here: it is rebuilt where the base is written\n"
    : `       out of sync. Run: kbdd build ${name}\n`);
  for (const [note, target] of broken) process.stdout.write(`${DRIFT} ${note} -> ${target}\n`);
  /* The file such a link names is there, so its line alone reads as the tool's
     mistake. Said under the lines, not on them: a line is `note -> target` for
     every broken link, and scripts read it (ADR-0021). */
  if (noSection.length) process.stdout.write(`       ${noSection.length} of these `
    + `${noSection.length === 1 ? "names" : "name"} a section its note does not have: `
    + "the note is there, the heading is not\n");
  for (const { note, why } of unmet) process.stdout.write(`${DRIFT} ${note}: ${why}\n`);
}

/* Last, and in its own word, because it is not part of what is wrong: a
   neighbour that is not on this machine cannot be looked at, and a link into
   one is unchecked rather than broken (ADR-0008).

   One word for all of them, though the reasons are three. A separate word
   for the silent kind would never show: once one base here is unreadable,
   *every* unresolved name is unanswerable, so the two markers could never
   appear in one report. A distinction that cannot show is decoration; the
   header carries it and the sentence below says which. */
function speakUnchecked(unchecked: Inspected["unchecked"]){
  for (const { note, target } of unchecked)
    process.stdout.write(`${UNCHECKED} ${note} -> ${target}\n`);
  /* By the local word the prose writes and the declared name it did not resolve
     to — and by which of the three things happened. Not «the base is not on this
     machine», which the tool does not know: a renamed connection leaves it
     sitting right there under another word (ADR-0007), and an unreadable one
     leaves it there unable to say its name at all. */
  for (const near of [...new Set(unchecked.map((u) => u.base))].sort()){
    const links = unchecked.filter((u) => u.base === near);
    const { wanted, why } = links[0];
    if (why.kind === "unreadable"){
      process.stdout.write(`       ${links.length} link(s) into ${near}: whether anything `
        + `is connected as '${wanted}' cannot be told — `
        + `${why.unreadable.length} connected base(s) could not be read\n`
        + why.unreadable.map((b) => `       ${b.word} — ${first(b.why)}\n`).join(""));
      continue;
    }
    process.stdout.write(`       ${links.length} link(s) into ${near}: `
      + (why.kind === "many"
         ? `two bases are connected as '${wanted}', so the name resolves to neither`
         : `nothing is connected as '${wanted}'`)
      + ", so not checked and not broken\n");
  }
}

async function check(call: Invocation){
  /* By the name it declares, and by the folder only when it declares none. The
     folder is where a base happens to sit on this disk — a third word, neither
     its identity nor this machine's word for it (ADR-0007). */
  if (!isSweep(call)){
    const found = await inspect(REGISTRY, call.root);
    return speak(found.declares ?? basename(call.root), { kind: "answered", answer: found });
  }

  const all = await sweep(REGISTRY);
  let worst = 0;
  /* The worst of what was met, in the codes that already mean those things: 2 is
     «could not answer», 1 is «a base is red». The sweep invents no third
     meaning, and an absent base is worth neither (ADR-0009). The registry's word only
     for a base that could not say its own: absent, or unreadable. */
  for (const base of all)
    worst = Math.max(worst, speak((base.kind === "answered" ? base.answer.declares : null) ?? base.name, base));
  const answers = all.flatMap((b) => (b.kind === "answered" ? [b.answer] : []));
  const red = (b: Inspected) => faultsOf(b).length > 0;
  /* Five words, and each means one thing. `unanswered` is its own because a base
     counted `ok` while its own line says `unanswered` is the summary contradicting the
     report above it. */
  process.stdout.write(`\n${all.length} bases: ${answers.filter((b) => !b.silent && !red(b)).length} ok`
    + `, ${answers.filter((b) => !b.silent && red(b)).length} red`
    + `, ${all.filter((b) => b.kind === "absent").length} absent, ${answers.filter((b) => b.silent).length} unanswered`
    + `, ${all.filter((b) => b.kind === "unreadable").length} unreadable\n`);
  return worst;
}

/* The one way to the page of a whole base, kb.html, from the command line. Not
   part of `build`, and `kbdd check` does not ask after it: the page is built on an action
   (ADR-0018), and the browser tests, which read one, take it here.

   That page and nothing else: the tool builds no other page as a file. */
async function spa(call: Invocation){
  /* The page lands in the base's own `.kbdd/`, which is a write into it. */
  writable(REGISTRY, call.root);
  const baseRead = readBase(REGISTRY, call.root);
  /* `kb.html` is ignored by git, and a committed link at its name is checked
     out all the same: written through, it would replace whatever file it leads
     to with the page. Asked as every other write into a base asks, and replaced
     whole, so an interrupted run leaves the old page and not half of one. */
  const away = leadsOutside(call.root, BUILT.spa);
  if (away) throw away;
  /* The page is told where the project's files are from it, for the images
     its notes show: it opens from a file, and the files lie around it. */
  writeAtomic(join(call.root, BUILT.spa), await spaPage({ ...baseRead.payload, filesAt: ROOT_FROM.spa }));
  process.stdout.write(`${CHANGED}  ${BUILT.spa}\n`);
  return 0;
}

/* No `atlas` verb. The atlas is a screen of the server, at `/atlas`, and
   nothing else (ADR-0006); the browser tests read the served atlas. */

/* What this machine is connected to, without asking whether any of it is in
 * order. `check --all` answers that too, and answers it by building every base
 * in memory to compare — a price for a question that is only «what is here».
 *
 * It shows what only the registry knows: which base cannot be parsed, and the
 * word each base is connected under. Both are what a person needs to go and fix
 * one.
 */
function bases(call: Invocation){
  /* Beside the answer and not in it: the bases are all there, only unsorted. */
  const { fault } = sorting(REGISTRY);
  if (fault) process.stderr.write(`the connections base sorts nothing: ${fault} (kbdd ADR-0027)\n`);
  /* One answer for both shells, computed in `connections.ts`: a hook that
     cannot hold an MCP session reads the same rows an agent reads. */
  if (call.flags.has("--json")){
    process.stdout.write(JSON.stringify({ bases: listing(REGISTRY) }, null, 2) + "\n");
    return 0;
  }
  const all = Object.entries(connected(REGISTRY));
  const readOnly = marked(REGISTRY);
  if (!all.length){
    process.stdout.write("nothing is connected here\n");
    return 0;
  }
  for (const [word, root] of all){
    /* Named, and not there. The circumstance `absent` means everywhere, and worth
       nothing here either: a clone on another machine has half of these. */
    if (!isBase(root)){ process.stdout.write(`${ABSENT} ${word} — not a base here  ${root}\n`); continue; }
    let declared: string | null, notes: number;
    try {
      const baseRead = readBase(REGISTRY, root);
      declared = baseRead.base.name;
      notes = baseRead.payload.notes.length;
    } catch (trouble){
      process.stdout.write(`${UNREADABLE} ${word} — ${first((trouble as Error).message)}  ${root}\n`);
      continue;
    }
    /* Both words when they differ: the declared name is what a neighbour writes
       and what every other command prints, the connection word is what this
       machine chose and what the registry is keyed by (ADR-0007). */
    const called = declared && declared !== word ? `${declared} (as ${word})` : (declared ?? word);
    process.stdout.write(`${OK}${called} — ${notes} notes${readOnly.has(word) ? ", read-only" : ""}  ${root}\n`);
  }
  /* A listing, and it listed. That one of the bases cannot be read is the answer
     rather than a failure to give one, so there is nothing here for 2 to mean. */
  return 0;
}

/* Naming a base here, and taking the name back.
 *
 * Without these verbs the registry is editable from one screen only, so on a
 * machine where the server is not running the way to connect a base is a text
 * editor — which is how a hand-written list of paths acquires a typo nobody
 * notices until a neighbour goes quiet. What connecting means is
 * `connections.ts`'s; what it looks like on a terminal is here.
 *
 * The name is a flag's value and taken out by `parse` before the path is looked
 * for, or `kbdd connect --as work ~/dev/x` would read the name as a folder.
 */
function naming(call: Invocation){
  const connection = connect(REGISTRY, baseArg(call),
                             { name: valueOf(call, "--as"), readOnly: call.flags.has("--read-only") });
  /* Said by whichever shell got there first, and only the run that made it: the
     connections base is written by hand and kept nowhere else (ADR-0006). */
  if (connection.registry.made) process.stdout.write(REGISTRY_MADE(connection.registry.at));
  process.stdout.write(`connected ${connection.name}${connection.readOnly ? " read-only" : ""} — ${connection.root}\n`);
  return 0;
}

/* A base made from the command line, by the act the connection screen's Create
 * is (`create` in `connections.ts`), in a folder that holds nothing yet.
 *
 * Without it a person with no server running makes a base by writing
 * `base.yaml` by hand, from no example. What it makes declares no knowledge,
 * and the last line says what to do about that, because a base with nothing
 * declared is green and empty, and nothing else would tell them why.
 */
function initialising(call: Invocation){
  /* Any language `language:` accepts, by the same rule, so `init` makes no base
     that `kbdd check` would then refuse, and refuses no base it would accept
     (ADR-0019, ADR-0022). */
  const language = valueOf(call, "--language") ?? "en";
  const canonical = canonicalLanguage(language);
  if (canonical === null) throw new Error(`--language is ${language}, which is not a language tag: en, ru, de-AT`);
  if (canonical !== language) throw new Error(`--language is ${language}; write it as ${canonical}`);
  const made = init(REGISTRY, baseArg(call), { name: valueOf(call, "--name"), language });
  if (made.registry.made) process.stdout.write(REGISTRY_MADE(made.registry.at));
  process.stdout.write(`made the base ${made.name} — ${made.root}\n`
    + `it declares no knowledge yet: put notes in a folder there and name the folder under `
    + `knowledge: in ${BASE_FILE}\n`);
  return 0;
}

/* Nothing on disk moves: the line leaves the registry and the base stays exactly
   where it is. Deleting one is not this and is offered nowhere. */
function unnaming(call: Invocation){
  const word = call.words[0];
  /* No argument is refused rather than defaulted. Every other verb that takes a
     base falls back to the working directory, and a verb that removes something
     must not: standing in a base is not asking for it to be disconnected. */
  if (!word){
    process.stderr.write("disconnect takes the base to take out: kbdd disconnect <base>\n");
    return 2;
  }
  const gone = disconnect(REGISTRY, word);
  process.stdout.write(`disconnected ${gone.name} — ${gone.root}\n`);
  return 0;
}

/* Only verbs that answer for any base. A command that answers for one project —
   that reads from a place only that repository has, or writes outside
   `.kbdd/` — is that project's script, not the tool's. */
const COMMANDS: Record<string, (call: Invocation) => number | Promise<number>> = { build, check, spa, bases,
                   connect: naming, disconnect: unnaming, init: initialising };
/* The four that ask about the machine rather than about a base. Standing in a
   base is beside the point for them, and the guard for the others would be
   actively wrong here: it refuses a folder that is not a base, which is the very
   folder `connect` is sometimes handed and the only one `init` takes. */
const ABOUT_MACHINE = ["bases", "connect", "disconnect", "init"];

/* Every verb and what it takes, a line each, for a person reading it. Not
   derived from the tables above: a usage line is a sentence, and the shape
   of each verb's arguments is the part worth reading. */
const USAGE = "usage: kbdd build|check [base|--all]\n"
  + "       kbdd spa [base]\n"
  + "       kbdd init [folder] [--name name] [--language tag]\n"
  + "       kbdd connect [folder] [--as name] [--read-only]\n"
  + "       kbdd disconnect <base>\n"
  + "       kbdd bases [--json]\n"
  + "       kbdd serve [--host address] [--port n] [registry]\n"
  + "       kbdd mcp\n"
  + "       kbdd --help | --version\n";

/* The package's own version, from its manifest one folder above this module:
   in the working copy and in the built package alike, as `mcp.ts` reads it. */
const version = () => (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as
                       { version: string }).version;

/* `serve` takes no base: it serves every base connected here. Its one bare
   word is another connections base, which a test hands it. A word that names
   no base on disk, or names a base connected here as a project, is refused:
   started with one, the server would read a project as a registry and serve
   its neighbours' declared names as folders: the answer «not a base» for
   one, a route into nothing for another. A project folder connected nowhere
   still passes: nothing on disk tells it from a registry. */
function servesNoBase(words: string[]): string | null {
  const why = "serve takes no base: it serves every base connected here. "
    + "Its one argument is another connections base, a folder";
  if (words.length > 1) return `${why}; it was given ${words.length}`;
  if (!words.length) return null;
  const root = baseAt(REGISTRY, words[0]) ?? resolve(words[0]);
  if (!isBase(root)) return `${why}, and ${root} is not one`;
  const project = Object.values(connected(REGISTRY)).some((at) => sameFile(at, root));
  return project && !isRegistry(REGISTRY, root) ? `${why}, and ${words[0]} is a base connected here` : null;
}

/* `serve` and `mcp` sit outside COMMANDS rather than inside it with an
   exception, because neither takes a base for the run: the server holds every
   base it is told about, the agent shell takes one per call, and standing in a
   folder that is not a base is the ordinary way to start either. Both return
   null: they do not finish, and exiting on their answer would kill them the
   moment they were ready. */
async function startServer(call: Invocation){
  const refused = servesNoBase(call.words);
  if (refused){ process.stderr.write(`${refused}\n`); return 2; }
  (await import("./serve.ts")).serve({ port: valueOf(call, "--port"), host: valueOf(call, "--host"),
                                       registry: call.words[0] ?? null });
  return null;
}

async function startAgentShell(call: Invocation){
  /* The base is named in each call, so a word here would be one the agent
     shell never reads. */
  if (call.words.length){ process.stderr.write("mcp takes no argument: the base is named in each call\n"); return 2; }
  (await import("./mcp.ts")).listen();
  return null;
}

/* Why the word given is not a base, in the sentence that helps: a word two
   bases call themselves is not a folder missing its config, and saying so
   sends somebody looking in a place that has nothing to do with it. The same
   two circumstances the page already tells apart for a neighbour (ADR-0007). */
function notABase(word: string, root: string): string {
  const { found, unreadable } = declaring(REGISTRY, word);
  if (found.length > 1) return `two bases call themselves '${word}', so the name means neither: ${found.join(", ")}`;
  /* With a base on this machine unreadable, «no base declares that» is a
     guess: the one that would have is exactly the one that did not answer. */
  if (unreadable.length)
    return `${root} is not a base, and whether '${word}' is one `
      + `cannot be told: ${unreadable.length} connected base(s) could not be read\n`
      + unreadable.map((b) => `  ${b.word} — ${b.why}`).join("\n");
  const names = Object.keys(connected(REGISTRY));
  return `${root} is not a base: no ${BASE_FILE} in it` + (names.length ? `. Connected here: ${names.join(", ")}` : "");
}

/* The base a verb works on, or the sentence that says why there is none. The
   verbs about the machine, and a sweep, work on no one base. */
function rootOf(verb: string, flags: Map<string, string | true>, words: string[]): string {
  if (ABOUT_MACHINE.includes(verb) || flags.has("--all")) return process.cwd();
  const word = words[0] ?? process.cwd();
  const root = baseAt(REGISTRY, word) ?? resolve(word);
  if (!isBase(root)) throw new Error(notABase(word, root));
  return root;
}

async function run(verb: string, args: string[]){
  /* Asked for, the usage is the answer, and goes to stdout with 0. */
  if (verb === "--help" || verb === "-h" || verb === "help"){ process.stdout.write(USAGE); return 0; }
  if (verb === "--version"){ process.stdout.write(`${version()}\n`); return 0; }

  /* Own names only: the verbs are a plain object, and a lookup by any word
     finds what every object inherits, and `toString` would run as a verb. */
  if (!Object.hasOwn(COMMANDS, verb) && verb !== "serve" && verb !== "mcp"){
    process.stderr.write(USAGE);
    return 2;
  }
  /* Every refusal from here on is one line and 2: a flag the verb does not
     take, a word that is not a base, a setting the server cannot use, or what
     the verb itself refused. */
  try {
    const { flags, words } = parse(verb, args);
    if (verb === "serve") return await startServer({ verb, flags, words, root: process.cwd() });
    if (verb === "mcp") return await startAgentShell({ verb, flags, words, root: process.cwd() });
    return await COMMANDS[verb]({ verb, flags, words, root: rootOf(verb, flags, words) });
  } catch (err){
    process.stderr.write(`${(err as Error).message || err}\n`);
    return 2;
  }
}

const code = await run(process.argv[2] ?? "", process.argv.slice(3));
if (code !== null) process.exit(code);
