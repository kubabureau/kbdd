/* What this machine is connected to, and what changes it.
 *
 *     node tests/connections.test.ts
 *
 * The acts themselves, without a shell around them. Inside an HTTP handler,
 * only a browser suite with a server in it could test them, and the ordering
 * between the refusals below would go uncovered.
 *
 * Each test owns its registry, and hands it to every act as its first argument,
 * as a server hands the one named on its command line: the module edits the
 * list it is told about, so a suite can hand it a list nobody else reads.
 */
import "./machine-guard.ts";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync,
  writeFileSync }
  from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { REGISTRY_MADE, ROUTES, connect, create, disconnect, init, listing, madeRegistry, suggest }
  from "../shell/connections.ts";
import { parseBase } from "../core/base.ts";
import { sayer } from "../core/words/index.ts";
import { BASE_FILE, KBDD, REGISTRY as MACHINE_REGISTRY } from "../shell/paths.ts";
import { connected } from "../shell/registry.ts";
import { ok, rejects, report, ROOT } from "./harness.ts";

/* The registry the acts below are handed; each test sets its own. */
let HELD = MACHINE_REGISTRY;

const made: string[] = [];
const scratch = (name: string) => {
  const root = mkdtempSync(join(tmpdir(), `kbdd-${name}-`));
  made.push(root);
  return root;
};

/* A registry with its comments in it, because keeping them is half of what the
   text-not-YAML rule buys (ADR-0006). */
const REGISTRY = `# Что база связей знает о себе.
#
# Комментарий, который обязан пережить всякую правку.

name: connections

types:
  - {id: index, label: Указатели}

default: index
knowledge: []

# Базы, подключённые здесь. Один сосед уже есть — правка обязана лечь рядом с
# ним, а не переписать блок.
bases:
  already-here: ../already-here
`;

/* A registry of this suite's own, at a folder named `connections` so that the
   word the list is keyed by is the one every machine uses. */
function registry(){
  const at = join(scratch("home"), "connections");
  mkdirSync(dirname(join(at, BASE_FILE)), { recursive: true });
  writeFileSync(join(at, BASE_FILE), REGISTRY, "utf8");
  HELD = at;
  return at;
}

const base = (where: string, itself: string) => {
  mkdirSync(dirname(join(where, BASE_FILE)), { recursive: true });
  writeFileSync(join(where, BASE_FILE),
                `name: ${itself}\ntypes:\n  - {id: index, label: Указатели}\n`
                + "default: index\nknowledge: []\n", "utf8");
  return where;
};

const text = (at: string) => readFileSync(join(at, BASE_FILE), "utf8");

function adding(){
  const at = registry();
  const near = base(join(scratch("work"), "some-folder"), "calls-itself-this");
  const before = text(at);

  const said = connect(HELD, near);
  ok("connecting answers with the name it went in under and where it is",
     said.name === "calls-itself-this" && said.root === near, JSON.stringify(said));
  /* The name a base gives itself, and not the folder it happens to sit in: the
     tool's own corpus lives in `kb`, which says nothing about what is in it. */
  ok("and that name is the base's own, not its folder's",
     said.name !== basename(near), said.name);

  const after = text(at);
  ok("the line goes in", after.includes("calls-itself-this: "), after);
  /* A YAML round trip would eat the comments, so nothing but the line may move. */
  ok("and nothing else in the hand-written file moves",
     after.split("\n").filter((l) => !l.includes("calls-itself-this:")).join("\n") === before,
     after);
  ok("so the list answers for it",
     connected(HELD)["calls-itself-this"] === near, JSON.stringify(connected(HELD)));

  /* A word of the caller's beats the base's own: the registry is this machine's
     to key however it likes (ADR-0007). */
  const again = connect(HELD, near, { name: "under-another-word" });
  ok("a name given by hand is taken instead",
     again.name === "under-another-word" && text(at).includes("under-another-word: "),
     text(at));
}

