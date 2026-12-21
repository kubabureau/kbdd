/**
 * Every number a block can hand out is a number the browser will open.
 *
 * A block is a hundred, and the browser refuses some numbers on sight: 5060 and
 * 5061 are SIP, and Chromium answers ERR_UNSAFE_PORT there before it connects to
 * anything. That failure arrives worded as a page that would not load, so it
 * reads as a server that would not start — a true sentence about the wrong
 * thing, and the slowest kind to unpick.
 *
 * Asked of the browser rather than of a list copied out of it. The list belongs
 * to Chromium and moves with Chromium; a constant here would only say that the
 * table agrees with something somebody once typed.
 *
 * Nothing needs to be listening: a free port answers ERR_CONNECTION_REFUSED and
 * a forbidden one ERR_UNSAFE_PORT, and that difference is the whole question. A
 * port another worker is serving on answers with a page, which is also an
 * answer — it opened.
 */

import { test, expect } from "./words.ts";
import { PORT } from "./helpers.ts";

test.setTimeout(120000);

test("every port a block can hand out is one the browser will open", async ({ page }) => {
  const refused = [];
  for (const base of Object.values(PORT)){
    for (let port = base; port < base + 100; port++){
      try { await page.goto(`http://127.0.0.1:${port}/`, { timeout: 2000 }); }
      catch (err){ if (String(err).includes("ERR_UNSAFE_PORT")) refused.push(port); }
    }
  }
  expect(refused).toEqual([]);
});
