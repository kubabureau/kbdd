/* What the server's connection screen may ask for, asked over HTTP.
 *
 *     node tests/serve.test.ts
 *
 * The screen only sends a folder it walked to, so it never sends an empty path
 * or one above the ceiling. Any page can still send a request of its own, and
 * the server answers for what it does on disk, so the rule is held here too.
 */
import "./machine-guard.ts";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { madeRegistry } from "../shell/connections.ts";
import { BASE_FILE, KBDD, MAP_LAYOUT } from "../shell/paths.ts";
import { sayer } from "../core/words/index.ts";
import { freePort, ok, report, ROOT, temporary } from "./harness.ts";

const PORT = await freePort();
const URL_ = `http://127.0.0.1:${PORT}`;

/* A machine of the test's own: the registry, the ceiling of the walk, and a
   folder above it. The server starts at the ceiling, as `kbdd serve` typed in
   the home directory does: an empty or a relative path then resolves to a
   folder under the ceiling, which only the server's own rule refuses. */
// The real path, as the server's own working folder is: a temporary folder on
// macOS sits behind a link, and the two spellings would never compare.
const top = realpathSync(temporary("serve-"));
const ceiling = join(top, "home");
const above = join(top, "elsewhere");
const registry = join(top, "registry");
/* A base above the ceiling, so that connecting it is refused for where it is
   and not for what it is. */
const neighbour = join(top, "neighbour");
for (const dir of [ceiling, above]) mkdirSync(dir);
madeRegistry(registry);
madeRegistry(neighbour);
/* The connection screen speaks the registry's language, and so does what the
   server answers a page load with. Russian, so an English sentence shows; with
   a region, so the words are the dictionary's for the language and not the tag
   itself. */
writeFileSync(join(registry, BASE_FILE),
              readFileSync(join(registry, BASE_FILE), "utf8").replace(/^language: en$/m, "language: ru-RU"));

const server = spawn(process.execPath, [join(ROOT, "shell/cli.ts"), "serve", "--port", String(PORT), registry], {
  cwd: ceiling,
  /* The machine's place is named by a path relative to the repository, and this
     server starts somewhere else. */
  env: { ...process.env, KBDD_CEILING: ceiling, KBDD_NO_RELOAD: "1",
         ...(process.env.KBDD_HOME ? { KBDD_HOME: resolve(process.env.KBDD_HOME) } : {}) },
});
process.on("exit", () => server.kill());

await new Promise<void>((ready, fail) => {
  let out = "";
  const timer = setTimeout(() => fail(new Error(`the server did not start: ${out}`)), 10000);
  server.stdout.on("data", (b) => { out += b; if (out.includes("http://")){ clearTimeout(timer); ready(); } });
  server.stderr.on("data", (b) => { out += b; });
});

const act = async (said: Record<string, unknown>) => {
  const answer = await fetch(`${URL_}/bases`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(said),
  });
  const text = await answer.text();
  let refused: string | null = null;
  try { refused = (JSON.parse(text) as { refused?: string }).refused ?? null; } catch { refused = null; }
  return { status: answer.status, refused, text };
};

const made = (dir: string) => existsSync(join(dir, KBDD));

for (const how of ["create", "connect"]){
  const said = { do: how, name: "x", language: "en" };
  for (const [what, path] of [["empty", ""], ["missing", undefined], ["blank", "  "]] as const){
    const seen = await act({ ...said, path });
    ok(`${how} with a path ${what} is refused`, seen.status === 400 && seen.refused === "path-missing",
       `${seen.status} ${seen.text}`);
  }
  const outside = how === "create" ? above : neighbour;
  for (const [what, path] of [["a folder above the ceiling", outside],
                              ["a path that climbs above it", join(ceiling, "..", how === "create" ? "elsewhere" : "neighbour")],
                              ["a relative path", "project"]] as const){
    const seen = await act({ ...said, path });
    ok(`${how} of ${what} is refused`, seen.status === 400 && seen.refused === "outside-the-walk",
       `${seen.status} ${seen.text}`);
  }
}
ok("and no base was made where the server started", !made(ceiling));
ok("nor above the ceiling", !made(above));
ok("and nothing above it was connected",
   !JSON.stringify(await (await fetch(`${URL_}/bases`)).json()).includes("neighbour"));