/* The registry is written by hand, and a hand indents as it likes. An entry
   added at two spaces under entries at four makes a file that does not parse:
   connect would say "connected" with exit 0, and then no command would work,
   not even the one that could repair it. The entry takes the indent the block
   has, and the edit is read back before it is written. */
function handIndented(){
  for (const [shape, extra] of [["entries at four spaces", "bases:\n    already-here: ../already-here\n"],
                                ["a read-only list at the margin",
                                 "bases:\n  already-here: ../already-here\nread-only:\n- already-here\n"]]){
    const at = join(scratch("hand"), "connections");
    mkdirSync(dirname(join(at, BASE_FILE)), { recursive: true });
    writeFileSync(join(at, BASE_FILE), `name: connections\nknowledge: []\n${extra}`, "utf8");
    mkdirSync(join(dirname(at), "already-here"), { recursive: true });
    HELD = at;
    const near = base(join(scratch("work"), "some-folder"), "hand-written");
    let no = "";
    try { connect(HELD, near, { readOnly: true }); } catch (err){ no = String((err as Error).message); }
    let read: ReturnType<typeof parseBase> | null = null;
    try { read = parseBase(text(at), BASE_FILE, { machine: true }); } catch (err){ no += String((err as Error).message); }
    ok(`connect under ${shape} leaves a registry that reads`,
       read !== null && "hand-written" in read.bases && read.readOnly.includes("hand-written"), no || text(at));
    let gone = "";
    try { disconnect(HELD, "hand-written"); } catch (err){ gone = String((err as Error).message); }
    ok(`and disconnect takes it out again (${shape})`,
       !gone && !("hand-written" in parseBase(text(at), BASE_FILE, { machine: true }).bases), gone || text(at));
  }
}

/* The registry is in the list under its own folder's name, and a base that
   declared that name would take its place: the registry would go unchecked, and
   the base could not be disconnected by any word. A base that declares it is
   connected under a word of its folder; a word given by hand that is the
   registry's is refused. */
function registryWord(){
  const at = registry();
  const near = base(join(scratch("work"), "shadow"), "connections");
  const said = connect(HELD, near);
  ok("a base that calls itself by the registry's word is connected under another",
     said.name !== "connections" && connected(HELD).connections === at, JSON.stringify(said));
  rejects("and that word given by hand is refused",
          () => connect(HELD, base(join(scratch("work"), "other"), "other"), { name: "connections" }), "connections");
  ok("and the base can be disconnected again", (() => { disconnect(HELD, said.name); return true; })());
}

/* The three refusals, one per form. They are three and not one because the
   caller reaches them from different mistakes: the wrong folder, an impossible
   name, and a base already made. */
function refusing(){
  const at = registry();
  const plain = join(scratch("work"), "no-base-here");
  mkdirSync(plain, { recursive: true });
  const before = text(at);

  rejects("a folder that is not a base is not connected",
          () => connect(HELD, plain), `no ${BASE_FILE} in it`);
  ok("and the registry is untouched by the refusal", text(at) === before, text(at));

  /* Checked by the core before anything is written: a base called `https` would
     swallow every external link written in the corpus. */
  rejects("a name that is a URL scheme is refused",
          () => connect(HELD, base(join(scratch("work"), "x"), "fine"), { name: "https" }),
          "URL scheme");
  rejects("and so is a name that is not a name",
          () => connect(HELD, base(join(scratch("work"), "y"), "fine"), { name: "under_score" }),
          "is not a name");
  ok("neither of them reaches the file", text(at) === before, text(at));

  connect(HELD, base(join(scratch("work"), "z"), "taken-already"));
  rejects("a name already in the list is refused, and says where it is taken",
          () => connect(HELD, base(join(scratch("work"), "w"), "other"), { name: "taken-already" }),
          "already declared");
}

