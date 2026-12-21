/* The plane's share of window.__kbdd: lent while it stands, taken back when it
 * goes, and never over a field of the page's own.
 *
 *     node tests/lend.test.ts
 */
import "./machine-guard.ts";
import { lend } from "../templates/page/lend.ts";
import { ok, report } from "./harness.ts";

/* What the page publishes, as the test reads it back: any field, of any kind. */
type Published = Record<string, unknown>;

const page = (): Published => {
  const into: Published = { DATA: 1 };
  Object.defineProperty(into, "plane", { get: () => "map", enumerable: true, configurable: true });
  return into;
};

{
  const into = page();
  let n = 0;
  const lent = lend(into, [], { get NODES(){ return ++n; }, view: { k: 1 } });
  ok("the plane's fields are lent", (into.view as { k: number }).k === 1 && lent.join() === "NODES,view");
  /* Read through a call, so each read is a read of the getter and not of what
     the comparison before it narrowed the field to. */
  const nodes = () => into.NODES;
  ok("with their getters intact, not as taken", nodes() === 1 && nodes() === 2);
  const again = lend(into, lent, { CENTRE: "a" });
  ok("the next plane's replace them", into.CENTRE === "a" && !("NODES" in into) && !("view" in into)
     && again.join() === "CENTRE");
  ok("and the page's own stay", into.DATA === 1 && into.plane === "map");
  ok("a plane with nothing to lend takes the last one's back", lend(into, again, undefined).length === 0
     && !("CENTRE" in into));
}

{
  const into = page();
  let threw: Error | null = null;
  try { lend(into, [], { plane: "mine" }); } catch (err){ threw = err as Error; }
  ok("a plane's field named as one of the page's is refused", threw instanceof Error, threw);
  ok("and the refusal names it", String(threw?.message).includes("plane"), threw?.message);
  ok("and the page's field is left as it was", into.plane === "map");
}

{
  /* Refused before anything is touched: the plane that stood keeps its share. */
  const into = page();
  const lent = lend(into, [], { SEL: 1 });
  try { lend(into, lent, { SEL: 2, plane: "mine" }); } catch { /* the refusal is above */ }
  ok("a refused plane takes nothing back and lends nothing", into.SEL === 1 && into.plane === "map");
}

{
  /* What the plane before lent is not the page's: the next plane may lend the
     same name. */
  const into = page();
  const lent = lend(into, [], { SEL: 1 });
  let threw: unknown = null;
  try { lend(into, lent, { SEL: 2 }); } catch (err){ threw = err; }
  ok("a name the plane before lent may be lent again", threw === null && into.SEL === 2, threw);
}

report();
