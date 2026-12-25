/* The base, as an agent reaches it.
 *
 *     node tests/mcp.test.ts
 *
 * Two levels, because there are two things to be wrong about. The tools are
 * asked directly, which is where the rules live; the handshake is asked over a
 * real pipe once, which is where the protocol lives. Nothing here needs a
 * browser.
 *
 * The refusals are most of this file, and that is the point of the shell: what
 * the build would refuse afterwards, it refuses before the file changes.
 */
import "./machine-guard.ts";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync }
  from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { Inspected } from "../shell/built.ts";
import type { Entry } from "../core/connection-screen.ts";

/* What `check` answers for one base, in the contract's words. */
type InspectedOnWire = Omit<Inspected, "readOnly" | "staleReadings" | "noSection">
  & { read_only: boolean; stale_readings: string[]; no_section: [string, string][] };
import { listing } from "../shell/connections.ts";
import { TOOLS, methods } from "../shell/mcp.ts";
import { BASE_FILE, DATA, REGISTRY } from "../shell/paths.ts";
import { connect, ok, report } from "./harness.ts";
import { strangers, validate } from "./schema.ts";

const CONFIG = `# Что база знает о себе.
name: scratch
types:
  - {id: note, label: Заметки}
  - {id: adr, label: Решения}
default: note
knowledge:
  - kb
`;

/* A floor of its own above each base, because one of the tests below is about
   what must *not* appear above it. Made straight in the temporary directory,
   that assertion reads a place every other run also writes to — and fails
   on a file another run left there, which is a true fact about the wrong
   directory. */
function base(files: Record<string, string>, config = CONFIG){
  const root = join(mkdtempSync(join(tmpdir(), "kbdd-mcp-")), "base");
  mkdirSync(dirname(join(root, BASE_FILE)), { recursive: true });
  writeFileSync(join(root, BASE_FILE), config, "utf8");
  for (const [rel, text] of Object.entries(files)){
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text, "utf8");
  }
  return root;
}

const NOTES = {
  "kb/README.md": "---\ntype: note\n---\n\n# Черновая база\n\n[Решение](one.md)\n",
  "kb/one.md": "---\ntype: adr\nstatus: accepted\n---\n\n# Одно\n",
  "elsewhere/loose.md": "# Не объявлено\n",
};

/* A diagram drawn into one of the notes: the one built artefact a base of notes
   can have, for the tests that need the build to make something. */
const DRAWN = { [`${DATA}/graphs/g.yaml`]: "id: g\ntitle: G\ntarget_note: kb/one.md\nnodes:\n  - {id: a, label: A}\n" };

/* What each tool answers with, as far as these checks read it: the shapes the
   tools' descriptions promise, written once and named by the tool. The shell
   builds its answers as JSON text, so nothing on its side declares them. */
interface Row { name: string | null; declares?: string | null; root: string; knowledge: string[] | null;
               neighbours?: Record<string, string> | null; language?: string | null; error?: string }
interface Answers {
  notes: { notes: { path: string; type: string | null; status: string; title: string }[] };
  note: { path: string; text: string };
  bases: { bases: Row[] };
  vocabulary: { types: unknown[]; default: string | null; strict: boolean; required: unknown };
  knowledge: { knowledge: { path: string; notes: number | null; error?: string }[] };
  links: { links: { target: string; base: string | null; resolved: string | null; exists: boolean }[] };
  /* The tool's answer in the contract's words, not the walk's own type. */
  inside: { at: string; parent: string | null; entries: Entry[]; error?: string };
  check: { bases: (Partial<InspectedOnWire> & Row & { absent?: true })[] };
  save_note: { written: string; created: boolean; type: string; notices: string[]; rebuilt: string[];
               check?: InspectedOnWire; unbuilt?: string };
  declare: { knowledge: string[] };
  undeclare: { knowledge: string[] };
  connect: { connected: string; root: string; bases?: string[]; no?: string };
  disconnect: { disconnected: string; root: string; bases?: string[]; no?: string };
}
type Args = Record<string, unknown>;
interface Called { content: { type: string; text: string }[]; isError: boolean;
                   structuredContent?: Record<string, unknown> }

const call = async (name: string, args: Args) => {
  const answered = await methods["tools/call"]({ name, arguments: args }) as Called;
  return { text: answered.content[0].text, bad: answered.isError,
           structured: answered.structuredContent };
};

/* Every answer a test reads is also held to the contract: it fits the
   shape its tool declares, and its text is that same object written out, so
   the two blocks a client may read cannot say different things. `note` alone
   keeps the file as its text, because that is what an agent reads. */
const CONTRACT_FAILS: string[] = [];
const keeps = (name: string, { text, bad, structured }: Awaited<ReturnType<typeof call>>) => {
  const schema = TOOLS.find((t) => t.name === name)?.outputSchema;
  const why = bad ? `refused: ${text}`
    : !structured && name !== "note" ? "no structured answer"
    : schema ? validate(schema, structured) : null;
  if (why) CONTRACT_FAILS.push(`${name}: ${why}`);
  if (!bad && structured && text !== JSON.stringify(structured, null, 2))
    CONTRACT_FAILS.push(`${name}: its text is not its structured answer written out`);
};
const asked = async <K extends keyof Answers>(name: K, args: Args): Promise<Answers[K]> => {
  const answered = await call(name, args);
  keeps(name, answered);
  return answered.structured as Answers[K];
};

const made: string[] = [];
const scratch = (files: Record<string, string>, config?: string) => {
  const root = base(files, config);
  made.push(dirname(root));
  return root;
};

/* Which base the agent meant. The same three answers the command takes, by the
   same rule, so «which base» does not mean two things depending on the way in.
   The third — the name a base declares — is why this exists: `check` answers
   with declared names, and an agent reading one back must be able to use it
   (ADR-0007). */
async function whichBase(){
  const own = scratch(NOTES, `${CONFIG.replace("name: scratch", "name: calls-itself-this")}`);
  connect("connected-as-something-else", own);
  const found = (await asked("notes", { base: "calls-itself-this" })).notes;
  ok("a base answers to the name it declares, not only to the word connecting it",
     Array.isArray(found) && found.length === 2, JSON.stringify(found));

  /* The list says both words, as the command's list does: the connecting word
     is how this machine addresses a base, the declared one is what a neighbour
     writes and what `check` prints in a terminal (ADR-0007). With the first
     alone, an agent reading that output meets a name the list does not have.
     A base declaring none says `null` rather than borrowing the word, because
     telling the two apart is the whole of what the field is for. */
  connect("declares-nothing-here", scratch(NOTES, CONFIG.replace("name: scratch\n", "")));
  const listed = (await asked("bases", {})).bases;
  const row = (word: string) => listed.find((b) => b.name === word);
  ok("the list says what a base calls itself beside the word connecting it",
     row("connected-as-something-else")?.declares === "calls-itself-this",
     JSON.stringify(row("connected-as-something-else")));
  ok("and a base that declares no name says none",
     row("declares-nothing-here")?.declares === null,
     JSON.stringify(row("declares-nothing-here")));

  /* The neighbours each base declares, so a caller that needs the bases a
     folder may reach asks the list rather than reading `base.yaml` by a rule
     of its own. Link word to declared name, as `bases:` writes it;
     an empty map for a base that declares none, so the field is always there. */
  connect("declares-neighbours",
          scratch(NOTES, `${CONFIG}bases:\n  near: next-door\n  far: far-away\n`));
  const withNeighbours = (await asked("bases", {})).bases;
  ok("the list says the neighbours a base declares, by link word",
     JSON.stringify(withNeighbours.find((b) => b.name === "declares-neighbours")?.neighbours)
       === JSON.stringify({ near: "next-door", far: "far-away" }),
     JSON.stringify(withNeighbours.find((b) => b.name === "declares-neighbours")));
  ok("and an empty map for a base that declares none",
     JSON.stringify(row("declares-nothing-here")?.neighbours) === "{}",
     JSON.stringify(row("declares-nothing-here")));
  /* The language each base declares, so a client writes into a base in its
     language by the contract, not by reading `base.yaml` (ADR-0019). */
  connect("declares-a-language",
          scratch(NOTES, `${CONFIG}language: de\n`));
  const withLanguage = (await asked("bases", {})).bases;
  ok("the list says the language a base declares, as it declares it",
     withLanguage.find((b) => b.name === "declares-a-language")?.language === "de",
     JSON.stringify(withLanguage.find((b) => b.name === "declares-a-language")));
  ok("and English for a base that declares none",
     row("declares-nothing-here")?.language === "en", JSON.stringify(row("declares-nothing-here")));
  /* One answer for both shells: the command's `bases --json` prints the same
     function's rows. */
  ok("and the list is the one the command prints",
     JSON.stringify(withLanguage) === JSON.stringify(listing(REGISTRY)),
     JSON.stringify(withLanguage));

  /* Two claiming one name is not the same circumstance as nobody answering, and
     an agent told the wrong one of the two goes looking in the wrong place. */
  connect("twin-one", scratch(NOTES, CONFIG.replace("name: scratch", "name: both-claim-this")));
  connect("twin-two", scratch(NOTES, CONFIG.replace("name: scratch", "name: both-claim-this")));
  const many = await call("notes", { base: "both-claim-this" });
  ok("two bases claiming one name are refused, and the refusal says which trouble it is",
     many.bad && many.text.includes("two bases") && many.text.includes("both-claim-this"),
     many.text);

  const none = await call("notes", { base: "nobody-claims-this" });
  ok("and a word nobody answers to is refused in its own words",
     none.bad && !none.text.includes("two bases"), none.text);
}