/* What the server answers a page with is a refusal it can word: a code
   and its parameters to a page that asked, and the words themselves, in the
   registry's language, to a browser that only loads an address. */
/* Before a base is made below: the registry has no neighbours yet. */
{
  const ask = async (path: string, init: RequestInit = {}) => {
    const answer = await fetch(`${URL_}${path}`, init);
    const text = await answer.text();
    let said: { refused?: string; params?: Record<string, string> } = {};
    try { said = JSON.parse(text); } catch { said = {}; }
    return { status: answer.status, refused: said.refused ?? null, params: said.params ?? {}, text,
             type: answer.headers.get("content-type") ?? "" };
  };
  const json = { "content-type": "application/json" };
  const put = (base: string, body: unknown) => ask(`/${base}/write`, { method: "PUT", headers: json, body: JSON.stringify(body) });

  const shut = await put("nobody", { path: "a.md", text: "x" });
  ok("a write to a base that is not open is refused by its code", shut.status === 404 && shut.refused === "base-not-open"
     && shut.params.name === "nobody", `${shut.status} ${shut.text}`);
  for (const what of ["export", "reveal"]){
    const seen = await ask(`/nobody/${what}`, { method: "POST", headers: json, body: "{}" });
    ok(`and so is an ${what} from it`, seen.status === 404 && seen.refused === "base-not-open", `${seen.status} ${seen.text}`);
  }
  const inside = await ask("/inside?base=nobody");
  ok("the walk inside a base nobody connected is refused by its code",
     inside.status === 404 && inside.refused === "unknown-base" && inside.params.name === "nobody", `${inside.status} ${inside.text}`);

  writeFileSync(join(registry, "a.md"), "# A\n");
  const empty = await put("registry", { path: "a.md" });
  ok("a write with no text is refused by its code", empty.status === 400 && empty.refused === "text-missing",
     `${empty.status} ${empty.text}`);

  /* A failure nobody foresaw is a refusal too: its code, and the server's own
     words of what happened as its parameter. */
  mkdirSync(join(registry, MAP_LAYOUT), { recursive: true });
  const failed = await put("registry", { path: MAP_LAYOUT, text: "{}" });
  ok("a write that fails is answered with a code and the reason", failed.status === 500 && failed.refused === "server-failed"
     && failed.params.why.length > 0, `${failed.status} ${failed.text}`);
  rmSync(join(registry, MAP_LAYOUT), { recursive: true });

  const ru = sayer("ru");
  const atlas = await ask("/atlas");
  ok("the atlas of a registry with no neighbours is worded in the registry's language",
     atlas.status === 500 && atlas.type.startsWith("text/plain")
     && atlas.text === ru("refusal.no-neighbours", { root: registry }), `${atlas.status} ${atlas.text}`);
  const nowhere = await ask("/registry/no/such/page");
  ok("and so is an address the server does not have",
     nowhere.status === 404 && nowhere.text === ru("refusal.not-here", { path: "/registry/no/such/page" }),
     `${nowhere.status} ${nowhere.text}`);
}

/* The rule refuses only what it is about: a folder under the ceiling is made. */
const inside = join(ceiling, "project");
mkdirSync(inside);
const fine = await act({ do: "create", path: inside, name: "project", language: "en" });
ok("a folder under the ceiling still becomes a base", fine.status === 200 && made(inside),
   `${fine.status} ${fine.text}`);


/* A note saved from the page may link to a file of the project that is no note.
   Only the server sees the disk, so its answer says which targets are
   such files, and the page draws them as files rather than as broken links. */
{
  mkdirSync(join(inside, "kb")); mkdirSync(join(inside, "docs"));
  writeFileSync(join(inside, "kb", "a.md"), "# A\n");
  writeFileSync(join(inside, "kb", "b.md"), "# B\n");
  writeFileSync(join(inside, "docs", "other.md"), "# Other\n");
  const declared = await act({ do: "declare", name: "project", path: "kb" });
  ok("the project reads kb/ as knowledge", declared.status === 200, `${declared.status} ${declared.text}`);
  const answer = await fetch(`${URL_}/project/write`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: "kb/a.md", text: "# A\n\n[o](../docs/other.md) [b](b.md)\n", was: "# A\n" }),
  });
  const text = await answer.text();
  let files: unknown = null;
  try { files = (JSON.parse(text) as { files?: unknown }).files; } catch { files = null; }
  ok("a saved note is answered with the files of the project it links to, and no note among them",
     answer.status === 200 && JSON.stringify(files) === JSON.stringify(["docs/other.md"]), `${answer.status} ${text}`);
}

