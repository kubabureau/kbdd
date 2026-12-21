/* A path as a person writes it, and the name a folder would offer. */
import { nameFromFolder } from "../../core/names.ts";

/* Everything the walk can reach is under the home directory, so almost every
   path here starts with the same twelve characters that say nothing:
   `~/dev/project`, not `/Users/me/dev/project`. */
export const tilde = (path: string, home: string): string =>
  (home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path);

/* The name the server would derive, by its rule, so the field is filled in
   before it is asked for. Sent as written: whatever is in the field is what the
   registry gets. */
export const suggest = (path: string): string => nameFromFolder(path.split("/").pop() ?? "");