async function reading(){
  const root = scratch(NOTES);

  const notes = (await asked("notes", { base: root })).notes;
  ok("notes are the declared knowledge and nothing else",
     JSON.stringify(notes.map((n) => n.path)) === '["kb/README.md","kb/one.md"]',
     JSON.stringify(notes.map((n) => n.path)));

  const one = await call("note", { base: root, path: "kb/one.md" });
  ok("a note comes back as it is on disk", one.text.includes("# Одно") && !one.bad);

  const missing = await call("note", { base: root, path: "kb/нет.md" });
  ok("a note that is not there is a refusal the agent reads, not a crash",
     missing.bad && missing.text.includes("no such note"), missing.text);

  /* Reading follows the rule writing follows: what the base declared as
     knowledge, and nothing else of the project — a key file, `.env` or the
     tool's own config are not notes. */
  for (const path of ["elsewhere/loose.md", ".kbdd/data/base.yaml"]){
    const beyond = await call("note", { base: root, path });
    ok(`note refuses ${path}, which is not declared knowledge`,
       beyond.bad && beyond.text.includes("not under anything this base declared"), beyond.text);
  }
  /* A file under declared knowledge that is no note is not read either:
     only notes are read, as only notes are written. */
  writeFileSync(join(root, "kb/settings.json"), '{"token": "x"}', "utf8");
  for (const tool of ["note", "links"]){
    const other = await call(tool, { base: root, path: "kb/settings.json" });
    ok(`${tool} refuses a file of the knowledge that is no note`,
       other.bad && other.text.includes("not a note") && !other.text.includes("token"), other.text);
  }
  rmSync(join(root, "kb/settings.json"));
  const unlisted = await call("links", { base: root, path: "elsewhere/loose.md" });
  ok("and so does links", unlisted.bad && unlisted.text.includes("not under anything this base declared"),
     unlisted.text);

  const vocab = await asked("vocabulary", { base: root });
  ok("the vocabulary says what a note may be, and that the base is strict",
     vocab.strict === true && vocab.default === "note" && vocab.types.length === 2,
     JSON.stringify(vocab));

  const knowledge = (await asked("knowledge", { base: root })).knowledge;
  ok("declared knowledge comes back with what each path comes to",
     JSON.stringify(knowledge) === '[{"path":"kb","notes":2}]', JSON.stringify(knowledge));

  const links = (await asked("links", { base: root, path: "kb/README.md" })).links;
  ok("a link says where it lands and whether it is there",
     links.length === 1 && links[0].resolved === "kb/one.md" && links[0].exists === true,
     JSON.stringify(links));
  /* A link into a neighbour that is not on this machine is not there: nothing
     here can be asked about it. */
  const far = scratch({ "kb/a.md": "---\ntype: note\n---\n\n# A\n\n[там](away:kb/a.md)\n" },
                      `${CONFIG}bases:\n  away: nowhere-on-this-machine\n`);
  const reaching = (await asked("links", { base: far, path: "kb/a.md" })).links;
  ok("a link into a neighbour not on this machine is not there",
     reaching.length === 1 && reaching[0].base === "away" && reaching[0].exists === false, JSON.stringify(reaching));
  /* By the rule `check` uses: a link in another case than the file's is broken
     there, on a disk that ignores case too, so it is not there here either. */
  const cased = scratch({ "kb/a.md": "---\ntype: note\n---\n\n# A\n\n[b](B.md)\n", "kb/b.md": "# B\n" });
  const casedLinks = (await asked("links", { base: cased, path: "kb/a.md" })).links;
  ok("a link in another case than the file's is not there, as check says",
     casedLinks.length === 1 && casedLinks[0].exists === false, JSON.stringify(casedLinks));

  /* A declared path that is gone stops the build. Said here rather than left to
     be discovered as a failure with no obvious cause. */
  const broken = scratch({ "kb/a.md": "---\ntype: note\n---\n\n# A\n" },
                         CONFIG.replace("  - kb\n", "  - kb\n  - gone\n"));
  const said = (await asked("knowledge", { base: broken })).knowledge;
  ok("a declared path that is not on disk is reported rather than thrown",
     said[1].notes === null && said[1].error!.includes("gone"), JSON.stringify(said));
}

/* The one walk that looks past what the base declared. Everything else in this
   shell reads the declaration; this is how somebody finds out what there is to
   declare, which is the whole of what a freshly connected project needs. */
async function walking(){
  const root = scratch({ ...NOTES, "docs/deep/a.md": "# A\n", "docs/b.md": "# B\n",
                         "src/main.rs": "fn main(){}\n" });

  const here = await asked("inside", { base: root });
  ok("folders and notes both, because a declared path may be either",
     JSON.stringify(here.entries.map((e) => e.name))
     === '["docs","elsewhere","kb","src"]', JSON.stringify(here.entries.map((e) => e.name)));
  /* Counted through, not just at the top: `docs` holds one note and a folder
     holding another. */
  ok("a folder says how many notes are under it, however deep",
     here.entries.find((e) => e.name === "docs")!.notes === 2,
     JSON.stringify(here.entries));
  /* Zero and present, rather than hidden. A folder with no markdown may still be
     on the way to one that has some. */
  ok("a folder with no markdown is offered anyway, saying zero",
     here.entries.find((e) => e.name === "src")!.notes === 0);
  /* The tool's own place, and the editor's swap files. The walk that reads
     knowledge skips these too, so offering one would offer a path that comes
     back empty. */
  ok("the tool's own place is not among them",
     !here.entries.some((e) => e.name.startsWith(".")), JSON.stringify(here.entries));
  ok("the root has nowhere above it", here.at === "" && here.parent === null);

  const deeper = await asked("inside", { base: root, at: "docs" });
  ok("going in gives the way back out", deeper.at === "docs" && deeper.parent === "");

  /* Answered with the root rather than refused: the walk is a view, and the
     refusal that matters happens when something is declared. */
  const outside = await asked("inside", { base: root, at: "../.." });
  ok("it cannot be asked about somewhere else on the disk", outside.at === "",
     JSON.stringify(outside.at));

  /* And the point of all of it, end to end: nothing declared, then something. */
  ok("a base declares nothing to begin with", (await asked("notes", { base: root })).notes.length === 2);
  await asked("declare", { base: root, path: "docs" });
  ok("and reading it after declaring finds what the walk had shown",
     (await asked("notes", { base: root })).notes.length === 4,
     JSON.stringify((await asked("notes", { base: root })).notes.map((n) => n.path)));
}

