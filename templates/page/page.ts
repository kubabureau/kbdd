/* The host of this page and the reader's store, made once, for the page's own
   modules. A plane is handed the host by `mount` and imports neither. */
import { dive } from "../js/dive.ts";
import { isLive, ownAddress, statusLine, writeNote } from "../js/server.ts";
import { payload } from "../js/payload.ts";
import { go, here } from "./address.ts";
import { frame } from "./frame.ts";
import { createHost } from "./host.ts";
import { createReader } from "./reader.ts";
import { createStatus } from "./status.ts";
import { PREF, stored } from "../js/prefs.ts";

export const status = createStatus();

/* Where the person's choice of language for this page is kept. Keyed
   by the page's id because every file:// page shares one storage: a choice made
   while reading one base must not override another base's declaration. Read
   here, because the host starts from it; written by boot, on every switch. */
export const LANG_KEY = PREF.lang(payload().id);

export const host = createHost(payload(),
                               { toolbar: frame("plane-tools"), corner: frame("corner"),
                                 status, bar: frame("bar"),
                                 panels: [frame("reader")] },
                               stored(LANG_KEY));

export const reader = createReader({
  host, here, go, live: isLive, ownAddress,
  write: (base, path, text, was) => writeNote(base, path, text, host.t, was),
  idle: () => statusLine(host.t),
  dive: (note) => dive(note, host.note),
});
