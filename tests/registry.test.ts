/* Which base a name means, and whose name it is.
 *
 *     node tests/registry.test.ts
 *
 * Two names live here and they are not the same name. The one a base is
 * connected under is a fact about this machine — the argument of a command, the
 * path `/<base>`, a row in the list. The one a base declares is a fact about the
 * base, and that is the one a project's `bases:` points at, because a project is
 * versioned and must assert nothing about a machine (ADR-0007).
 *
 * Where the two coincide for every base of a machine, the difference goes
 * unnoticed, which is why the fixtures below make them differ on purpose.
 */
import "./machine-guard.ts";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { baseAt, declared, declaring, named } from "../shell/registry.ts";
import { neighbourAt } from "../shell/read-base.ts";
import { connect, ok, report } from "./harness.ts";
import { REGISTRY } from "../shell/paths.ts";

/* The registry this run holds: the test machine's, which KBDD_HOME names. */
const HELD = REGISTRY;

const made: string[] = [];

/* A base whose only interesting property is the name it calls itself. */
function calling(itself: string){
  const root = join(mkdtempSync(join(tmpdir(), "kbdd-reg-")), "base");
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  writeFileSync(join(root, ".kbdd/data/base.yaml"),
                `name: ${itself}\ntypes:\n  - {id: index, label: Указатели}\n`
                + "default: index\nknowledge: []\n", "utf8");
  made.push(root);
  return root;
}

function byWhatItCallsItself(){
  const root = calling("neighbourly");
  connect("plugged-in-as-something-else", root);

  ok("a base is found by the name it declares",
     declared(HELD, "neighbourly") === root, String(declared(HELD, "neighbourly")));
  ok("and not by the name it happens to be connected under",
     declared(HELD, "plugged-in-as-something-else") === null,
     String(declared(HELD, "plugged-in-as-something-else")));
  /* The connection word has its own answer: local addressing stands,
     and is only not what projects point at. */
  ok("while the connection name still answers a lookup by connection",
     named(HELD, "plugged-in-as-something-else") === root,
     String(named(HELD, "plugged-in-as-something-else")));
}

function twoClaimingOne(){
  connect("first", calling("twin"));
  connect("second", calling("twin"));

  ok("two bases claiming one name resolve to neither",
     declared(HELD, "twin") === null, String(declared(HELD, "twin")));
  /* Refusing is only half of it. «Nobody declares this» and «two do» are
     different circumstances, and the caller has to be able to say which. */
  ok("and both are named, so the two circumstances can be told apart",
     declaring(HELD, "twin").found.length === 2, JSON.stringify(declaring(HELD, "twin")));
  ok("a name nobody declares is empty rather than ambiguous",
     declaring(HELD, "nobody-declares-this").found.length === 0,
     JSON.stringify(declaring(HELD, "nobody-declares-this")));
}

/* The third circumstance, and the one easiest to leave silent.
 *
 * A base on this machine that cannot be parsed declares nothing — which is not
 * the same as nobody declaring the name. Reported, so a caller can tell «that
 * neighbour is not here» from «I could not ask everybody»: the first is a
 * circumstance, the second means the answer is worth nothing. */
function oneThatCannotSayItsName(){
  const broken = calling("readable-for-now");
  writeFileSync(join(broken, ".kbdd/data/base.yaml"), "name: NOT a name\n", "utf8");
  connect("cannot-be-read", broken);

  const said = declaring(HELD, "anything-at-all");
  ok("a base that cannot be read declares nothing",
     said.found.length === 0, JSON.stringify(said.found));
  ok("but it is reported rather than skipped",
     said.unreadable.length === 1, JSON.stringify(said.unreadable));
  ok("under the word it is connected as, so a person can find it",
     said.unreadable[0]?.word === "cannot-be-read", JSON.stringify(said.unreadable[0]));
  ok("and with what went wrong, so the report is actionable",
     /name/i.test(said.unreadable[0]?.why ?? ""), said.unreadable[0]?.why);
  /* The walk does not die on it: every other base still answers. A sweep that
     threw here would take the readable bases' answers with it. */
  ok("while a readable base connected beside it still answers",
     declared(HELD, "neighbourly") !== null, String(declared(HELD, "neighbourly")));
}