function making(){
  const at = registry();
  const blank = join(scratch("work"), "blank");
  const said = create(HELD, blank, { name: "blank" });

  ok("creating answers the same shape as connecting",
     said.name === "blank" && said.root === blank, JSON.stringify(said));
  /* Nothing outside the tool's own place: the project's root belongs to the
     project. Inside it, what the base knows about itself and an ignore rule
     for the pages built from it (ADR-0001). */
  ok("and writes into the tool's own place and nowhere else",
     JSON.stringify(readdirSync(blank)) === JSON.stringify([KBDD]), readdirSync(blank).join(", "));
  ok("with the config and the ignore rule in it",
     readdirSync(join(blank, KBDD)).sort().join(",") === ".gitignore,data",
     readdirSync(join(blank, KBDD)).join(", "));
  ok("the ignore rule names the built pages",
     readFileSync(join(blank, KBDD, ".gitignore"), "utf8").includes("/kb.html"),
     readFileSync(join(blank, KBDD, ".gitignore"), "utf8"));
  ok("and the base is connected, a base nobody declared being unreachable",
     text(at).includes("blank: "), text(at));

  /* A base made from the CLI says no language and gets English; one made from
     the screen declares the screen's. */
  ok("a base made with no language declares English", parseBase(readFileSync(join(blank, BASE_FILE), "utf8"), BASE_FILE).language === "en");
  const russian = join(scratch("work"), "russian");
  create(HELD, russian, { name: "russian", language: "ru" });
  const written = readFileSync(join(russian, BASE_FILE), "utf8");
  ok("a base made from a Russian screen declares ru", parseBase(written, BASE_FILE).language === "ru");
  const ignore = (root: string) => readFileSync(join(root, KBDD, ".gitignore"), "utf8");
  ok("and its ignore file is worded in Russian, the English one in English",
     ignore(russian).includes("Собранные страницы") && ignore(blank).includes("The built pages")
     && !/[а-яё]/i.test(ignore(blank)), ignore(blank));
  ok("and its comments are in that language", written.includes("Что база знает о себе"), written);
  ok("while an English one's are not", !readFileSync(join(blank, BASE_FILE), "utf8").includes("Что база"));

  /* `.kbdd/` is the whole of what makes a folder a project the tool can open, so
     it is also the whole of what makes this refuse — asked of the folder and not
     of the config inside it. */
  rejects("creating on top of a base is refused", () => create(HELD, blank), "Connect it instead");
  const half = join(scratch("work"), "half");
  mkdirSync(join(half, KBDD), { recursive: true });
  rejects("and so is creating on top of an empty .kbdd/, which is the same folder",
          () => create(HELD, half), "Connect it instead");
  ok("which leaves that folder without a config",
     !existsSync(join(half, BASE_FILE)), "a config was written");
}

/* The order between the two writes, and it is a rule rather than an accident:
   the other way round, `.kbdd/` would appear in the chosen folder and then the
   registry would refuse the name, leaving a folder the screen never mentions
   again. */
function orderOfWrites(){
  const at = registry();
  const before = text(at);
  const fresh = join(scratch("work"), "fresh-one");

  rejects("a name the registry refuses stops a base being made",
          () => create(HELD, fresh, { name: "https" }), "URL scheme");
  ok("so no folder is left behind", !existsSync(fresh), readdirSync(dirname(fresh)).join(", "));
  ok("and the registry is as it was", text(at) === before, text(at));
}

/* `kbdd init`: a base made in a folder that holds nothing yet, by the same act
   the screen's Create is. A folder with notes in it is refused, because a base
   made over them would declare no knowledge and show none of them: that folder
   wants its knowledge declared, which is a choice `init` cannot make. */
