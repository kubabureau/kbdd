/* Where the tool keeps its own things inside a project, in one place.
 *
 * Every path below is relative to the root of a base, and every module that
 * needs one asks here rather than spelling it. That is not tidiness: a layout
 * written down in six files moves in six commits and disagrees with itself in
 * between (ADR-0001).
 *
 * A test holds the rule — `paths.test.ts` reads the other modules of `core/`
 * and `shell/` and fails if one of them writes a path of its own.
 *
 * The one thing that will never live here is a note. A note belongs to the
 * project, sits where the person put it, and is the single thing the tool writes
 * outside its own place.
 */
import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

/* The tool's own place in a project, and the whole of what makes a folder a
   project it can open.
 *
 * A project's root belongs to the project, not to the tool that is pointed at
 * it. A file the tool drops beside the project's sources is clutter the project
 * did not ask for (ADR-0001), so everything the tool makes lives here. */
export const KBDD = ".kbdd";

/* The source of truth: everything the base is built from. Everything else in a
   base is either a note or derived (ADR-0002). */
export const DATA = `${KBDD}/data`;
export const BASE_FILE = `${DATA}/base.yaml`;

/* Positions of the nodes, versioned with the base. The atlas keeps its own,
   because it has nodes no single base has and one write from a base's own map
   would erase every neighbour (ADR-0005). */
export const MAP_LAYOUT = `${DATA}/map/layout.json`;
export const ATLAS_MAP_LAYOUT = `${DATA}/map/atlas.json`;
/* Both, for whoever has to decide whether a page may write a given path. */
export const MAP_LAYOUT_FILES = [MAP_LAYOUT, ATLAS_MAP_LAYOUT];

/* The built pages, by kind. Derived, thrown away and rebuilt, and therefore ignored by
   git — but they are still files the tool writes, so they live in its place like
   everything else. That changes nothing for the export: `kb.html` is one file
   that opens on a double click and needs no server.

   One kind: the atlas is a screen of the server and no file (ADR-0006). */
export const BUILT = {
  spa: `${KBDD}/kb.html`,
};

/* Where the base's root is from a built page, as the page writes an address
   (`filesAt`, core/payload.ts): `kb.html` shows the images its notes name
   from the project's own files. Derived from where the page is written, so
   the two cannot part. */
export const ROOT_FROM = {
  spa: `${dirname(BUILT.spa).split("/").map(() => "..").join("/")}/`,
};

/* The action under which the server hands a page the project's images, at
   `/<base>/<this>/<path>`. Here because the page's address of a file is a
   layout too, written once for the route and for the page that is told it. */
export const FILE_ROUTE = "file";

/* What belongs to the machine rather than to any project.
 *
 * The connections base lives here because neither half of it is a fact about a
 * project: its content is claims about pairs of projects, and its `bases:` is a
 * list of paths on this machine. A path from one machine in a versioned file is
 * a red `kbdd check` for whoever clones the repository next: a line such as
 * `project: ../../project` is true on one machine only (ADR-0006).
 *
 * Inside, it is a project like any other: `~/.kbdd/connections/.kbdd/`. That
 * reads oddly exactly once, and it buys the rule «a base is a project with
 * `.kbdd/` in it» having no exception at all.
 *
 * Overridable so a test can put the machine somewhere it owns. */
export const MACHINE = resolve(process.env.KBDD_HOME || join(homedir(), KBDD));
export const REGISTRY = join(MACHINE, "connections");

/* Whether a project lives in the machine's own place rather than in somebody's
 * work.
 *
 * This is what decides that a base may name its neighbours by absolute path: the
 * registry is the one file that is about this machine and never leaves it. Read
 * off the disk rather than passed as a flag, because it is a fact about where the
 * base sits and every caller would otherwise have to be told. */
export const onMachine = (root: string) => {
  const at = canonical(root);
  const home = canonical(MACHINE);
  return at === home || at.startsWith(home + sep);
};

/* A path as the disk spells it: through every link, and in the case the file
 * system keeps. The JS `realpathSync` keeps the case it is given, and on a
 * file system that ignores case — macOS's, by default — one folder answers to
 * every spelling of its name: a base connected read-only as `MyBase` would be
 * writable as `mybase`. The part not on disk yet is kept as it was given,
 * after the real path of the part that is. */
export function canonical(path: string): string {
  const rest: string[] = [];
  let at = resolve(path);
  for (;;){
    try { return join(realpathSync.native(at), ...rest.reverse()); }
    catch {
      const up = dirname(at);
      if (up === at) return resolve(path);
      rest.push(basename(at));
      at = up;
    }
  }
}

/* Whether two paths are one folder or one file: by the file system's identity
   when both are there, so no spelling — case, a link, a `..` — makes two of
   one; by the canonical path when either is not. */
export function sameFile(a: string, b: string): boolean {
  try {
    const [one, two] = [statSync(a), statSync(b)];
    return one.dev === two.dev && one.ino === two.ino;
  } catch {
    return canonical(a) === canonical(b);
  }
}

/* A project the tool can open. One question with one answer: a second way to
   recognise a base — «and if there is no `.kbdd/`, look over here» — is how
   compatibility gets built without anybody deciding to build it (ADR-0001). */
export const isBase = (root: string) => existsSync(join(root, KBDD));

/* Whether a path the tool is about to write is the tool's own to write.
 *
 * The invariant of ADR-0001 in one function, so "leave the project clean" is
 * something a test can fail on rather than something meant. The single thing that legitimately
 * falls outside is a note a person asked to save: it belongs to the project and
 * stays where they put it. */
export function inside(root: string, path: string){
  const at = relative(resolve(root, KBDD), resolve(root, path));
  return at !== "" && !at.startsWith("..") && !at.startsWith("/");
}
