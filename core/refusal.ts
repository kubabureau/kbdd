/* A refusal the tool says to a person: a code, its parameters, and the
 * sentence in English.
 *
 * The CLI and the MCP shell print the sentence: they are contracts read by
 * scripts and agents, and stay English whatever a base speaks. A page speaks
 * its interface language (ADR-0019), so the server hands it the code and the
 * parameters, and the page says them with its own words, `refusal.<code>` in
 * `core/words/`. Thrown, because a refusal must stop the write.
 *
 * Every code is here with what it carries, so the compiler holds the sites
 * that raise one and the words that say one to the same list.
 */

import { en as WORDS_EN } from "./words/en.ts";
import type { Key, Say } from "./words/index.ts";

export interface Refusals {
  "path-missing": Record<string, never>;
  "path-absolute": { path: string };
  "path-climbs": { path: string };
  "path-twice": { path: string };
  "path-is-root": { path: string };
  "path-resolves-outside": { path: string };
  "outside-knowledge": { path: string; knowledge: string };
  "not-a-note": { path: string };
  "not-writable": { path: string };
  "no-such-note": { base: string; path: string };
  "no-such-path": { path: string };
  "type-undeclared": { type: string; declared: string };
  "broken-links": { targets: string };
  "requires-more": { whys: string };
  "inline-list": { key: string };
  "not-a-name": { name: string };
  "name-is-scheme": { name: string };
  /* A connection word that is a page of the server. */
  "name-is-route": { name: string };
  "name-taken": { name: string; at: string };
  "name-not-declared": { name: string };
  "cannot-edit-as-text": { name: string };
  "knowledge-already": { path: string };
  "knowledge-not-declared": { path: string };
  "knowledge-not-a-note": { path: string };
  "comes-with-the-tool": Record<string, never>;
  "not-a-base": { root: string };
  "already-a-base": { root: string };
  "not-a-folder": { root: string };
  /* `kbdd init` makes a base only where there is nothing yet. */
  "folder-not-empty": { root: string };
  "no-base-named": { connected: string };
  "connected-twice": { root: string; words: string };
  "nothing-connected-as": { word: string; connected: string };
  "registry-always-open": Record<string, never>;
  "registry-not-read-only": Record<string, never>;
  "read-only-not-yes-no": Record<string, never>;
  /* A write into a base this machine connected read-only (ADR-0012). */
  "base-read-only": { name: string };
  "two-bases-one-word": { name: string; roots: string };
  "unknown-base": { name: string };
  "base-absent": { root: string };
  "outside-the-walk": { path: string; ceiling: string };
  "unknown-action": { action: string };
  "language-unknown": { language: string; languages: string };
  "nothing-selected": Record<string, never>;
  "changed-on-disk": { path: string };
  /* A note on disk in another encoding than UTF-8: the text sent over it was
     read lossy, and written back it would lose the note's bytes. */
  "not-utf-8": { path: string };
  /* A request to the server with a body over its limit. */
  "body-too-large": { limit: string };
  "base-not-open": { name: string };
  "text-missing": Record<string, never>;
  "no-neighbours": { root: string };
  "not-here": { path: string };
  /* What only a person may do, refused to an agent through the MCP tools
     (ADR-0012): lift a read-only mark, and declare or write a hidden path or
     an agent's instruction file. */
  "read-only-mark-held": { name: string };
  "path-hidden": { path: string };
  "agent-instructions": { path: string };
  /* What nobody foresaw: the server's own words of what happened, which stay
     English, as `check`'s findings do in a worded frame (ADR-0019, ADR-0020). */
  "server-failed": { why: string };
}

export type RefusalCode = keyof Refusals;

export class Refused<C extends RefusalCode = RefusalCode> extends Error {
  readonly code: C;
  readonly params: Refusals[C];
  constructor(code: C, params: Refusals[C], message: string){
    super(message);
    this.name = "Refused";
    this.code = code;
    this.params = params;
  }
}

/* What the server sends a page for a refusal, and what the page reads back. */
export interface RefusalAnswer { refused: RefusalCode; params: Record<string, string>; text: string }

export const answerOf = (refused: Refused): RefusalAnswer =>
  ({ refused: refused.code, params: refused.params as Record<string, string>, text: refused.message });

/* Every code has its word in the dictionaries: `refusal.<code>`, taking the
   code's parameters. Checked by the compiler, here, rather than found missing
   on a page. */
type Worded = { [C in RefusalCode]: `refusal.${C}` extends Key ? true : never };
const worded: Worded = {} as Worded;
void worded;

/* A refusal in the page's words: the dictionary's sentence for its code, with
   its parameters. */
export function sayRefusal(t: Say, answer: RefusalAnswer): string {
  return (t as (key: Key, ...args: unknown[]) => string)(`refusal.${answer.refused}`, answer.params);
}

/* An answer as the server sent it: a refusal in JSON, or a sentence. */
export const isRefusalAnswer = (value: unknown): value is RefusalAnswer =>
  !!value && typeof value === "object" && typeof (value as RefusalAnswer).refused === "string"
  && `refusal.${(value as RefusalAnswer).refused}` in WORDS_EN;

/* What a page tells the person when the server said no: a refusal in the page's
   words, else the server's own sentence, else the status in the page's words. */
export function refusalSaid(t: Say, body: string, status: number): string {
  try {
    const parsed: unknown = JSON.parse(body);
    if (isRefusalAnswer(parsed)) return sayRefusal(t, parsed);
  } catch { /* a sentence, not JSON */ }
  return body || t("server.answered", { status });
}