function initialising(){
  const at = registry();
  const fresh = join(scratch("work"), "not-yet-there");
  const said = init(HELD, fresh, { name: "fresh" });
  ok("init makes the folder it is given, and the base in it",
     said.name === "fresh" && existsSync(join(fresh, BASE_FILE)), JSON.stringify(said));
  ok("and connects it, as Create does", text(at).includes("fresh: "), text(at));

  const litter = join(scratch("work"), "litter");
  mkdirSync(join(litter, ".git"), { recursive: true });
  writeFileSync(join(litter, ".DS_Store"), "", "utf8");
  init(HELD, litter, { name: "litter" });
  ok("a folder holding only .git and .DS_Store counts as empty",
     existsSync(join(litter, BASE_FILE)), readdirSync(litter).join(", "));

  const full = join(scratch("work"), "full");
  mkdirSync(full, { recursive: true });
  writeFileSync(join(full, "note.md"), "# A note\n", "utf8");
  const was = text(at);
  rejects("a folder with anything else in it is refused", () => init(HELD, full), "is not empty");
  ok("and nothing is written for it", !existsSync(join(full, KBDD)) && text(at) === was, text(at));
  const hidden = join(scratch("work"), "hidden");
  mkdirSync(hidden, { recursive: true });
  writeFileSync(join(hidden, ".gitignore"), "x\n", "utf8");
  rejects("a hidden file other than those two is something in it", () => init(HELD, hidden), "is not empty");

  rejects("a base is refused as a base, not as a full folder",
          () => init(HELD, fresh), "Connect it instead");
  const file = join(scratch("work"), "a-file");
  writeFileSync(file, "", "utf8");
  rejects("a file is not a folder to make a base in", () => init(HELD, file), "is not a folder");
}

/* The server's own pages answer before a base, so a base connected under one
   of their words would be held and never open. */
function routeWords(){
  const at = registry();
  const before = text(at);
  for (const word of ROUTES)
    rejects(`'${word}' is refused as a connection word`,
            () => connect(HELD, base(join(scratch("work"), `r-${word}`), "fine"), { name: word }), "page of the server");
  rejects("and as the word of a base made", () => create(HELD, join(scratch("work"), "made"), { name: "atlas" }),
          "page of the server");
  ok("none of them reaches the file", text(at) === before, text(at));
  const declared = connect(HELD, base(join(scratch("work"), "calls-itself"), "atlas"));
  ok("a base that calls itself one is connected under a word from its folder",
     declared.name === "calls-itself", declared.name);
  ok("and a folder named like one is offered the next word",
     suggest(HELD, join(scratch("work"), "events")) === "events-2", suggest(HELD, join(scratch("work"), "events")));
  /* The list is the server's, written here; read from the server, it cannot
     fall behind a page added there. */
  const served = [...readFileSync(join(ROOT, "shell/serve.ts"), "utf8")
    .matchAll(/^ {2}"\/([a-z]+)": /gm)].map((m) => m[1]);
  ok("the words are the server's own pages, every one",
     [...new Set(served)].sort().join() === [...ROUTES].sort().join(), served.join());
}

function removing(){
  const at = registry();
  const near = base(join(scratch("work"), "leaving"), "on-its-way-out");
  connect(HELD, near, { name: "by-this-word" });
  const before = text(at);

  const said = disconnect(HELD, "by-this-word");
  ok("disconnecting answers with the word it took out and where that base is",
     said.name === "by-this-word" && said.root === near, JSON.stringify(said));
  ok("the line is gone", !text(at).includes("by-this-word"), text(at));
  ok("and the base is still on disk, whole",
     existsSync(join(near, BASE_FILE)), "the base was touched");
  ok("nothing else in the file moved",
     before.split("\n").filter((l) => !l.includes("by-this-word")).join("\n") === text(at),
     text(at));
}

/* Whatever the caller said, resolved to the word the list is keyed by — because
   every other way into the tool takes a path or a declared name, and «which
   base» must not mean two things depending on the verb. */