/* The other half of the rule, and the half nothing else here asks about.
 *
 * A project names a neighbour; the registry names a path, because it is the one
 * file that is about this machine (ADR-0006). The branch that reads a path is
 * otherwise exercised only by a real `~/.kbdd/connections`, which computes
 * measurements — a test registry declares none — so without this, replacing it
 * with the project's rule breaks nothing here and breaks the machine. */
function theRegistrySpeaksPaths(){
  const root = calling("declared-name-nobody-uses-here");
  connect("by-path", root);
  const registry = join(resolve(process.env.KBDD_HOME!), "connections");

  ok("the registry resolves a neighbour by the path it wrote down",
     neighbourAt(HELD, registry, root) === root, String(neighbourAt(HELD, registry, root)));
  /* And not by what that base calls itself: the registry never writes names. */
  ok("and not by the name that base declares",
     neighbourAt(HELD, registry, "declared-name-nobody-uses-here") !== root,
     String(neighbourAt(HELD, registry, "declared-name-nobody-uses-here")));
}

/* Which base the command meant, of three possible answers.
 *
 * `check --all` prints the name a base declares (ADR-0007), and the command
 * takes one back: knowing only a path and a connection name, the tool would
 * print words nobody can type. The third answer goes last, and the order is
 * forced rather than chosen — it takes no word from the two answers before it,
 * and fires only where there would otherwise be a refusal.
 */
function whichBaseWasMeant(){
  const theirs = calling("clone-calls-itself-this");
  connect("their-clone", theirs);

  ok("a base answers to the name it declares",
     baseAt(HELD, "clone-calls-itself-this") === theirs,
     String(baseAt(HELD, "clone-calls-itself-this")));
  ok("and still answers to the word it is connected under",
     baseAt(HELD, "their-clone") === theirs, String(baseAt(HELD, "their-clone")));
  ok("and to its path, which is neither of those",
     baseAt(HELD, theirs) === theirs, String(baseAt(HELD, theirs)));

  /* The collision, and the whole reason the order is declared. The local
     word was chosen by the person at this machine; the declared one by somebody
     else's project. On this machine the local word wins — the same argument
     that already puts the disk first. */
  const mine = calling("unremarkable");
  connect("overlapping", mine);
  const stranger = calling("overlapping");
  connect("stranger", stranger);

  ok("a word that is a connection here and a declared name elsewhere means the connection",
     baseAt(HELD, "overlapping") === mine, String(baseAt(HELD, "overlapping")));
  ok("and the base that declares it is still reachable by its own connection",
     baseAt(HELD, "stranger") === stranger, String(baseAt(HELD, "stranger")));

  /* Two bases calling themselves one thing resolve to neither, exactly as a
     project's neighbour does. A guess between them would be worse than the
     refusal, and the refusal has words of its own to say (ADR-0007). */
  connect("one", calling("both-say-this"));
  connect("other", calling("both-say-this"));
  ok("a name two bases declare resolves to neither",
     baseAt(HELD, "both-say-this") === null, String(baseAt(HELD, "both-say-this")));
  ok("and a name nobody knows at all is still nothing",
     baseAt(HELD, "nobody-said-this-ever") === null,
     String(baseAt(HELD, "nobody-said-this-ever")));
  /* Nor a name every object answers for. In a list of what is connected kept as
     a plain object, `toString` would be found — a function where a root
     should be, and `kbdd check toString` would die in path.join. */
  for (const word of ["toString", "constructor", "__proto__"]){
    ok(`and ${word}, which the list only inherits, is nothing too`,
       baseAt(HELD, word) === null, String(baseAt(HELD, word)));
    ok(`and is no neighbour either: ${word}`, named(HELD, word) === null, String(named(HELD, word)));
  }
}

byWhatItCallsItself();
twoClaimingOne();
theRegistrySpeaksPaths();
whichBaseWasMeant();
/* Last: it leaves an unreadable base connected, and every test above asks the
   same registry. */
oneThatCannotSayItsName();
for (const root of made) rmSync(join(root, ".."), { recursive: true, force: true });
report();
