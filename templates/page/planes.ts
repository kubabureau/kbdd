/* The planes this page knows, made once for the page's life. The one place the
   page imports a plane — the architecture test allows exactly this file. The
   first is the default: the one an address naming none means. */
import { mapPlane } from "../planes/map/mount.ts";
import { surroundingsPlane } from "../planes/surroundings/mount.tsx";

export const PLANES = [mapPlane(), surroundingsPlane] as const;
