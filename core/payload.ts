/* What the page is handed: the shape of the payload, written whole in one place.
 *
 * The payload is internal: the page is its only reader, and one build
 * writes the payload and the script that reads it. So it is not a contract with
 * anything outside the tool, and not a face of the version (ADR-0021). It
 * becomes one with the plane contract as a public extension point,
 * when a fork's page, a plane that fetches a neighbour or an agent reads it
 * (ADR-0017). The shape is written here, not left to `buildPayload`
 * and to what the page's modules happen to read, so that such a reader has one
 * place to read it.
 *
 * Types only, and one number. A client's author reads this file to know the shape, not
 * `spa.ts` or `compose.ts` to reverse-engineer it; so nothing here is imported
 * from them, and they import it.
 *
 * Nothing on the page checks the version yet, on purpose. Today the payload and
 * the script that reads it are written into one file by one build — `kb.html`,
 * a served page, an exported selection — and cannot disagree. A guard that
 * cannot fire is a guard nobody can show working. It arrives with the first
 * page that reads a payload it was not built with.
 */

import type { BaseLanguage } from "./language.ts";

/* Raised when a client written against the old shape would misread the new
 * one: a field removed, renamed, or given another meaning or type. Not for a
 * field added — an old client ignores what it does not know, and a bump for
 * every addition would teach clients to stop checking. */
export const PAYLOAD_VERSION = 4;

/* Where a neighbour a note may link into answers: an address when it is up,
   null when this machine has it and it is not up — the ordinary state of a
   built file — and false when this machine does not have it at all, which no
   amount of opening things will change (ADR-0008). Three states, and the
   page words the last two differently. */
export type Address = string | null | false;

/* The vocabulary a note's type is read against. `known: null` is a base that
   declared no types — anything goes (ADR-0001); `default` is what a note that
   writes no type becomes, so every note has one. */
export interface NoteTypes { known: string[] | null; default: string }

export interface Note {
  path: string;
  /* The name the note answers to on the map and in the layout file: its stem,
     or its path when two notes share a stem (ADR-0007). */
  id: string;
  title: string;
  type: string;
  status: string;
  updated: string;
  /* The whole text: the page has no server behind it to fetch prose from. */
  body: string;
  /* Resolved once, at build, so the page never guesses what a relative path
     meant from the note it was written in. */
  links: string[];
  /* The targets of its links that are files of the project on disk but not
     notes of the base: the build sees the disk, the page does not,
     and without this it would draw them as broken. */
  files: string[];
}

export type Position = [number, number];

export interface PayloadLayer { id: string; label: string; color: string | null }

/* A diagram as the page draws it. Short edge keys, because a page holds them by
   the thousand. */
export interface PayloadGraph {
  title: string;
  layers: PayloadLayer[];
  nodes: { id: string; label: string; summary: string | null; layer: string | null;
           color: string | null; note: string | null }[];
  edges: { s: string; t: string; label: string | null }[];
}

export interface Edge { s: string; t: string }

/* A chip: a type that occurs, its label, and the colour the base declared for it
   (a preset or a hex), null for none. The colour needs no version bump: an old
   client ignores it. */
export interface Group { label: string; color: string | null }

export interface Payload {
  version: number;
  id: string;
  /* The base language: the page opens in the words for it (`wordsFor`)
     unless the person chose another. Any language tag (ADR-0019), and the
     field needs no version bump: the payload is read only by the script built
     with it (ADR-0021), and that script opens in English for a language it
     has no words for. */
  language: BaseLanguage;
  title: string;
  /* The newest `updated` among the notes, or a dash when none says. */
  generated: string;
  /* What to draw a chip for: the types that occur, in declared order. */
  groups: Record<string, Group>;
  /* What is legal, which is a different question from what occurs. */
  types: NoteTypes;
  /* Every name a note may write in a link, and where it answers. */
  bases: Record<string, Address>;
  /* Edges between notes drawn from the models rather than written in prose. */
  semantic: Edge[];
  graphs: Record<string, PayloadGraph>;
  /* Both halves, so the page never holds a copy of the path. */
  layout: { path: string; nodes: Record<string, Position> };
  notes: Note[];
  /* An exported selection: a dead link means «not exported», not «broken». */
  snapshot?: boolean;
  /* Where a file of the project answers from this page: a path from the base's
     root, written after it, is the address an image of a note loads from. Said
     by whoever makes the page, because it is a fact about where the page
     stands: the server's route for a page it serves, the way up to the root for
     `kb.html`, which lies inside the base. Left out where the page has no way
     to the files: a snapshot is sent alone, and the atlas shows notes of
     several bases. It needs no version bump: a page that does not know it
     shows an image's alt. */
  filesAt?: string;
  /* A base this machine connected read-only: the page shows no way to edit it,
     and keeps an arranged map in the browser (ADR-0012). It needs no
     version bump: an old page ignores it, and the server refuses its writes. */
  readOnly?: boolean;
}

/* A note on the atlas (ADR-0006). A base's own note carries where its file is;
   a neighbour's says so with `foreign`; the node a base collapsed into has no
   type of its own vocabulary, no status or date, and carries the counts. */
export interface AtlasNote extends Omit<Note, "status" | "updated"> {
  status: string | null;
  updated: string | null;
  base: string;
  file?: string;
  foreign?: boolean;
  page?: string;
  collapsed?: { notes: number; shown: number; hidden: number };
  /* A base's own note: where its links into the neighbours landed, already in
     `links`. Apart as well, because landing takes the neighbours, which the
     build has and the page does not: a note read again after a save would
     otherwise lose these edges until a reload. */
  reaching?: string[];
}

export interface AtlasPayload extends Omit<Payload, "notes"> {
  /* Where the page writes its own base's notes: the registry's word for it
     (ADR-0018). Never null: the atlas is a screen of the server and no file
     (ADR-0006). */
  ownAddress: string;
  notes: AtlasNote[];
  /* The vocabulary of the base you stand in. `types` is the atlas's own, whose
     default is a collapsed base: a note of this base read again by it would be
     untyped, become a base with no counts, and stop the map that draws it. */
  ownTypes: NoteTypes;
}