/* The page's write of the map layout replaces the file whole, as the
   registry's and the config's writes do. A new inode is what a rename leaves. */
await act({ do: "open", name: "project" });
const put = (text: string) => fetch(`${URL_}/project/write`, {
  method: "PUT", headers: { "content-type": "application/json" },
  body: JSON.stringify({ path: MAP_LAYOUT, text }),
});
const first = await put('{"nodes":{}}');
const layoutAt = join(inside, MAP_LAYOUT);
const layoutBefore = existsSync(layoutAt) ? statSync(layoutAt).ino : -1;
await put('{"nodes":{"a":[1,2]}}');
ok("the layout is written", first.status === 204 && readFileSync(layoutAt, "utf8") === '{"nodes":{"a":[1,2]}}',
   String(first.status));
ok("and replaced whole, not written over", statSync(layoutAt).ino !== layoutBefore);

/* Without a limit on a request body, one large PUT could exhaust the server's
   memory. Past the limit it is not kept, and the answer is 413. */
{
  const big = await put("x".repeat(11 * 1024 * 1024));
  ok("a body past the limit is refused with 413", big.status === 413, String(big.status));
  ok("and the layout is as it was", readFileSync(layoutAt, "utf8") === '{"nodes":{"a":[1,2]}}');
}

/* The walk's ceiling and the person's home directory are two things: a path
   under a ceiling that is not home is not written from `~`. */
{
  const listed = await (await fetch(`${URL_}/bases`)).json() as { ceiling: string; home: string };
  ok("the screen is told the ceiling as the ceiling", listed.ceiling === ceiling, listed.ceiling);
  ok("and the home directory as the home directory", listed.home === homedir(), listed.home);
}

