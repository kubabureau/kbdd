/* The module map: the tool's own map of itself, checked against the tool.
 *
 *     node tests/architecture.test.ts
 *
 * `diagrams-as-data` makes a claim — an architecture diagram nobody checks
 * starts lying within a month and goes on looking convincing. The tool's own
 * corpus carries such a diagram, so the claim is either enforced here or
 * disproved by the first module anyone adds.
 *
 * The truth is the source: every `import` in core/, shell/ and templates/js/.
 * The data has to name exactly those modules and exactly those imports — a
 * missing one and an invented one are both failures, because a module map that is
 * merely a subset of the code is the same lie told quietly.
 *
 * `import type` counts. It vanishes at runtime, but a module whose signatures
 * name another module's shape cannot be read without that module — and what an
 * agent has to load to understand a file is exactly what the module map is for.
 */
import "./machine-guard.ts";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { parseDomain, project } from "../core/entities.ts";
import { DATA } from "../shell/paths.ts";
import { ok, report } from "./harness.ts";

const TOOL = new URL("../", import.meta.url).pathname;
/* The corpus is the project the tool is, and its data sits in the tool's own
   place inside it — `.kbdd/data` (ADR-0001). */
const KB = TOOL;
const DIRS = ["core", "shell", "templates/js", "templates/page", "templates/planes", "templates/connection-screen"];
const SOURCE = /\.(m?js|tsx?)$/;
/* `from` is optional: `import "./wiring.ts";` loads a module for what it
   does on load, and that is a dependency like any other. A pattern that
   requires `from` would let the page's entry lean on a plane's event wiring
   with no edge on the module map — and a sealed plane could be reached the same way,
   unseen. The clause before `from` stops at a quote or a semicolon, so it
   cannot run on into the next statement. */