async function refusing(){
  const root = scratch(NOTES);
  const save = (path: string, text: string) => call("save_note", { base: root, path, text });

  /* Reading stays inside the base as writing does: a file above it
     is somebody else's, whatever the agent was told to open. The file is made
     next to the base, so a read that climbed would find it. */
  writeFileSync(join(dirname(root), "secret.md"), "# Не ваше\n", "utf8");
  for (const tool of ["note", "links"]){
    const climbed = await call(tool, { base: root, path: "../secret.md" });
    ok(`${tool} refuses a path that climbs out of the base`,
       climbed.bad && climbed.text.includes("climbs out of the base"), climbed.text);
    const absolute = await call(tool, { base: root, path: join(dirname(root), "secret.md") });
    ok(`${tool} refuses an absolute path`,
       absolute.bad && absolute.text.includes("not base-relative"), absolute.text);
  }

  /* The string rule passes a path through a symbolic link inside the base, and
     the link leads where it leads: the disk is asked too, for reading and for
     writing. */
  symlinkSync(dirname(root), join(root, "kb/up"));
  for (const tool of ["note", "links"]){
    const linked = await call(tool, { base: root, path: "kb/up/secret.md" });
    ok(`${tool} refuses a path through a link out of the base`,
       linked.bad && linked.text.includes("does not resolve inside the base"), linked.text);
  }
  const through = await save("kb/up/planted.md", "---\ntype: note\n---\n\n# A\n");
  ok("save_note refuses a path through a link out of the base",
     through.bad && through.text.includes("does not resolve inside the base")
     && !existsSync(join(dirname(root), "planted.md")), through.text);
  /* A link out met inside declared knowledge is not read: the notes an agent
     is given are the base's own, and `check` names the link it skipped. The
     view of the disk is not taken through it either. */
  symlinkSync(join(dirname(root), "secret.md"), join(root, "kb/leak.md"));
  const listed = (await asked("notes", { base: root })).notes.map((n) => n.path);
  ok("notes leaves out a note behind a link out of the base",
     !listed.includes("kb/leak.md"), JSON.stringify(listed));
  const [checked] = (await asked("check", { base: root })).bases;
  ok("and check names the link it did not read",
     JSON.stringify(checked.outside) === '["kb/leak.md","kb/up"]', JSON.stringify(checked));
  const viewed = await asked("inside", { base: root, at: "kb/up" });
  ok("inside is not walked through a link out of the base", viewed.at === "", JSON.stringify(viewed));
  rmSync(join(root, "kb/leak.md"));
  rmSync(join(root, "kb/up"));

  const wrongType = await save("kb/new.md", "---\ntype: recipe\n---\n\n# Не тот тип\n");
  ok("a type outside the declared vocabulary is refused before the file changes",
     wrongType.bad && wrongType.text.includes("recipe"), wrongType.text);

  const dangling = await save("kb/new.md", "---\ntype: note\n---\n\n# A\n\n[никуда](нет.md)\n");
  ok("a link that leads nowhere is refused, and the target is named",
     dangling.bad && dangling.text.includes("нет.md"), dangling.text);

  /* A section is looked for where the note is: in another note of the base,
     read from disk, and in the text being written when the link names the
     note itself. */
  const lostSection = await save("kb/new.md", "---\ntype: note\n---\n\n# A\n\n[одно](one.md#нет-такого)\n");
  ok("a link to a section the note does not have is refused, and the target is named",
     lostSection.bad && lostSection.text.includes("one.md#нет-такого"), lostSection.text);
  const lostHere = await save("kb/new.md", "---\ntype: note\n---\n\n# A\n\n[здесь](#нет-такого)\n");
  ok("and so is one to a section the note being written does not have",
     lostHere.bad && lostHere.text.includes("#нет-такого"), lostHere.text);
  const foundSection = await save("kb/new.md",
    "---\ntype: note\n---\n\n# A\n\n## Часть\n\n[одно](one.md#Одно) [здесь](#часть)\n");
  ok("a link to a section that is there is written", !foundSection.bad, foundSection.text);
  rmSync(join(root, "kb/new.md"));

  const outside = await save("elsewhere/new.md", "---\ntype: note\n---\n\n# A\n");
  ok("a path the project never declared as knowledge is refused",
     outside.bad && outside.text.includes("declared as knowledge"), outside.text);

  /* `kb/../../escape.md` is the one that matters: it starts with a declared
     path, so the knowledge check reads it as inside, and it lands two levels
     above the base. Without a rule about `..` nothing else stops it — the plain
     `../escape.md` is caught by the knowledge check and says nothing about
     whether climbing is refused at all. */
  for (const [name, path] of [["climbing out", "../escape.md"],
                              ["climbing out from inside declared knowledge",
                               "kb/../../escape.md"],
                              ["absolute", "/etc/passwd.md"],
                              ["not a note", "kb/notes.txt"]]){
    const no = await save(path, "---\ntype: note\n---\n\n# A\n");
    ok(`rejects: a path ${name}`, no.bad, no.text);
  }
  ok("and nothing was written above the base",
     !existsSync(join(root, "..", "escape.md")));

  ok("and nothing of all that reached the disk",
     JSON.stringify((await asked("notes", { base: root })).notes.map((n) => n.path))
     === '["kb/README.md","kb/one.md"]');

  const unknown = await (methods["tools/call"]({ name: "нет-такого", arguments: {} }) as Promise<unknown>)
    .then(() => null, (err: { code?: number }) => err);
  ok("a tool nobody has is the protocol's fault and not a tool's refusal",
     unknown && unknown.code === -32602, String(unknown));
}

