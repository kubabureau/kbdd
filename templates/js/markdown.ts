/* The page's answers to what the parser does not know about the base: which
   notes exist, which blocks have a diagram, where the neighbours answer. The
   parser itself is the domain's (core/markdown.ts); what stays here is the one
   thing a domain module may not hold — the page's world, told once at boot and
   read on every render. */
import { NOWHERE, md as parse, sectionOf } from "../../core/markdown.ts";
import type { World } from "../../core/markdown.ts";
import type { Say } from "../../core/words/index.ts";
import { queryOf } from "../page/address.ts";


/* The page's own reach: it has a map to point a diagram to, and opens any
   scheme a note links to but those that run code or carry a page. */
let world: Pick<World, "hasNote" | "hasFile" | "graph" | "bases"> = NOWHERE;
let snapshot = false;
/* Where the project's files answer from this page, as the build that made the
   page says it (`filesAt`, core/payload.ts); null for a page with no way to
   them. */
let filesAt: string | null = null;

/* What boot knows about the base. The rest of the world is the page's own. */
type Told = Pick<World, "hasNote" | "hasFile" | "graph"> & Partial<Pick<World, "bases">>
  & { snapshot?: boolean; filesAt?: string | null };

export function configureMarkdown(opts: Told){
  snapshot = opts.snapshot ?? false;
  filesAt = opts.filesAt ?? null;
  world = { hasNote: opts.hasNote, hasFile: opts.hasFile, graph: opts.graph, bases: opts.bases ?? {} };
}

/* A note's address as the page writes it for the reader (address.ts): the
   note alone, in the default plane. A link is copied and opened elsewhere, and
   the plane that stood when the note was drawn is not the link's to keep. */
const noteHref = (path: string) => queryOf({ note: path, plane: null });

/* The address an image of the project loads from: the path under where the
   files answer, each name encoded once and the slashes kept. A file is asked
   for by a path, from a server and from a folder alike, and an encoded slash
   is a name with a slash in it to both. */
const fileSrc = (path: string) =>
  (filesAt === null ? null : filesAt + path.split("/").map(encodeURIComponent).join("/"));

/* The place a page's address names after `#`, read by the rule a link's
   section is read by; undefined for none. */
export const sectionAsked = (hash: string): string | undefined => sectionOf(hash.replace(/^#/, "")) || undefined;

/* The words come with each call, from the caller's `t`, so a note parsed after
   the language changed speaks the new one. */
export const md = (src: string, base: string, t: Say) =>
  parse(src, base, { ...world, fileSrc, schemes: null, say: t, mermaidNote: t("markdown.mermaid_note"), noteHref,
                     gone: snapshot ? t("markdown.not_exported") : null });
