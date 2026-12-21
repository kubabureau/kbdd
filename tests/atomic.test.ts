/* Tests for a file replaced whole or not at all.
 *
 *     node tests/atomic.test.ts
 *
 * The registry and a base's declaration are kept nowhere else, and a write
 * straight over them that stops halfway leaves half a file. The property worth
 * guarding is that the old file is replaced, not written over.
 */
import "./machine-guard.ts";
import { chmodSync, closeSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, statSync,
         symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { isTemporary, writeAtomic } from "../shell/atomic.ts";
import { ok, rejects, report, temporary } from "./harness.ts";

const dir = temporary("kbdd-atomic-");
const file = join(dir, "base.txt");
writeFileSync(file, "old", "utf8");

/* A process that holds the old file open still reads the old text: the new one
   is another file, renamed into place. A write over the file in place would
   show it the new text, and a write that stopped halfway would show it half. */
const held = openSync(file, "r");
writeAtomic(file, "new");
const buffer = Buffer.alloc(16);
const read = readSync(held, buffer, 0, 16, 0);
closeSync(held);
ok("the old file is replaced, not written over", buffer.subarray(0, read).toString() === "old",
   buffer.subarray(0, read).toString());
ok("and the name holds the new text", readFileSync(file, "utf8") === "new");
ok("no temporary file is left beside it", readdirSync(dir).join() === "base.txt", readdirSync(dir).join());

/* A declaration kept elsewhere and linked into place stays linked: the rename
   lands on the file the link leads to, not over the link. */
const real = join(dir, "real.txt");
const link = join(dir, "link.txt");
writeFileSync(real, "old", "utf8");
symlinkSync(real, link);
writeAtomic(link, "through");
ok("a write through a symbolic link keeps the link", lstatSync(link).isSymbolicLink());
ok("and changes the file it leads to", readFileSync(real, "utf8") === "through");

/* A write that cannot finish leaves nothing of its own behind. */
const folder = join(dir, "folder");
mkdirSync(folder);
rejects("a write that cannot land is an error", () => writeAtomic(folder, "x"), "folder");
ok("and leaves no temporary file", !readdirSync(dir).some((name) => name.includes(".tmp")),
   readdirSync(dir).join());

/* A rename puts a new file in place, and a new file takes the default mode: a
   note kept at 0600 would become readable by every user after a rebuild. The new
   file takes the mode of the one it replaces. */
const kept = join(dir, "private.md");
writeFileSync(kept, "old", "utf8");
chmodSync(kept, 0o600);
writeAtomic(kept, "new");
ok("a rewrite keeps the file's mode", (statSync(kept).mode & 0o777) === 0o600,
   (statSync(kept).mode & 0o777).toString(8));
const shared = join(dir, "shared.md");
writeFileSync(shared, "old", "utf8");
chmodSync(shared, 0o664);
writeAtomic(shared, "new");
ok("a wider mode too, whatever the umask", (statSync(shared).mode & 0o777) === 0o664,
   (statSync(shared).mode & 0o777).toString(8));

/* The temporary name is predictable, and a link planted at it would be followed:
   the write would land wherever the link leads. It is made new or not at all. */
const target = join(dir, "planted.md");
const elsewhere = join(dir, "elsewhere.txt");
writeFileSync(target, "old", "utf8");
writeFileSync(elsewhere, "untouched", "utf8");
symlinkSync(elsewhere, `${target}.${process.pid}.tmp`);
rejects("a write refuses a link planted at its temporary name", () => writeAtomic(target, "new"), "EEXIST");
ok("and writes nothing through it", readFileSync(elsewhere, "utf8") === "untouched"
   && readFileSync(target, "utf8") === "old");

/* The watcher of the server asks this, so the steps of its own write do not
   reload the page that asked for it. */
ok("the file a write stands in is known as one", isTemporary("kb/a.md.4242.tmp"));
ok("and a note or a layout is not", !isTemporary("kb/a.md") && !isTemporary(".kbdd/data/map/layout.json")
   && !isTemporary("kb/release.tmp"));

report();