async function writing(){
  /* It draws a diagram into a note so that a rebuild has something to make. A
     base of notes alone derives nothing, because kb.html is not part of a
     build (ADR-0018), and «rebuilt» would be empty whether the write rebuilt
     anything or not. */
  const root = scratch({ ...NOTES, ...DRAWN });
  /* A note is replaced whole, by a new file renamed into place, so a
     write that stops halfway leaves the old note and not half of a new one.
     A new inode is what a rename leaves and a write in place does not. */
  const drawnBefore = statSync(join(root, "kb/one.md")).ino;

  const made_ = await asked("save_note",
    { base: root, path: "kb/two.md", text: "---\ntype: adr\n---\n\n# Два\n\n[к одному](one.md)\n" });
  ok("a note is created inside declared knowledge", made_.created === true && made_.type === "adr",
     JSON.stringify(made_));
  ok("and the base is rebuilt, so nothing is left stale",
     made_.rebuilt.length > 0 && made_.check?.drift.length === 0, JSON.stringify(made_.rebuilt));
  ok("the check that follows is green",
     made_.check?.broken.length === 0 && made_.check?.unmet.length === 0,
     JSON.stringify(made_.check));
  /* These notes are Russian and the base declares no language. */
  ok("and says the notes are in another base language than the declared one",
     JSON.stringify(made_.check?.language) === '{"declared":"en","notes":"ru"}', JSON.stringify(made_.check));
  /* A base declares any language tag, and the notice names it as it is
     declared; a language the measure cannot tell carries no notice. Both
     answers are held to the contract by `asked`. */
  const [regional] = (await asked("check", { base: scratch(NOTES, `${CONFIG}language: en-GB\n`) })).bases;
  ok("the notice names a declared tag with a region as it is declared",
     JSON.stringify(regional.language) === '{"declared":"en-GB","notes":"ru"}', JSON.stringify(regional));
  const [german] = (await asked("check", { base: scratch(NOTES, `${CONFIG}language: de\n`) })).bases;
  ok("and a base in a language the measure cannot tell carries none", german.language === undefined, JSON.stringify(german));
  ok("the rebuilt note is replaced whole, not written over", statSync(join(root, "kb/one.md")).ino !== drawnBefore);
  const savedBefore = statSync(join(root, "kb/two.md")).ino;
  await asked("save_note", { base: root, path: "kb/two.md", text: "---\ntype: adr\n---\n\n# Два снова\n" });
  ok("a note saved again is replaced whole, not written over", statSync(join(root, "kb/two.md")).ino !== savedBefore);
  ok("and no temporary file is left beside it", !readdirSync(join(root, "kb")).some((n) => n.endsWith(".tmp")),
     readdirSync(join(root, "kb")).join());

  /* Legal and still worth saying. This is the class that exists nowhere else:
     `check` cannot object, because nothing is broken. */
  const quiet = await asked("save_note",
    { base: root, path: "kb/three.md", text: "# Без типа\n" });
  ok("a note that declares no type is told which one it took",
     quiet.type === "note" && quiet.notices.some((n) => n.includes("default")),
     JSON.stringify(quiet.notices));

  /* The third member of that class, and the one easiest to leave out:
     `check` reds on it, and with the field made for saying silent the answer
     calls itself clean while its own `check` block names the note just
     written. Two notes are open here, for different reasons, so a notice that
     reports the base instead of the write is caught by its words and not only
     by its count. */
  const closes = scratch(
    { ...NOTES,
      "kb/old.md": "---\ntype: adr\nstatus: superseded\n---\n\n# Старое\n"
                   + "\n## Чем закрыт\n\nничем\n" },
    `${CONFIG}required:\n  - when: {status: [superseded]}\n`
    + "    section: Чем закрыт\n    backlink: true\n");
  const shut = await asked("save_note",
    { base: closes, path: "kb/newer.md",
      text: "---\ntype: adr\nstatus: superseded\n---\n\n# Новое\n" });
  ok("a note closed without saying what closed it is said, not swallowed",
     JSON.stringify(shut.notices) === '["is superseded and has no «Чем закрыт»"]',
     JSON.stringify(shut.notices));
  ok("and only this note: a base's other open notes are not this write's to answer for",
     shut.check?.unmet.length === 2, JSON.stringify(shut.check?.unmet));

  /* And the note a write leaves open without ever touching it: writing the
     closer while it stays silent about what it closes moves the complaint onto
     the other note entirely. Said with that note's name in front, because
     `why` alone would read as a sentence about the file just written. */
  const pair = scratch(
    { "kb/a.md": "---\ntype: adr\nstatus: superseded\n---\n\n# А\n"
                 + "\n## Чем закрыт\n\n[Б](b.md)\n",
      "kb/b.md": "---\ntype: adr\nstatus: accepted\n---\n\n# Б\n\nЗаменяет [А](a.md).\n" },
    `${CONFIG}required:\n  - when: {status: [superseded]}\n`
    + "    section: Чем закрыт\n    backlink: true\n");
  const silent = await asked("save_note",
    { base: pair, path: "kb/b.md",
      text: "---\ntype: adr\nstatus: accepted\n---\n\n# Б\n\nбез обратной ссылки\n" });
  ok("a note left open by this write is said too, though the write never touched it",
     JSON.stringify(silent.notices) === '["kb/a.md: kb/b.md does not name it back"]',
     JSON.stringify(silent.notices));

  /* Both at once, and told apart by whether the name is in front. */
  const two = await asked("save_note",
    { base: pair, path: "kb/b.md",
      text: "---\ntype: adr\nstatus: superseded\n---\n\n# Б\n\nни назад, ни о себе\n" });
  ok("its own fault and somebody else's are both said, and only one carries a name",
     JSON.stringify(two.notices)
     === '["kb/a.md: kb/b.md does not name it back",'
       + '"is superseded and has no «Чем закрыт»"]',
     JSON.stringify(two.notices));

  /* And the other half of the same rule, which is where the two behaviours
     part. A demand the writing hand can satisfy by itself refuses before the
     file changes — «a declared rule refuses, a test only reports», the argument
     for declaring over testing (ADR-0011). Only
     `backlink` cannot, because the note that closes another is written by
     whoever gets there, possibly later (ADR-0010). */
  const owed = scratch(NOTES,
    `${CONFIG}required:\n  - when: {type: adr}\n    label: Область\n`);
  const short = await call("save_note",
    { base: owed, path: "kb/new.md",
      text: "---\ntype: adr\nstatus: accepted\n---\n\n# Новое\n\nбез строки\n" });
  ok("a note missing what the base requires of it is refused, not written",
     short.bad && short.text.includes("Область"), short.text);
  ok("and the file is not on disk afterwards",
     !existsSync(join(owed, "kb/new.md")));
  /* The value is never read, so the demand is met by prose the tool cannot
     parse — which is the whole reason it checks presence (ADR-0010). */
  const carried = await asked("save_note",
    { base: owed, path: "kb/new.md",
      text: "---\ntype: adr\nstatus: accepted\n---\n\n# Новое\n"
            + "\n- Область: ссылки и карта. Это решение о том, где они встречаются\n" });
  ok("and the same note carrying it goes in, whatever the value says",
     carried.written === "kb/new.md" && carried.created === true,
     JSON.stringify(carried));

  /* A link into a base this machine does not have, arrived at from the writing
     side. Not the refusal — the note is right and the machine is short a
     project — and not silence either, which is the whole of ADR-0008. */
  /* A name nobody connected here, which is the only way to be out of reach:
     a project names its neighbours and the registry answers, so «not on this
     machine» is a name with no answer rather than a path with no folder. */
  const lone = scratch(NOTES, `${CONFIG}bases:\n  far: never-connected\n`);
  const far = await asked("save_note",
    { base: lone, path: "kb/far.md",
      text: "---\ntype: note\n---\n\n# Туда\n\n[там](far:kb/x.md)\n" });
  ok("a link into a base that is not here does not refuse the write",
     far.created === true, JSON.stringify(far));
  ok("and it is said, naming the base nothing here could reach",
     far.notices.length === 1 && far.notices[0].includes("'far'")
     && far.notices[0].includes("no base connected here declares that name")
     && !far.notices[0].includes("not on this machine"), JSON.stringify(far.notices));
  ok("and the check that follows calls it unchecked, not broken",
     far.check?.broken.length === 0 && far.check?.unchecked.length === 1,
     JSON.stringify(far.check));

  const again = await asked("save_note",
    { base: root, path: "kb/two.md", text: "---\ntype: adr\n---\n\n# Два, правленое\n" });
  ok("writing over a note that exists is not creating one", again.created === false);
  ok("and the text is what was sent",
     readFileSync(join(root, "kb/two.md"), "utf8").includes("правленое"));

  /* The rebuild can fail for a reason elsewhere in the base: a diagram meant for
     a note nobody wrote. The note is on disk by then, and an error answer would
     tell the agent it was not, so it writes again or gives up on a note that
     exists. The answer says both: written, and not rebuilt, and why. */
  const stuck = scratch({ ...NOTES, [`${DATA}/graphs/g.yaml`]:
    "id: g\ntitle: G\ntarget_note: kb/nobody-wrote-this.md\nnodes:\n  - {id: a, label: A}\n" });
  const unbuilt = await asked("save_note",
    { base: stuck, path: "kb/two.md", text: "---\ntype: adr\n---\n\n# Два\n" });
  ok("a note whose rebuild fails is still answered as written",
     unbuilt?.written === "kb/two.md" && existsSync(join(stuck, "kb/two.md")), JSON.stringify(unbuilt));
  ok("and the answer says the rebuild failed, and why",
     unbuilt?.unbuilt?.includes("nobody-wrote-this.md") && unbuilt.rebuilt.length === 0 && !unbuilt.check,
     JSON.stringify(unbuilt));
}