/* An image a note shows is a file of the project, and the page of an open
   base asks the server for it. The server hands out an image inside the base
   and nothing else: not another kind of file, not a path that leaves the
   base by its spelling or through a link, and not a base that is closed. An
   SVG is a document when opened by its address, so it is answered in a
   sandbox, and no file is another site's to show. */
{
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
  mkdirSync(join(inside, "docs", "images"), { recursive: true });
  writeFileSync(join(inside, "docs", "images", "a b.png"), PNG);
  writeFileSync(join(inside, "docs", "UPPER.PNG"), PNG);
  writeFileSync(join(inside, "docs", "drawing.svg"), "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
  writeFileSync(join(inside, "docs", "secret.txt"), "not an image");
  mkdirSync(join(inside, "docs", "folder.png"));
  writeFileSync(join(above, "outside.png"), PNG);
  symlinkSync(join(above, "outside.png"), join(inside, "docs", "link.png"));
  const got = async (path: string, init: RequestInit = {}) => {
    const answer = await fetch(`${URL_}${path}`, init);
    return { status: answer.status, type: answer.headers.get("content-type"), headers: answer.headers,
             bytes: Buffer.from(await answer.arrayBuffer()) };
  };
  /* The path as written, with no client to tidy it: `fetch` resolves `..`
     before it sends. */
  const raw = (path: string) => new Promise<number>((done, fail) => {
    httpRequest({ host: "127.0.0.1", port: PORT, path, method: "GET" }, (answer) => {
      answer.resume();
      done(answer.statusCode ?? 0);
    }).on("error", fail).end();
  });

  const shown = await got("/project/file/docs/images/a%20b.png");
  ok("an image of the project is answered as the image it is",
     shown.status === 200 && shown.type === "image/png" && shown.bytes.equals(PNG), `${shown.status} ${shown.type}`);
  ok("whatever case its extension is written in", (await got("/project/file/docs/UPPER.PNG")).type === "image/png");
  const drawn = await got("/project/file/docs/drawing.svg");
  ok("an SVG is answered as one", drawn.status === 200 && drawn.type === "image/svg+xml", `${drawn.status} ${drawn.type}`);
  for (const [answer, name] of [[shown, "an image"], [drawn, "an SVG"]] as const){
    ok(`${name} opened by its address runs nothing: it is answered in a sandbox`,
       /(^|;\s*)sandbox(;|$)/.test(answer.headers.get("content-security-policy") ?? "")
       && (answer.headers.get("content-security-policy") ?? "").includes("default-src 'none'"),
       String(answer.headers.get("content-security-policy")));
    ok(`${name} is read as the type it is answered with`, answer.headers.get("x-content-type-options") === "nosniff");
    ok(`${name} is not another site's to show`, answer.headers.get("cross-origin-resource-policy") === "same-origin");
  }
  for (const [what, path] of [["a file that is no image", "/project/file/docs/secret.txt"],
                              ["a note", "/project/file/kb/a.md"],
                              ["the base's own declaration", `/project/file/${KBDD}/data/base.yaml`],
                              ["an image that is not there", "/project/file/docs/gone.png"],
                              ["a folder named like an image", "/project/file/docs/folder.png"],
                              ["an image behind a link out of the base", "/project/file/docs/link.png"],
                              ["a path that climbs out in one encoded name", "/project/file/..%2F..%2Felsewhere%2Foutside.png"],
                              ["a path that climbs out in encoded dots", "/project/file/%2E%2E/%2E%2E/elsewhere/outside.png"],
                              ["an absolute path in an encoded name", `/project/file/${encodeURIComponent(join(above, "outside.png"))}`],
                              ["a name that is no encoding", "/project/file/docs/%E0%A4%A.png"],
                              ["no path at all", "/project/file"],
                              ["a base that is not there", "/nobody/file/docs/images/a%20b.png"]] as const){
    const refused = await got(path);
    ok(`${what} is not handed out`, refused.status === 404 && !refused.bytes.equals(PNG), `${refused.status} ${path}`);
  }
  ok("nor a path that climbs out as it is written",
     await raw("/project/file/../../elsewhere/outside.png") === 404 && await raw("/project/file/docs/../../../elsewhere/outside.png") === 404);
  ok("an image is only read: another method finds no page",
     (await got("/project/file/docs/images/a%20b.png", { method: "POST" })).status === 404
     && (await got("/project/file/docs/images/a%20b.png", { method: "DELETE" })).status === 404);
  /* A page of the base is told where its files answer. */
  const page = await (await fetch(`${URL_}/project`)).text();
  ok("the page of a base is told where the project's files answer", page.includes('"filesAt":"/project/file/"'),
     page.slice(page.indexOf('"filesAt"'), page.indexOf('"filesAt"') + 60));
  await act({ do: "close", name: "project" });
  ok("and a closed base hands out nothing", (await got("/project/file/docs/images/a%20b.png")).status === 404);
  await act({ do: "open", name: "project" });
}

/* The routes are a table, and what is not in it finds no page: a method the
   list of bases does not take, and an action no base has. An action of a base
   that is closed is refused as not open, before its body is read. */
{
  const deleted = await fetch(`${URL_}/bases`, { method: "DELETE" });
  ok("a method /bases does not take finds no page", deleted.status === 404, String(deleted.status));
  const unknown = await fetch(`${URL_}/project/rename`, { method: "POST" });
  ok("an action no base has finds no page", unknown.status === 404, String(unknown.status));
  const wrongMethod = await fetch(`${URL_}/project/write`, { method: "GET" });
  ok("nor does a known action under another method", wrongMethod.status === 404, String(wrongMethod.status));
  await act({ do: "close", name: "project" });
  const closed = await put('{"nodes":{}}');
  const refused = (JSON.parse(await closed.text()) as { refused?: string }).refused;
  ok("a write into a closed base is refused as not open", closed.status === 404 && refused === "base-not-open",
     `${closed.status} ${refused}`);
  ok("and the layout is as it was", readFileSync(layoutAt, "utf8") === '{"nodes":{"a":[1,2]}}');
}

report();