function saidHowever(){
  const at = registry();
  const near = base(join(scratch("work"), "any-old-folder"), "declares-this");

  connect(HELD, near, { name: "keyed-as-this" });
  disconnect(HELD, near);
  ok("a path reaches the line that names it", !text(at).includes("keyed-as-this"), text(at));

  connect(HELD, near, { name: "keyed-as-this" });
  disconnect(HELD, "declares-this");
  ok("and so does the name the base declares", !text(at).includes("keyed-as-this"), text(at));

  /* The registry answers before the disk here, which is the opposite of every
     other verb and deliberate: the question is about a line in a file, and a
     folder of that name in the working directory has nothing to do with it. */
  rejects("a word nothing is connected as is refused, and the refusal lists what is",
          () => disconnect(HELD, "never-heard-of-it"), "nothing is connected as");
  rejects("and no base at all is refused rather than defaulted",
          () => disconnect(HELD, ""), "no base was named");

  /* And the collision the order is for. A word of the registry and a folder of
     that name under the caller's feet are two different bases, and taking the
     disk first disconnects whichever line happens to name the folder — a wrong
     write, done silently. `baseAt` puts the disk first for exactly the opposite
     reason, and that is the point: this question is about a line in a file. */
  /* Through `realpathSync`, so the two paths are comparable: a temporary folder
     is reached by a symlink on this platform, and `chdir` resolves it while the
     registry keeps the name it was given. Left alone, the wrong-line write shows
     up as a refusal instead — real damage, but not the damage this is about. */
  const yard = realpathSync(scratch("yard"));
  const shadowed = base(join(yard, "shadow"), "the-one-underfoot");
  connect(HELD, base(join(scratch("work"), "far-away"), "the-one-far-off"), { name: "shadow" });
  connect(HELD, shadowed, { name: "some-other-word" });
  const was = process.cwd();
  let refused: string | null = null;
  try {
    process.chdir(yard);
    try { disconnect(HELD, "shadow"); } catch (trouble){ refused = (trouble as Error).message; }
  } finally { process.chdir(was); }
  ok("a word of the registry beats a folder of that name under the caller's feet",
     !refused && !text(at).includes("shadow: ") && text(at).includes("some-other-word: "),
     refused ?? text(at));

  /* `declareBase` forbids a repeated name and says nothing about a repeated
     path, so one base genuinely can be connected twice. Guessing which line to
     take out would be the quiet kind of wrong. */
  connect(HELD, near, { name: "first-word" });
  connect(HELD, near, { name: "second-word" });
  rejects("a base connected twice is not disconnected by guess",
          () => disconnect(HELD, near), "connected 2 times");
  ok("and both words are named, so the caller can say which",
     text(at).includes("first-word") && text(at).includes("second-word"), text(at));
}

/* The one base that cannot go: the list it would go out of is its own
   (ADR-0006). */
function theListItself(){
  const at = registry();
  rejects("the connections base is not disconnectable",
          () => disconnect(HELD, basename(at)), "always open");
  ok("and it is still in the list it holds",
     connected(HELD)[basename(at)] === at, JSON.stringify(connected(HELD)));
}

/* Made on the first run that needs it, and said once. A machine that just met
   the tool has no list, and refusing to connect until somebody makes one by hand
   would be the tool withholding the only file it owns (ADR-0006). */
function onABareMachine(){
  const home = scratch("bare");
  HELD = join(home, "connections");
  ok("a machine with no list has none", !existsSync(join(home, "connections", BASE_FILE)));

  const near = base(join(scratch("work"), "first-one"), "the-first");
  const said = connect(HELD, near);
  ok("connecting makes the list on the way",
     said.registry.made === true && existsSync(join(said.registry.at, BASE_FILE)),
     JSON.stringify(said.registry));
  /* Once. A recommendation repeated at every connection is a recommendation
     nobody reads by the third time. */
  ok("and the next one does not claim to have made it",
     connect(HELD, base(join(scratch("work"), "second-one"), "the-second")).registry.made === false);
  ok("asking again makes nothing", madeRegistry(HELD).made === false);
  ok("a connections base made new declares English",
     parseBase(readFileSync(join(madeRegistry(HELD).at, BASE_FILE), "utf8"), BASE_FILE,
               { machine: true }).language === "en");
  /* The Russian text of a new connections base is made by nothing today, and
     the compiler checks only that it is a string: a slip in it would wait for
     the day somebody makes one in Russian. It must declare the same base as the
     English one, in the other language. */
  const as = (lang: "en" | "ru") => parseBase(sayer(lang)("new_registry.file"), BASE_FILE, { machine: true });
  const english = as("en"), russian = as("ru");
  ok("the Russian text of a new connections base declares Russian",
     russian.language === "ru", russian.language);
  ok("and otherwise the same base as the English one",
     russian.name === english.name && russian.name === "connections" && russian.default === english.default
     && JSON.stringify(russian.knowledge) === JSON.stringify(english.knowledge)
     && JSON.stringify(russian.types.map((t) => t.id)) === JSON.stringify(english.types.map((t) => t.id)),
     JSON.stringify({ russian, english }));
  ok("the sentence names where it went, so the recommendation has an address",
     REGISTRY_MADE("/somewhere").includes("/somewhere")
     && REGISTRY_MADE("/somewhere").includes("git init"), REGISTRY_MADE("/somewhere"));
}

