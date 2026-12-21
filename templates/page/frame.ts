/* A frame the markup keeps, by id.
 *
 * The markup and the script that reads it are built into one file by one
 * build, so a frame that is not there is a broken template rather than a state
 * to handle. Said here, by name, when it is asked for: a null handed on comes
 * back later as a property read on nothing, somewhere inside React, naming
 * neither the frame nor the template.
 *
 * One function, because every entry asks — the page, the connection screen
 * and the payload's own script tag — and a copy in each would drift. */
export function frame(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`the page has no #${id}`);
  return el;
}
