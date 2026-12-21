/* A file replaced whole or not at all: written beside itself, then renamed
 * into place, so a crash in the middle leaves the old file rather than half
 * of a new one.
 */
import { closeSync, existsSync, fchmodSync, openSync, realpathSync, renameSync, rmSync, statSync,
         writeFileSync } from "node:fs";

/* The name of the file a write stands in while it is written. A watcher that
   hears it appear and go asks `isTemporary`, so it does not take the write's
   own steps for somebody's change. */
const temporaryOf = (target: string) => `${target}.${process.pid}.tmp`;
export const isTemporary = (path: string): boolean => /\.\d+\.tmp$/.test(path);

/* The rename lands on the real file, so a file linked into place stays linked.
   The temporary file sits in the same folder because a rename is atomic only
   inside one file system.

   The temporary file is made new or not at all (`wx`, O_EXCL): its name is
   predictable, and a link planted there would be followed, so the text would
   land wherever the link leads. It takes the mode of the file it replaces,
   because a new file takes the default one: a note kept at 0600 would become
   readable by every user after a rebuild. A hard link to the old file still
   keeps the old text; that is what a rename is. */
export function writeAtomic(file: string, text: string): void {
  const target = existsSync(file) ? realpathSync(file) : file;
  const mode = existsSync(target) ? statSync(target).mode & 0o7777 : null;
  const temporary = temporaryOf(target);
  let made = false;
  try {
    const fd = openSync(temporary, "wx", mode ?? 0o666);
    made = true;
    try {
      writeFileSync(fd, text, "utf8");
      /* After the open, not by it: the open's mode passes through the umask. */
      if (mode !== null) fchmodSync(fd, mode);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, target);
  } catch (err){
    /* Only what this write made: a name it found taken is somebody else's. */
    if (made) rmSync(temporary, { force: true });
    throw err;
  }
}