/* Absolute in the machine's own list, relative in one that is not: the registry
   is the single file about this machine and never leaves it (ADR-0006), while a
   list somewhere else is a list another checkout could follow. */
function howThePathIsWritten(){
  const at = registry();
  const near = base(join(scratch("work"), "elsewhere"), "over-there");
  connect(HELD, near, { name: "relatively" });
  ok("a list that is not the machine's keeps the path relative to itself",
     /relatively: \.\./.test(text(at)), text(at));

  /* The machine's own. It is the suite's
     own machine — `KBDD_HOME` points at the fixtures — so writing to it costs
     nothing outside this run. */
  HELD = MACHINE_REGISTRY;
  const own = madeRegistry(HELD).at;
  connect(HELD, near, { name: "absolutely" });
  ok("and the machine's own list names the path as it is on this disk",
     text(own).includes(`absolutely: ${near}`), text(own));
  disconnect(HELD, "absolutely");
}

/* What is connected, as both shells list it: one answer, computed here, so the
   command and the agent cannot drift apart on it. Each base carries
   the neighbours it declares, as its `bases:` writes them, so a caller that
   needs the bases a folder may reach does not read `base.yaml` itself. */
function listed(){
  const own = registry();
  writeFileSync(join(own, BASE_FILE), text(own) + "\nlanguage: ru\n", "utf8");
  const near = base(join(scratch("work"), "with-neighbours"), "has-neighbours");
  writeFileSync(join(near, BASE_FILE),
                text(near) + "language: pt-BR\nbases:\n  next: next-door\n  far: far-away\n",
                "utf8");
  connect(HELD, near);
  const alone = base(join(scratch("work"), "alone"), "has-none");
  connect(HELD, alone, { name: "under-a-word" });
  const mute = join(scratch("work"), "mute");
  mkdirSync(dirname(join(mute, BASE_FILE)), { recursive: true });
  writeFileSync(join(mute, BASE_FILE), "types: [unclosed\n", "utf8");
  connect(HELD, mute, { name: "cannot-be-read" });

  const rows = listing(HELD);
  const row = (word: string) => rows.find((b) => b.name === word);
  ok("every connected base is listed, the connections base among them",
     JSON.stringify(rows.map((b) => b.name).sort())
       === JSON.stringify(["already-here", "cannot-be-read", "connections", "has-neighbours",
                           "under-a-word"]),
     JSON.stringify(rows.map((b) => b.name)));
  ok("a base says the word it is under, its own name, its root and its knowledge",
     JSON.stringify(row("under-a-word")) === JSON.stringify({ name: "under-a-word",
       declares: "has-none", root: alone, knowledge: [], neighbours: {}, language: "en",
       read_only: false, category: null, project: null, side: null }),
     JSON.stringify(row("under-a-word")));
  ok("and the neighbours it declares, link word to declared name",
     JSON.stringify(row("has-neighbours")?.neighbours)
       === JSON.stringify({ next: "next-door", far: "far-away" }),
     JSON.stringify(row("has-neighbours")));
  /* The registry sorts a base, and it does so also for one that cannot be read
     (ADR-0027). */
  const registryFile = join(HELD, BASE_FILE), asItWas = readFileSync(registryFile, "utf8");
  writeFileSync(registryFile, `${asItWas}\ncategories:\n  tools:\n    kite: {public: under-a-word, internal: cannot-be-read}\n`);
  const sortOf = (word: string) => {
    const { category, project, side } = listing(HELD).find((b) => b.name === word)!;
    return [category, project, side].join();
  };
  ok("a base says how it is sorted here", sortOf("under-a-word") === "tools,kite,public", sortOf("under-a-word"));
  ok("and so does one that cannot be read", sortOf("cannot-be-read") === "tools,kite,internal", sortOf("cannot-be-read"));
  /* Its place outlives the connection, and does not stand in the way of its end. */
  disconnect(HELD, "under-a-word");
  ok("a sorted base can be disconnected", !listing(HELD).some((b) => b.name === "under-a-word"));
  writeFileSync(registryFile, asItWas);
  /* Always there, so a caller reads one shape: an empty map, not a missing
     field, for a base that declares none. */
  ok("a base that declares none has an empty map, not a missing field",
     JSON.stringify(row("under-a-word")?.neighbours) === "{}", JSON.stringify(row("under-a-word")));
  /* The registry's `bases:` is what is connected here, by path (ADR-0006): it
     is what that base declares, so it is what is said, as it is written. */
  ok("the connections base declares what it connects",
     JSON.stringify(Object.keys(row("connections")?.neighbours ?? {}))
       === JSON.stringify(Object.keys(connected(HELD)).filter((word) => word !== "connections")),
     JSON.stringify(row("connections")));
  /* The language a base is written in, so a client that writes into it writes
     in that language without reading `base.yaml` itself (ADR-0019). The tag as
     the base declares it; English, the default, when it declares none. */
  ok("a base says the language it declares, the tag as it is written",
     row("has-neighbours")?.language === "pt-BR", JSON.stringify(row("has-neighbours")));
  ok("and English, the default, when it declares none",
     row("under-a-word")?.language === "en", JSON.stringify(row("under-a-word")));
  /* The connections base is a base, and its `language:` is the one its own text
     is written in, as its `bases:` is what it connects. */
  ok("the connections base says the language it declares",
     row("connections")?.language === "ru", JSON.stringify(row("connections")));
  const mute_ = row("cannot-be-read");
  ok("a base that cannot be read says why, with neither knowledge nor neighbours nor language",
     !!mute_ && "error" in mute_ && mute_.knowledge === null && mute_.neighbours === null
       && mute_.language === null,
     JSON.stringify(mute_));
}

