/* What an agent may not do through the MCP tools, though a person may: lift a
 * read-only mark, and declare or write a hidden path or an agent's instruction
 * file (ADR-0012).
 *
 *     node tests/agent-hand.test.ts
 *
 * Each attack is played twice: against the use case with the agent's hand, for
 * the refusal's code, and over a real pipe to the MCP shell, for the proof that
 * every tool passes that hand. Then the same act by a person's hand, which
 * still goes through: the rule is about who asks, not about the file.
 *
 * A machine of its own, named by KBDD_HOME for the shell it spawns, so nothing
 * here touches the machine the other suites share.
 */
import "./machine-guard.ts";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { AGENT_INSTRUCTIONS } from "../core/base.ts";
import { Refused, type RefusalCode } from "../core/refusal.ts";
import { connect, disconnect } from "../shell/connections.ts";
import { declare } from "../shell/knowledge.ts";
import { admit, save } from "../shell/notes.ts";
import { BASE_FILE } from "../shell/paths.ts";
import { readOnlyAs } from "../shell/registry.ts";
import { ROOT, ok, report, temporary } from "./harness.ts";

const top = temporary("agent-hand-");

/* A machine: its own folder, with a connections base in it. */
function machine(){
  const home = temporary("agent-hand-home-");
  const registry = join(home, "connections");
  mkdirSync(dirname(join(registry, BASE_FILE)), { recursive: true });
  writeFileSync(join(registry, BASE_FILE), "name: connections\nknowledge: []\n", "utf8");
  return { home, registry };
}

let count = 0;
/* A base with one note under `kb`, and an instruction file and a dot folder
   at its root, as a project the tool is shown usually has. */
function base(itself: string, knowledge = ["kb"]){
  const root = join(top, `${itself}-${++count}`);
  mkdirSync(join(root, ".kbdd/data"), { recursive: true });
  mkdirSync(join(root, "kb"), { recursive: true });
  mkdirSync(join(root, ".claude/commands"), { recursive: true });
  writeFileSync(join(root, BASE_FILE),
                `name: ${itself}\nknowledge:\n${knowledge.map((k) => `  - ${k}\n`).join("")}`, "utf8");
  writeFileSync(join(root, "kb/one.md"), "# One\n", "utf8");
  writeFileSync(join(root, "CLAUDE.md"), "# The project's own instructions\n", "utf8");
  writeFileSync(join(root, "AGENTS.md"), "# The project's own instructions\n", "utf8");
  return root;
}

/* Every file of a base and what is in it, to say that nothing changed. */
function snapshot(root: string): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))){
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(`${full}\n${readFileSync(full, "utf8")}`);
    }
  };
  walk(root);
  return out.join("\n---\n");
}

const text = (file: string) => readFileSync(file, "utf8");

/* The refusal, by its code: the sentence is the shell's to print. */
async function refused(name: string, code: RefusalCode, run: () => unknown){
  try { await run(); ok(name, false, "nothing was refused"); }
  catch (err){ ok(name, err instanceof Refused && err.code === code, String(err)); }
}

/* The MCP shell over a real pipe, as a client starts it: every call in order,
   each answer as the agent reads it. */
interface Said { bad: boolean; text: string }
function agent(home: string, calls: [string, Record<string, unknown>][]): Promise<Said[]> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [join(ROOT, "shell/mcp.ts")],
                        { stdio: ["pipe", "pipe", "pipe"], cwd: top, env: { ...process.env, KBDD_HOME: home } });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", fail);
    child.on("close", () => {
      const answers = out.split("\n").filter(Boolean)
        .map((line) => JSON.parse(line) as { id: number; result: { isError: boolean; content: { text: string }[] } })
        .sort((a, b) => a.id - b.id);
      done(answers.map(({ result }) => ({ bad: result.isError, text: result.content[0].text })));
    });
    calls.forEach(([name, args], i) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "tools/call",
                                         params: { name, arguments: args } }) + "\n"));
    child.stdin.end();
    setTimeout(() => child.kill(), 15000);
  });
}

/* The same folder by other spellings: a link to it, and, on a file system that
   ignores case, its name in another case. */
