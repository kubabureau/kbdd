/* What a page holds for the browser tests, as the specs read it inside
 * `page.evaluate`.
 *
 * `__kbdd` is the page's half and the standing plane's half together, typed by
 * what each publishes rather than by what a spec remembers of it. A spec asks
 * after the plane it put up, so both halves are written as present: the map's
 * fields on the surroundings are absent at run time exactly as the spec that
 * reads them would find out.
 *
 * The rest are the specs' own stand-ins, set by an init script and read back:
 * declared here because a spec writes them on one side of the browser boundary
 * and reads them on the other. */
import type { AtlasNote, AtlasPayload, Payload } from "../core/payload.ts";
import type { MapNode } from "../core/planes/map.ts";
import type { Exposed } from "../templates/js/boot.ts";
import type { showMenu } from "../templates/page/menu.ts";
import type { Planes } from "../templates/page/root.tsx";
import type { SurroundingsDebug } from "../templates/planes/surroundings/mount.tsx";
import type { MapDebug } from "../templates/planes/map/mount.ts";
import type { View } from "../templates/planes/map/state.ts";
import type { LangStore } from "../core/words/index.ts";

/* A note as a spec reads it, on a base's page or on an atlas: the atlas's
   fields there to ask after, and absent on a base's page exactly as the spec
   asking would find. The page's own type is a union, which the code narrows
   and a spec, knowing which page it opened, has no reason to. */
type SpecNote = Omit<AtlasNote, "base"> & Partial<Pick<AtlasNote, "base">>;
interface SpecData extends Omit<Payload, "notes">, Partial<Pick<AtlasPayload, "ownAddress" | "ownTypes">> {
  notes: SpecNote[];
}
type SpecNode = Omit<MapNode, "note"> & { note: SpecNote };

declare global {
  interface Window {
    __kbdd: Omit<Exposed, "DATA"> & { DATA: SpecData }
      & Omit<MapDebug, "NODES"> & { readonly NODES: SpecNode[] } & SurroundingsDebug;
    __saved: { name: string; text: string } | null;
    __asked: boolean;
    __popstate: number;
    __taken: boolean | null;
    __blurs: number;
    __old: View;
    showSaveFilePicker?: (options: { suggestedName: string }) => Promise<unknown>;

    /* What the scratch pages of root.spec and chrome.spec hang on the window:
       pages built from a test's own entry rather than from the page's. */
    planes: Planes;
    stood: string;
    log: string[];
    models: unknown[];
    exposed: { plane: string };
    failing: boolean;
    showMenu_: typeof showMenu;
    ran_: boolean;
    words_: LangStore;
    chose_?: string;
  }
  /* The vendor script's table, read to tell that React came in once. */
  var __kbddVendor: { react?: { createElement?: unknown } } | undefined;
}