function proposing(){
  registry();
  ok("a folder becomes a name", suggest(HELD, "/tmp/My Project") === "my-project");
  ok("and a folder that cannot become one still gets a name", suggest(HELD, "/tmp/---") === "base");
  connect(HELD, base(join(scratch("work"), "same-name"), "taken"), { name: "same-name" });
  ok("a name already in the list is stepped past, not collided with",
     suggest(HELD, join(scratch("work"), "same-name")) === "same-name-2",
     suggest(HELD, join(scratch("work"), "same-name")));
  /* A name the list only inherits is not taken: a folder called this would be
     offered `constructor-2`, stepping past a base nobody connected. */
  ok("and a name every object answers for is not one the list has taken",
     suggest(HELD, join(scratch("work"), "constructor")) === "constructor",
     suggest(HELD, join(scratch("work"), "constructor")));
  rejects("nor is it a line the list can take out",
          () => disconnect(HELD, "constructor"), "nothing is connected as 'constructor'");
}

adding();
handIndented();
registryWord();
refusing();
making();
orderOfWrites();
initialising();
routeWords();
removing();
saidHowever();
theListItself();
onABareMachine();
howThePathIsWritten();
listed();
proposing();

for (const dir of made) rmSync(dir, { recursive: true, force: true });
report();