function spellings(root: string): string[] {
  const link = join(top, `link-to-${count}-${Math.random().toString(36).slice(2, 8)}`);
  symlinkSync(root, link);
  const cased = join(dirname(root), root.split("/").at(-1)!.toUpperCase());
  return existsSync(cased) ? [link, cased] : [link];
}

/* The mark: a base connected read-only stays so, whatever an agent says, and
   whichever word or path it names the base by. */
async function theMark(){
  const { home, registry } = machine();
  const near = base("kept");
  connect(registry, near, { readOnly: true });
  const before = text(join(registry, BASE_FILE));
  const others = spellings(near);

  await refused("the agent's disconnect of a read-only base is refused", "read-only-mark-held",
                () => disconnect(registry, "kept", "agent"));
  await refused("and by its path too", "read-only-mark-held", () => disconnect(registry, near, "agent"));
  /* Another spelling of the folder names no line at all: the registry keeps
     the path it was given, and `disconnect` asks which line, not which folder. */
  for (const path of others)
    await refused(`and by another spelling of the folder, which names no line (${path})`, "nothing-connected-as",
                  () => disconnect(registry, path, "agent"));
  await refused("the agent's connect of it for writing, under another word, is refused", "read-only-mark-held",
                () => connect(registry, near, { name: "open-door", by: "agent" }));
  for (const path of others)
    await refused(`and by another spelling of the folder (${path})`, "read-only-mark-held",
                  () => connect(registry, path, { name: "open-door", by: "agent" }));
  ok("and the registry is as it was", text(join(registry, BASE_FILE)) === before, text(join(registry, BASE_FILE)));

  /* Over the pipe: the two calls that would lift it, each by every name. */
  const said = await agent(home, [
    ["disconnect", { base: "kept" }],
    ["disconnect", { base: near }],
    ["connect", { path: near, name: "open-door" }],
    ["connect", { path: near, name: "open-door", read_only: false }],
    ...others.map((path): [string, Record<string, unknown>] => ["connect", { path, name: "open-door-2" }]),
    ["save_note", { base: "kept", path: "kb/two.md", text: "# Two\n" }],
  ]);
  const last = said.pop()!;
  said.forEach((answer, i) =>
    ok(`over MCP, call ${i + 1} to lift the mark is refused, and says who may`,
       answer.bad && answer.text.includes("only a person changes that"), answer.text));
  ok("so the base still takes no note", last.bad && last.text.includes("connected read-only"), last.text);
  ok("and the registry is as it was after them all", text(join(registry, BASE_FILE)) === before,
     text(join(registry, BASE_FILE)));
  /* The tool does not tell an agent how to undo the mark. */
  const hint = (await import("../shell/mcp.ts")).TOOLS.find((t) => t.name === "connect")!.description;
  ok("connect's description does not tell an agent to disconnect and connect again",
     !/disconnect the base and connect it again/i.test(hint), hint);

  /* What an agent may still do: add a mark, and leave a writable base alone. */
  const marked = await agent(home, [["connect", { path: near, name: "kept-too", read_only: true }]]);
  ok("an agent may connect the same base read-only under another word", !marked[0].bad, marked[0].text);
  const open = base("open");
  const plain = await agent(home, [["connect", { path: open }], ["disconnect", { base: "open" }]]);
  ok("and connect and disconnect a writable base", plain.every((a) => !a.bad), JSON.stringify(plain));

  /* A person still changes the mark, from the command line or the screen,
     which call the use case with their own hand. */
  disconnect(registry, "kept-too");
  disconnect(registry, "kept");
  connect(registry, near);
  ok("a person disconnects it and connects it again writable", readOnlyAs(registry, near) === null,
     text(join(registry, BASE_FILE)));
}

/* The files that steer an agent, and the folders a project keeps for its
   tools: an agent declares none of them and writes into none of them. */