async function declaring(){
  const root = scratch(NOTES);
  const before = readFileSync(join(root, BASE_FILE), "utf8");

  const after = await asked("declare", { base: root, path: "elsewhere" });
  ok("a path is declared and comes back in the list",
     JSON.stringify(after.knowledge) === '["kb","elsewhere"]', JSON.stringify(after));
  ok("and the comment at the top of the hand-written file is still there",
     readFileSync(join(root, BASE_FILE), "utf8").includes("# Что база знает о себе."));

  const nowhere = await call("declare", { base: root, path: "нет-такой-папки" });
  ok("a path that is not in the base is refused", nowhere.bad, nowhere.text);

  const off = await asked("undeclare", { base: root, path: "elsewhere" });
  ok("undeclaring takes it out again", JSON.stringify(off.knowledge) === '["kb"]');
  ok("and leaves exactly the file that was there",
     readFileSync(join(root, BASE_FILE), "utf8") === before);

  /* The refusal both shells share. The connections base comes with the
     tool and so does what it reads (ADR-0006); a shell without the refusal
     walks past it into a parse error, reporting a neighbour nobody
     touched. One rule, so both say the same sentence. */
  const held = await call("declare", { base: "connections", path: "README.md" });
  ok("the connections base is refused its knowledge here too",
     held.bad && held.text.includes("comes with the tool"), held.text);
  ok("and not with a complaint about one of the bases it lists",
     !held.text.includes("Name the connection instead"), held.text);

  /* Asked about one path and answered about one. */
  const empty = await call("declare", { base: root, path: "" });
  ok("no path at all is refused in the words of the question asked",
     empty.bad && empty.text.includes("path is missing"), empty.text);
}

async function refusingBases(){
  const nothing = await call("notes", { base: join(tmpdir(), "нет-такой-базы-kbdd") });
  /* On the wording and not on the machine's own list: this suite runs against
     whatever is connected here, and an assertion naming those would be a test
     about somebody's laptop. */
  ok("a word that is none of the three answers is refused, and says which three",
     nothing.bad && nothing.text.includes("not a base on disk")
     && nothing.text.includes("connected here") && nothing.text.includes("any base declares"),
     nothing.text);
  const none = await call("notes", {});
  ok("and no base at all is refused before anything is read",
     none.bad && none.text.includes("base is missing"), none.text);
  ok("and the refusal names the argument and the tool that lists the choices",
     none.text.includes("`base`") && none.text.includes("`bases`"), none.text);
}

/* The protocol, once, over a real pipe. Everything above asks the tools; this
   asks the process. */
/* A line the process answered, as these checks read it: the answers to
   `initialize`, `tools/list` and `tools/call` seen as one shape, each check
   reading the fields of the one it asked for. */
interface Spoken {
  id: number;
  result: Called & { protocolVersion: string; capabilities: { tools?: object }; serverInfo: { name: string; version: string };
                     tools: { name: string; description: string; inputSchema: { type: string };
                             outputSchema?: { type: string } }[] };
}

function speak(lines: object[], env: Record<string, string> = {}, cwd?: string){
  return new Promise<Spoken[]>((done, fail) => {
    const child = spawn(process.execPath, [new URL("../shell/mcp.ts", import.meta.url).pathname],
                        { stdio: ["pipe", "pipe", "pipe"], cwd,
                          env: { ...process.env, ...env } });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", fail);
    child.on("close", () => done(out.split("\n").filter(Boolean).map((l) => JSON.parse(l))));
    for (const line of lines) child.stdin.write(JSON.stringify(line) + "\n");
    child.stdin.end();
    setTimeout(() => child.kill(), 8000);
  });
}

/* The registry, written from the agent shell.
 *
 * With a list that is readable here and not editable, a person is the only way
 * a base gets connected — and the machine's own list is exactly the sort of
 * state an agent is asked to put in order. The rules are the shared module's;
 * what is asked here is that this shell reaches them and turns a refusal into a
 * refusal rather than a crash.
 */
async function wiring(){
  const near = base(NOTES, CONFIG.replace("name: scratch", "name: reached-by-its-own-name"));
  made.push(dirname(near));
  /* A refusal comes back as text, not as JSON, so parsing it is a stack trace
     where a named failure belongs. Kept as a field instead: the assertion below
     reads it and says what the tool refused. */
  const got = async <K extends "connect" | "disconnect">(name: K, args: Args): Promise<Answers[K]> => {
    const answered = await call(name, args);
    if (answered.bad) return { no: answered.text } as Answers[K];
    keeps(name, answered);
    return answered.structured as Answers[K];
  };

  const added = await got("connect", { path: near });
  ok("an agent can name a base on this machine",
     added.connected === "reached-by-its-own-name" && added.root === near,
     JSON.stringify(added));
  /* The list afterwards, because that is what the next call has to name. */
  ok("and the answer carries the list it is now part of",
     added.bases?.includes("reached-by-its-own-name"), JSON.stringify(added));
  ok("so the other tools reach it by that name",
     (await asked("notes", { base: "reached-by-its-own-name" })).notes.length === 2);

  const chosen = await got("connect", { path: near, name: "under-this-word" });
  ok("a word of the caller's is taken instead of the base's own",
     chosen.connected === "under-this-word", JSON.stringify(chosen));

  const plain = await call("connect", { path: dirname(near) });
  ok("a folder that is not a base is refused, in the words of what to do about it",
     plain.bad && plain.text.includes("Create one there"), plain.text);
  const nowhere = await call("connect", {});
  ok("and a call with no path is refused before anything is read",
     nowhere.bad && nowhere.text.includes("path is missing"), nowhere.text);

  const gone = await got("disconnect", { base: "under-this-word" });
  ok("and taking the line back out leaves the base where it is",
     gone.disconnected === "under-this-word" && existsSync(join(near, BASE_FILE)),
     JSON.stringify(gone));
  ok("the list no longer names it",
     gone.bases && !gone.bases.includes("under-this-word"), JSON.stringify(gone));

  /* The same three ways in as every other tool takes: the word, a path, or the
     name the base declares. */
  const byName = await got("disconnect", { base: "reached-by-its-own-name" });
  ok("a base is disconnected by the name it declares too",
     byName.disconnected === "reached-by-its-own-name", JSON.stringify(byName));

  const held = await call("disconnect", { base: "connections" });
  ok("and the connections base is refused, being what the list is made of",
     held.bad && held.text.includes("always open"), held.text);
  const stranger = await call("disconnect", { base: "nothing-here-is-called-this" });
  ok("a word nothing is connected as is refused rather than silently doing nothing",
     stranger.bad && stranger.text.includes("nothing is connected as"), stranger.text);

  /* Deliberately absent, and said so: making a base is making a folder somebody
     will version, and the two acts that only add and remove a line are the ones
     worth handing over. */
  ok("making a base is not offered here", !TOOLS.some((t) => t.name === "create"),
     TOOLS.map((t) => t.name).join(", "));
}