const IMPORT = /^import\s+(?:[^;"]*?\bfrom\s+)?"([^"]+)"/gm;

const idOf = (file: string) => file.replace(SOURCE, "").split("/").join("-");

/* What the code actually says. Static imports only: the artefacts are bundled,
   so a dynamic one would not be a dependency esbuild could follow either. */
function fromSource(){
  const modules = new Map<string, string>();
  const imports = new Set<string>();
  for (const dir of DIRS){
    if (!existsSync(join(TOOL, dir))) continue;
    for (const name of readdirSync(join(TOOL, dir), { recursive: true, encoding: "utf8" }).sort()){
      if (!SOURCE.test(name)) continue;
      const file = `${dir}/${name}`;
      modules.set(idOf(file), file);
      const text = readFileSync(join(TOOL, file), "utf8");
      for (const m of text.matchAll(IMPORT)){
        if (!m[1].startsWith(".")) continue;   // a package is not a module of the tool
        const target = relative(TOOL, resolve(join(TOOL, dirname(file)), m[1]));
        imports.add(`${idOf(file)} -> ${idOf(target)}`);
      }
    }
  }
  return { modules, imports };
}

function fromData(){
  const schemas = { kbdd: { text: readFileSync(join(KB, `${DATA}/schema/kbdd.yaml`), "utf8"),
                              where: "kbdd.yaml" } };
  const domain = parseDomain(
    { text: readFileSync(join(KB, `${DATA}/entities/kbdd.yaml`), "utf8"), where: "kbdd.yaml" },
    /* The module map names no notes, so none is handed in. */
    schemas, new Set());
  return {
    domain,
    modules: new Map(domain.entities.map((e) => [e.id, e.label])),
    imports: new Set(domain.relations.map((r) => `${r.source} -> ${r.target}`)),
  };
}

const missing = (want: Iterable<string>, have: { has(x: string): boolean }) => [...want].filter((x) => !have.has(x));

const code = fromSource();
/* A domain that no longer parses is a failure of this suite, not a crash of it:
   deleting a module from the module map while the code still imports it lands here, and
   a stack trace says less than the sentence the loader already wrote. */
let data;
try { data = fromData(); }
catch (err){
  ok("the module map still describes a domain", false, (err as Error).message);
  report();
}

const absent = missing(code.modules.keys(), data.modules);
ok("every module in the source is on the module map", !absent.length, JSON.stringify(absent));
const invented = missing(data.modules.keys(), code.modules);
ok("and the module map invents none", !invented.length, JSON.stringify(invented));

for (const [id, file] of code.modules)
  if (data.modules.has(id))
    ok(`the label of ${id} is its path`, data.modules.get(id) === file, data.modules.get(id));

const lost = missing(code.imports, data.imports);
ok("every import in the source is an edge", !lost.length, JSON.stringify(lost));
const extra = missing(data.imports, code.imports);
ok("and the module map invents no edge", !extra.length, JSON.stringify(extra));

/* The ring is the claim the module map is really making (ADR-0015), and every arrow
   points inward: the adapters draw on everything beneath them, and the rules
   know about nothing. Stated here because it is the property the rings exist
   for, and nothing else would notice it breaking.

   The rings are not the three folders — core, shell, templates: `shell/`
   holds three rings at once, a use case, the file system and an entry point,
   and a rule written in folders could not tell them apart.

   Innermost first, and infrastructure sits beneath application rather than
   outside it as in the textbook onion: there are no ports, so a use case calls
   the file system directly. The order says what the code does, and the ADR
   names the gap. */
const RINGS = ["domain", "infrastructure", "application", "adapters"];
const ringOf: Record<string, string> = Object.fromEntries(data.domain.entities.map((e) => [e.id, e.attrs.ring as string]));
const depth = (id: string) => RINGS.indexOf(ringOf[id]);
const edges = [...code.imports].map((edge) => edge.split(" -> "));
const outward = (ring: string) => edges
  .filter(([from, to]) => ringOf[from] === ring && depth(to) > depth(from))
  .map((edge) => edge.join(" -> "));

/* No check that every module has a ring: the schema declares it required and
   enumerated, and a module without one never parses — that failure is «the map
   still describes a domain» above. A second check here could not go red. */
ok("the domain imports nothing but the domain",
   !outward("domain").length, JSON.stringify(outward("domain")));
ok("infrastructure imports nothing but the domain",
   !outward("infrastructure").length, JSON.stringify(outward("infrastructure")));
ok("application reaches no adapter",
   !outward("application").length, JSON.stringify(outward("application")));

/* State lives at the entry points (architecture.md): a rule or a use case keeps
   nothing between calls, and which registry answers a name is an argument, not
   a variable of the module. With the registry as such a variable, set by the
   server, a use case answers two shells differently. A `let` or a
   `var` at the top of a module is that variable. */
const holdsState = [...code.modules]
  .filter(([id]) => ringOf[id] === "domain" || ringOf[id] === "application")
  .filter(([, file]) => /^(let|var)\s/m.test(readFileSync(join(TOOL, file), "utf8")))
  .map(([id]) => id);
ok("no rule and no use case keeps state at the top of its module", !holdsState.length,
   JSON.stringify(holdsState));

/* Adapters are the one ring whose members may not lean on each other: the CLI,
   the server, the agent's shell and the page each answer somebody different,
   and one reaching into another is how a fix for one entry point breaks the
   next. The page is one adapter spread over templates/js, templates/page,
   templates/planes and templates/connection-screen, so its modules import each other
   freely here; where a plane's modules may be reached from is a rule of its
   own below. */
/* The server is one adapter too, of several files: what it holds and what it
   hears are its state, split from its routes by reason to change. */
const adapterOf = (id: string) => (id.startsWith("templates-") ? "page"
  : id.startsWith("shell-serve") ? "shell-serve" : id);
const across = edges
  .filter(([from, to]) => ringOf[from] === "adapters" && ringOf[to] === "adapters"
                          && adapterOf(from) !== adapterOf(to))
  .map((edge) => edge.join(" -> "));
ok("no adapter imports another", !across.length, JSON.stringify(across));

/* The page draws a collapsed base but does not compose an atlas: what both
   sides need — the base's type, its radius, its body in the reader — is
   `core/atlas.ts`, and `core/compose.ts` is the build's. Importing compose
   for those three names would bring with them the arrow to a module that
   reads layouts and folds bases, which no page code calls. */
const composing = edges
  .filter(([from, to]) => adapterOf(from) === "page" && to === "core-compose")
  .map((edge) => edge.join(" -> "));
ok("the page imports nothing from core/compose.ts", !composing.length, JSON.stringify(composing));

/* A plane is sealed: its modules are imported by modules of the same plane and
   by the one line that registers it, and by nothing else on the page. Declared
   on the module map, so an agent reading it knows the boundary before reading a
   line of the plane. */
const planeOf = Object.fromEntries(data.domain.entities.map((e) => [e.id, e.attrs.plane ?? null]));
const REGISTRY = "templates-page-planes";
const intruding = edges
  .filter(([from, to]) => planeOf[to] !== null && from !== REGISTRY && planeOf[from] !== planeOf[to])
  .map((edge) => edge.join(" -> "));
ok("nothing outside a plane reaches into it but its registration", !intruding.length, JSON.stringify(intruding));

/* And sealed from the inside: a plane's modules import their own plane, the
   domain, the contract they implement and the page's services — and not the
   page. The first check alone would let the map import the reader, and through
   it the page's host, with nothing to say so. The services are the spec's list:
   shared by every plane, owned by none, and holding no host. */
const SERVICES = new Set([...["markdown", "theme", "prefs",
                              "server", "payload", "dive"].map((name) => `templates-js-${name}`),
                          /* The menu is a store in the page's own TypeScript, and it is
                             a service: one menu, owned by no plane. */
                          "templates-page-menu"]);
const CONTRACT = "templates-page-plane";
const leaving = edges
  .filter(([from, to]) => planeOf[from] !== null && planeOf[to] !== planeOf[from]
                          && ringOf[to] !== "domain" && to !== CONTRACT && !SERVICES.has(to))
  .map((edge) => edge.join(" -> "));
ok("a plane reaches the page only through its services", !leaving.length, JSON.stringify(leaving));

/* And the view still draws, because a domain that parses but projects to
   nothing would pass every check above and leave the note empty. */
const drawn = project(data.domain, data.domain.views[0]);
ok("the view over it draws every module",
   drawn.nodes.length === code.modules.size, `${drawn.nodes.length}`);
ok("grouped into the four rings, innermost first",
   JSON.stringify(drawn.layers.map((l) => l.label)) === JSON.stringify(RINGS),
   JSON.stringify(drawn.layers.map((l) => l.label)));
ok("and every module says what it is for",
   drawn.nodes.every((n) => n.summary && n.summary.length > 10));

report();