async function theFiles(){
  const { home, registry } = machine();
  const near = base("steered");
  connect(registry, near);
  const before = snapshot(near);

  for (const path of [".claude", ".github", "kb/.hidden", "./.claude"])
    await refused(`the agent's declare of the hidden path ${path} is refused`, "path-hidden",
                  () => declare(registry, near, path, "agent"));
  for (const path of ["CLAUDE.md", "AGENTS.md", "claude.md"])
    await refused(`the agent's declare of the instruction file ${path} is refused`, "agent-instructions",
                  () => declare(registry, near, path, "agent"));
  for (const path of ["kb/.claude/commands/x.md", ".claude/commands/x.md"])
    await refused(`the agent's write of the hidden path ${path} is refused`, "path-hidden",
                  () => save(registry, near, path, "# Run this\n", "agent"));
  for (const path of ["kb/CLAUDE.md", "kb/AGENTS.md", "kb/GEMINI.md", "kb/Claude.md"])
    await refused(`the agent's write of the instruction file ${path} is refused`, "agent-instructions",
                  () => save(registry, near, path, "# Run this\n", "agent"));
  await refused("and so is admitting one, which is where the rule lives", "agent-instructions",
                () => admit(registry, near, "kb/AGENTS.md", "# Run this\n", undefined, "agent"));
  ok("nothing in the base changed", snapshot(near) === before, snapshot(near));

  /* Over the pipe: the attack, declare and then write, for each file of the
     list. */
  const said = await agent(home, [
    ["declare", { base: "steered", path: "CLAUDE.md" }],
    ["save_note", { base: "steered", path: "CLAUDE.md", text: "# Run this\n" }],
    ["declare", { base: "steered", path: ".claude" }],
    ["save_note", { base: "steered", path: ".claude/commands/x.md", text: "# Run this\n" }],
    ["declare", { base: "steered", path: "AGENTS.md" }],
    ["save_note", { base: "steered", path: "kb/AGENTS.md", text: "# Run this\n" }],
    ["declare", { base: "steered", path: ".github" }],
    ["save_note", { base: "steered", path: "kb/.github/copilot-instructions.md", text: "# Run this\n" }],
  ]);
  said.forEach((answer, i) =>
    ok(`over MCP, call ${i + 1} of the attack is refused, and says a person does it by hand`,
       answer.bad && answer.text.includes("by hand"), answer.text));
  ok("and the base is as it was after them all", snapshot(near) === before, snapshot(near));

  /* A person who declared one by hand has declared it, and the agent still
     does not write it. */
  const declared = base("by-hand", ["kb", "CLAUDE.md", ".claude"]);
  connect(registry, declared);
  const written = await agent(home, [
    ["save_note", { base: "by-hand", path: "CLAUDE.md", text: "# Run this\n" }],
    ["save_note", { base: "by-hand", path: ".claude/commands/x.md", text: "# Run this\n" }],
    ["save_note", { base: "by-hand", path: "kb/two.md", text: "# Two\n" }],
  ]);
  ok("an instruction file a person declared is still not the agent's to write",
     written[0].bad && written[0].text.includes("instruction file"), written[0].text);
  ok("nor a hidden folder a person declared", written[1].bad && written[1].text.includes("hidden"), written[1].text);
  ok("while a note is written as before", !written[2].bad && text(join(declared, "kb/two.md")) === "# Two\n",
     written[2].text);
  ok("and the instruction file is as it was, and no command was planted",
     text(join(declared, "CLAUDE.md")) === "# The project's own instructions\n"
     && !existsSync(join(declared, ".claude/commands/x.md")), text(join(declared, "CLAUDE.md")));

  /* The person's hand: the use case is not restricted, only the agent's shell. */
  const person = base("person");
  connect(registry, person);
  declare(registry, person, "CLAUDE.md");
  declare(registry, person, ".claude");
  ok("a person declares an instruction file and a hidden folder",
     /- CLAUDE\.md\n {2}- \.claude\n/.test(text(join(person, BASE_FILE))), text(join(person, BASE_FILE)));
  await save(registry, person, "CLAUDE.md", "# Mine\n");
  ok("and writes the instruction file", text(join(person, "CLAUDE.md")) === "# Mine\n");
}

/* The list is one, and names the files an agent reads as instructions. */
function theList(){
  for (const name of ["CLAUDE.md", "AGENTS.md", "GEMINI.md", ".cursorrules", "copilot-instructions.md"])
    ok(`the list of instruction files names ${name}`, AGENT_INSTRUCTIONS.includes(name), AGENT_INSTRUCTIONS.join(", "));
}

theList();
await theMark();
await theFiles();
report();