async function handshake(){
  const answers = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "initialize", params: { protocolVersion: "1.0.0" } },
  ]);

  ok("the version the client asked for is the version it gets back",
     answers[0].result.protocolVersion === "2025-06-18", JSON.stringify(answers[0]));
  ok("the server says it has tools and names itself",
     answers[0].result.capabilities.tools && answers[0].result.serverInfo.name === "kbdd",
     JSON.stringify(answers[0].result));
  /* The package's own version, not a second copy of it: a literal here stays
     behind when package.json moves on. */
  const own = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
  ok("the server names the version of the package it is",
     answers[0].result.serverInfo.version === own, `${answers[0].result.serverInfo.version} against ${own}`);
  ok("the notification is answered with nothing, so the ids stay in step",
     answers.length === 3 && answers[1].id === 2, JSON.stringify(answers.map((a) => a.id)));
  ok("every tool is listed with a schema",
     answers[1].result.tools.length === TOOLS.length
     && answers[1].result.tools.every((t) => t.inputSchema.type === "object" && t.description),
     JSON.stringify(answers[1].result.tools.map((t) => t.name)));
  /* Asked for a version nobody speaks, the server answers with one it does
     rather than refusing: the client then decides whether it can go on. */
  ok("a version this does not speak is answered with one it does",
     answers[2].result.protocolVersion === "2025-11-25", JSON.stringify(answers[2]));
}

/* Names, which need a machine place of their own. `paths.ts` reads `KBDD_HOME`
   when it is imported, so this is asked of a process rather than of an import —
   which is also how it is really used. */
async function naming(){
  const machine = mkdtempSync(join(tmpdir(), "kbdd-machine-"));
  made.push(machine);
  const project = base(NOTES);
  made.push(dirname(project));
  mkdirSync(join(machine, "connections", dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(machine, "connections", BASE_FILE),
                `name: connections\nknowledge: []\nbases:\n  scratch: ${project}\n`, "utf8");

  const call_ = (id: number, name: string, args: Args) =>
    ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const answers = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "bases", {}),
    call_(3, "notes", { base: "scratch" }),
    call_(4, "notes", { base: "нет-такого-имени" }),
  ], { KBDD_HOME: machine });

  const listed_: Answers["bases"]["bases"] = JSON.parse(answers[1].result.content[0].text).bases;
  ok("every connected base is listed, and the connections base among them",
     JSON.stringify(listed_.map((b) => b.name).sort()) === '["connections","scratch"]',
     JSON.stringify(listed_.map((b) => b.name)));
  ok("and each says where it is and what it declares",
     listed_.find((b) => b.name === "scratch")!.root === project
     && JSON.stringify(listed_.find((b) => b.name === "scratch")!.knowledge) === '["kb"]',
     JSON.stringify(listed_));

  const byName: Answers["notes"]["notes"] = JSON.parse(answers[2].result.content[0].text).notes;
  ok("a base can be named rather than pointed at",
     byName.length === 2 && byName[0].path === "kb/README.md", JSON.stringify(byName));

  /* A dead end for whoever cannot see the machine is worse than a refusal that
     hands them the list. */
  ok("a name nobody knows is refused with the names somebody does",
     answers[3].result.isError && answers[3].result.content[0].text.includes("scratch"),
     answers[3].result.content[0].text);

  /* The disk answers first. The other order would let a name connected months
     ago quietly stand in for a folder that is right here, and nothing would say
     so — which is the kind of surprise a convenience is not worth. */
  const here = mkdtempSync(join(tmpdir(), "kbdd-cwd-"));
  made.push(here);
  const shadow = join(here, "scratch");
  mkdirSync(join(shadow, dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(shadow, BASE_FILE), CONFIG, "utf8");
  mkdirSync(join(shadow, "kb"), { recursive: true });
  writeFileSync(join(shadow, "kb", "only.md"), "---\ntype: note\n---\n\n# Здешняя\n", "utf8");

  const shadowed = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "notes", { base: "scratch" }),
  ], { KBDD_HOME: machine }, here);
  const found: Answers["notes"]["notes"] = JSON.parse(shadowed[1].result.content[0].text).notes;
  ok("a folder here is not shadowed by a name connected elsewhere",
     found.length === 1 && found[0].path === "kb/only.md", JSON.stringify(found));

  /* A machine where nothing has been connected. No names, paths still work, and
     nothing about it is an error. */
  const bare = mkdtempSync(join(tmpdir(), "kbdd-bare-"));
  made.push(bare);
  const quiet = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "bases", {}),
    call_(3, "notes", { base: project }),
  ], { KBDD_HOME: bare });
  ok("no registry at all is an empty list rather than a failure, wrapped like any list",
     !quiet[1].result.isError && JSON.stringify(quiet[1].result.structuredContent) === '{"bases":[]}'
       && JSON.parse(quiet[1].result.content[0].text).bases.length === 0,
     quiet[1].result.content[0].text);
  ok("and a path still works without one",
     JSON.parse(quiet[2].result.content[0].text).notes.length === 2);

  /* A base named in the registry whose folder has gone. Said in the list rather
     than left to fail on the first call that names it. */
  writeFileSync(join(machine, "connections", BASE_FILE),
                `name: connections\nknowledge: []\nbases:\n  scratch: ${project}\n`
                + `  gone: ${join(here, "нет-такой")}\n`, "utf8");
  const withGone = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "bases", {}),
  ], { KBDD_HOME: machine });
  const rows: Answers["bases"]["bases"] = JSON.parse(withGone[1].result.content[0].text).bases;
  const lost = rows.find((b) => b.name === "gone");
  ok("a base whose folder has gone is in the list and says so",
     lost && lost.knowledge === null && lost.neighbours === null
       && lost.language === null && lost.error, JSON.stringify(lost));

  const named_ = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "notes", { base: "gone" }),
  ], { KBDD_HOME: machine });
  /* On the wording, because that is where the difference is. Followed into
     nothing, the name still fails — with whatever the disk says about a missing
     file. Refused, it fails with the list of what does exist, which is the
     answer the agent can act on. */
  ok("and naming it is refused with the list, not followed into a missing file",
     named_[1].result.isError && named_[1].result.content[0].text.includes("Connected: ")
     && named_[1].result.content[0].text.includes("scratch"),
     named_[1].result.content[0].text);

  /* A registry that cannot be read is not «nothing is connected». Answering the
     second to the first would be a lie told quietly — and paths keep working,
     because they never ask the registry anything. */
  const broken_ = mkdtempSync(join(tmpdir(), "kbdd-broken-"));
  made.push(broken_);
  mkdirSync(join(broken_, "connections", dirname(BASE_FILE)), { recursive: true });
  writeFileSync(join(broken_, "connections", BASE_FILE), "bases: [не мэппинг]\n", "utf8");
  const cross = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "bases", {}),
    call_(3, "notes", { base: project }),
  ], { KBDD_HOME: broken_ });
  ok("a registry that cannot be read says so instead of saying nothing is connected",
     cross[1].result.isError && cross[1].result.content[0].text.includes("bases"),
     cross[1].result.content[0].text);
  ok("and a path still works while it is broken",
     JSON.parse(cross[2].result.content[0].text).notes.length === 2,
     cross[2].result.content[0].text);
}

/* The connections base is a base like any other, and it is read by the
   machine's rule: its `bases:` names projects by absolute path (ADR-0006). A
   tool that reads it by a project's rule refuses it with the message about a
   path, though nothing in it is wrong. Every tool that takes a base is asked
   of it here. */
