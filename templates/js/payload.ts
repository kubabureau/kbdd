/* The base's payload, embedded in the page at build time. A separate module
   because this is the only place where the application touches the markup of the
   template. Declared in base.html itself, `DATA` would be a global every
   layer sees by default.

   Read on first asking, not when the module loads: a plane imports the
   page's services, and a service that reads the page at load makes the plane
   impossible to load without one — in node, or before the markup is there. */
import type { AtlasPayload, Payload } from "../../core/payload.ts";
import { frame } from "../page/frame.ts";

let data: Payload | AtlasPayload | null = null;
export const payload = (): Payload | AtlasPayload =>
  (data ??= JSON.parse(frame("payload").textContent ?? "") as Payload | AtlasPayload);