async function registryAsBase(){
  const machine = mkdtempSync(join(tmpdir(), "kbdd-machine-"));
  made.push(machine);
  const project = base(NOTES);
  made.push(dirname(project));
  const registry = join(machine, "connections");
  mkdirSync(join(registry, dirname(BASE_FILE)), { recursive: true });
  mkdirSync(join(registry, "notes"), { recursive: true });
  writeFileSync(join(registry, BASE_FILE),
                `name: connections\nknowledge:\n  - notes\nbases:\n  scratch: ${project}\n`, "utf8");
  writeFileSync(join(registry, "notes", "README.md"), "# Observations\n", "utf8");

  const call_ = (id: number, name: string, args: Args) =>
    ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const answers = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    call_(2, "vocabulary", { base: "connections" }),
    call_(3, "knowledge", { base: "connections" }),
    call_(4, "links", { base: "connections", path: "notes/README.md" }),
    call_(5, "save_note", { base: "connections", path: "notes/seen.md",
                            text: "# Seen\n\nA note about [the list](README.md).\n" }),
  ], { KBDD_HOME: machine });
  for (const [i, tool] of [[1, "vocabulary"], [2, "knowledge"], [3, "links"], [4, "save_note"]] as const)
    ok(`${tool} reads the connections base by the machine's rule`,
       answers[i]?.result && !answers[i].result.isError, answers[i]?.result?.content?.[0]?.text);
}

/* The same question the command answers, in the same shape: a list of bases,
   one of them or all of them. The shell has no working directory, so «none
   named» can only mean the machine — which is the one place its default differs
   from the command's (ADR-0009). */
async function sweeping(){
  const root = scratch(NOTES, CONFIG.replace("name: scratch", "name: calls-itself-swept"));
  const one: Answers["check"]["bases"] = JSON.parse((await call("check", { base: root })).text).bases;
  ok("check answers with a list even when asked about one base",
     Array.isArray(one) && one.length === 1, JSON.stringify(one).slice(0, 200));
  ok("and the base it answers for is counted",
     one[0]?.counted?.notes === 2, JSON.stringify(one[0]).slice(0, 200));

  /* `name` is the word this machine connected the base under, as it is in the
     sweep below. Not the folder: an agent reading a folder's name
     beside another name under `declares` takes the two for a contradiction.
     Three different words here — folder `base`, the declared name, the
     connecting word — because with any two alike, answering with the wrong one
     passes (ADR-0007). */
  ok("a base connected under no word is named by none, and still declares its own",
     one[0]?.name === null && one[0]?.declares === "calls-itself-swept",
     JSON.stringify(one[0]).slice(0, 200));
  connect("known-here-as", root);
  for (const way of [root, "known-here-as", "calls-itself-swept"]){
    const [seen] = (await asked("check", { base: way })).bases;
    ok(`asked by ${way === root ? "its path" : `'${way}'`}, it is named by the word connecting it`,
       seen?.name === "known-here-as" && seen?.declares === "calls-itself-swept",
       JSON.stringify(seen).slice(0, 200));
  }
  /* The registry forbids a repeated word, not a repeated path, so a root can be
     connected twice. The word asked by is the answer; asked any other way there
     are two, and picking one would be the guess `disconnect` refuses too. */
  connect("and-also-as", root);
  const [byWord] = (await asked("check", { base: "and-also-as" })).bases;
  ok("connected twice and asked by one of its words, it is named by that word",
     byWord?.name === "and-also-as", JSON.stringify(byWord).slice(0, 200));
  const [byPath] = (await asked("check", { base: root })).bases;
  ok("and asked by its path, by neither",
     byPath?.name === null, JSON.stringify(byPath).slice(0, 200));

  /* A refusal is a legitimate answer shape here, so it is read as one rather
     than parsed as JSON — otherwise the check fails by crashing, and a crash
     names nothing. */
  const answered = await call("check", {});
  const all = answered.bad ? null : JSON.parse(answered.text).bases;
  ok("and with none named, for every base connected on this machine",
     Array.isArray(all) && all.length > 1
       && all.some((b) => b.name === "atlas-fixture"),
     answered.text.slice(0, 200));
}

/* A reading of the neighbours that fell behind is named apart from drift: a
   neighbour changed and the base did not, so an agent told «drift» would go
   looking for a fault of this base that is not there (ADR-0024). */
async function staleReadings(){
  const near = scratch({ "kb/a.md": "# A\n" }, CONFIG.replace("name: scratch", "name: near-for-readings"));
  connect("near-for-readings", near);
  const root = scratch({ ...NOTES, ...DRAWN,
                         [`${DATA}/measures/m.yaml`]: "id: m\ntitle: M\nkind: cross-base\ntarget_note: kb/README.md\n" },
                       `${CONFIG}bases:\n  n: near-for-readings\n`);
  /* A write rebuilds the base, so its readings are fresh. */
  const saved = await asked("save_note", { base: root, path: "kb/two.md", text: "---\ntype: note\n---\n\n# Два\n" });
  ok("a base just rebuilt has no stale reading, and says so with an empty list",
     JSON.stringify(saved.check?.stale_readings) === "[]" && saved.check?.drift.length === 0,
     JSON.stringify(saved.check));

  writeFileSync(join(near, "kb/b.md"), "# B\n", "utf8");
  const [behind] = (await asked("check", { base: root })).bases;
  ok("a neighbour's new note leaves the reading stale, named by its note",
     JSON.stringify(behind?.stale_readings) === '["kb/README.md"]', JSON.stringify(behind));
  ok("and it is not in drift", behind?.drift?.length === 0, JSON.stringify(behind?.drift));

  /* The base's own diagram out of step, in another note: drift, beside the notice. */
  writeFileSync(join(root, DATA, "graphs/g.yaml"),
                "id: g\ntitle: G\ntarget_note: kb/one.md\nnodes:\n  - {id: b, label: B}\n", "utf8");
  const [mixed] = (await asked("check", { base: root })).bases;
  ok("a diagram out of step is still drift, beside the stale reading",
     JSON.stringify(mixed?.drift) === '["kb/one.md"]' && JSON.stringify(mixed?.stale_readings) === '["kb/README.md"]',
     JSON.stringify(mixed));

  connect("holds-a-reading", root);
  const swept = (await asked("check", {})).bases.find((b) => b.name === "holds-a-reading");
  ok("and the sweep says the same of it",
     JSON.stringify(swept?.stale_readings) === '["kb/README.md"]' && JSON.stringify(swept?.drift) === '["kb/one.md"]',
     JSON.stringify(swept));
}

/* The contract itself: what a client may rely on in every answer,
   beyond what each tool's own tests read. */
async function contract(){
  const READ_TOOLS = ["bases", "notes", "vocabulary", "inside", "knowledge", "links"];
  const silent = READ_TOOLS.filter((name) => !TOOLS.find((t) => t.name === name)?.outputSchema);
  ok("the read tools declare the shape of their answer", silent.length === 0, silent.join(", "));

  const root = scratch(NOTES);
  const lists = { bases: {}, notes: { base: root }, knowledge: { base: root },
                  links: { base: root, path: "kb/README.md" }, check: { base: root } };
  for (const [name, args] of Object.entries(lists)){
    const { structured } = await call(name, args);
    const key = name === "check" ? "bases" : name;
    ok(`${name} answers an object holding its list under '${key}'`,
       structured && !Array.isArray(structured) && Array.isArray(structured[key]),
       JSON.stringify(structured)?.slice(0, 120));
  }

  const file = readFileSync(join(root, "kb/one.md"), "utf8");
  const one = await call("note", { base: root, path: "kb/one.md" });
  /* An agent client hands the model `structuredContent` when there is one, so
     a note sent as `{ path, text }` reaches the model as an escaped string
     (Claude Code does this). The file alone is what an agent reads. */
  ok("note answers the file alone, with no structured answer and no declared shape",
     one.text === file && one.structured === undefined
     && !TOOLS.find((t) => t.name === "note")?.outputSchema,
     JSON.stringify(one.structured));

  const empty = scratch({ "kb/.keep": "" });
  ok("an empty base answers an empty list, wrapped",
     JSON.stringify(await asked("notes", { base: empty })) === '{"notes":[]}');

  const refused = await call("note", { base: root, path: "kb/нет.md" });
  ok("a refusal carries no structured answer", refused.bad && refused.structured === undefined,
     JSON.stringify(refused));

  /* The two fields appeared in 2025-06-18. A client on an older version is
     sent them anyway: it ignores what it does not know, and gating two fields
     on the version would need state this shell does not keep. */
  const old = await speak([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "notes", arguments: { base: root } } },
  ]);
  ok("a client on 2024-11-05 still gets the structured answer and the declared shape",
     old[0].result.protocolVersion === "2024-11-05"
     && old[1].result.tools.find((t) => t.name === "notes")?.outputSchema
     && (old[2].result.structuredContent?.notes as unknown[] | undefined)?.length === 2,
     JSON.stringify(old[2]).slice(0, 200));
}

/* Every branch an answer can take, made here when no other test makes it, and
   read through `asked`, so each is held to its declared shape. A branch the
   schema left out would be an answer that breaks the protocol's rule that
   structured content conforms. */
async function branches(){
  const silent = TOOLS.filter((t) => t.name !== "note" && t.outputSchema?.type !== "object").map((t) => t.name);
  ok("every tool but note declares an output shape, an object at its root", silent.length === 0, silent.join(", "));
  const odd = TOOLS.flatMap((t) => t.outputSchema ? strangers(t.outputSchema).map((s) => `${t.name} ${s}`) : []);
  ok("no schema uses a keyword outside the subset", odd.length === 0, odd.join(", "));

  /* A link into a neighbour nobody declares, and into one two bases declare:
     unchecked both, for two different reasons. */
  connect("twin-a-for-contract", scratch(NOTES, CONFIG.replace("name: scratch", "name: twin-for-contract")));
  connect("twin-b-for-contract", scratch(NOTES, CONFIG.replace("name: scratch", "name: twin-for-contract")));
  const far = scratch({ ...NOTES, "kb/out.md": "---\ntype: note\n---\n\n# Наружу\n\n"
                        + "[a](nobody:kb/x.md) [b](twins:kb/x.md)\n" },
                      `${CONFIG}bases:\n  nobody: declared-by-nobody\n  twins: twin-for-contract\n`);
  const [calm] = (await asked("check", { base: far })).bases;
  const kinds = (calm?.unchecked ?? []).map((u) => u.why.kind).sort();
  ok("an unchecked link says nobody declares its base, or that two do",
     JSON.stringify(kinds) === '["many","none"]' && calm?.silent === false, JSON.stringify(calm?.unchecked));

  /* A connected base whose folder has gone, and one whose config cannot be
     read: the list and the sweep each say so in their own field. */
  const gone = scratch(NOTES);
  connect("gone-for-contract", gone);
  rmSync(gone, { recursive: true, force: true });
  const sick = scratch(NOTES);
  connect("sick-for-contract", sick);
  writeFileSync(join(sick, BASE_FILE), "types: [не закрыто\n", "utf8");

  const rows = (await asked("bases", {})).bases;
  ok("a listed base that cannot be read carries why, and no declared name",
     ["gone-for-contract", "sick-for-contract"].every((word) => {
       const row = rows.find((b) => b.name === word);
       return row?.error && row.knowledge === null && !("declares" in row);
     }), JSON.stringify(rows.filter((b) => b.error)));
  const swept = (await asked("check", {})).bases;
  ok("in the sweep, a base that has gone is absent, and one that cannot be read says why",
     swept.find((b) => b.name === "gone-for-contract")?.absent === true
     && typeof swept.find((b) => b.name === "sick-for-contract")?.error === "string",
     JSON.stringify(swept.filter((b) => b.absent || b.error)).slice(0, 300));

  const [worried] = (await asked("check", { base: far })).bases;
  ok("with a connected base unreadable, a link nobody answers is a silence, and said so",
     worried?.silent === true && worried.unchecked?.some((u) => u.why.kind === "unreadable"),
     JSON.stringify(worried?.unchecked).slice(0, 300));

  const holed = scratch({ ...NOTES, "kb/hole.md": "---\ntype: note\n---\n\n# Дыра\n\n[нет](nowhere.md)\n" });
  const [torn] = (await asked("check", { base: holed })).bases;
  ok("a link that leads nowhere is a pair, the note and the target",
     JSON.stringify(torn?.broken) === '[["kb/hole.md","nowhere.md"]]', JSON.stringify(torn?.broken));
  ok("and it lacks its note, not a section of one", JSON.stringify(torn?.no_section) === "[]", JSON.stringify(torn));
  const headless = scratch({ ...NOTES, "kb/hole.md": "---\ntype: note\n---\n\n# Дыра\n\n[нет](one.md#no-such)\n" });
  const [astray] = (await asked("check", { base: headless })).bases;
  ok("a link to a section its note does not have is broken, and named as lacking the section",
     JSON.stringify(astray?.broken) === '[["kb/hole.md","one.md#no-such"]]'
     && JSON.stringify(astray?.no_section) === '[["kb/hole.md","one.md#no-such"]]', JSON.stringify(astray));

  /* The vocabulary of a base that requires something, in both forms a demand
     takes: a section, closing, answered back; and a label line. */
  const demanding = scratch(NOTES, `${CONFIG}required:\n`
    + "  - when: {status: [superseded]}\n    section: Closed by\n    backlink: true\n"
    + "  - when: {type: adr}\n    label: Область\n"
    + "  - when: {type: adr}\n    section: Почему\n    id: reason\n");
  const demands = (await asked("vocabulary", { base: demanding })).required as
    { section: string | null; label: string | null; backlink: boolean; id: string | null;
      when: { status: string[] | null } }[] | null;
  ok("a vocabulary says what the base requires, a section or a label",
     demands?.length === 3 && demands[0].section === "Closed by" && demands[0].backlink === true
     && JSON.stringify(demands[0].when.status) === '["superseded"]' && demands[1].label === "Область",
     JSON.stringify(demands));
  /* The id is how a client finds a section by role in a base whose headings
     are in another language; null where the base declared none. */
  ok("and the id of each demand, null where the base declared none",
     demands?.[2]?.id === "reason" && demands[2].section === "Почему"
     && demands[0].id === null && demands[1].id === null,
     JSON.stringify(demands));

  /* A link into a neighbour, and one that climbs out of the base: one lands
     in another base, the other lands nowhere at all. */
  const reaching = scratch({ ...NOTES, "kb/reach.md": "---\ntype: note\n---\n\n# Дальше\n\n"
                             + "[n](nobody:kb/x.md) [u](../../../x.md)\n" },
                           `${CONFIG}bases:\n  nobody: declared-by-nobody\n`);
  const reached = (await asked("links", { base: reaching, path: "kb/reach.md" })).links;
  ok("a link says which base it is in, and a link out of the base lands nowhere",
     reached.some((l) => l.base === "nobody") && reached.some((l) => l.resolved === null),
     JSON.stringify(reached));

  /* A base whose artefact was never built is out of step with its sources. */
  const unbuilt = scratch({ ...NOTES, ...DRAWN });
  const [stale] = (await asked("check", { base: unbuilt })).bases;
  ok("an artefact out of step with its sources is named in drift",
     (stale?.drift?.length ?? 0) > 0, JSON.stringify(stale?.drift));

  const notAFolder = await asked("inside", { base: far, at: "kb/out.md" });
  ok("a walk into something that is not a folder says why", typeof notAFolder.error === "string",
     JSON.stringify(notAFolder));
}

await contract();
await reading();
await whichBase();
await sweeping();
await staleReadings();
await walking();
await refusing();
await writing();
await declaring();
await refusingBases();
await naming();
await registryAsBase();
await wiring();
await branches();
await handshake();
ok("every answer read in this file keeps the contract", CONTRACT_FAILS.length === 0,
   CONTRACT_FAILS.join("; "));
for (const root of made) rmSync(root, { recursive: true, force: true });
report();
