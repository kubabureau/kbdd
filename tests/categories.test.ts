/* How a person sorts the bases of this machine (ADR-0027).
 *
 *     node tests/categories.test.ts
 */
import "./machine-guard.ts";
import { parseBase } from "../core/base.ts";
import { rowsOf } from "../core/categories.ts";
import { ok, report } from "./harness.ts";

const read = (categories: string, machine = true) => parseBase(
  `bases:\n  kite-public: ../a\n  kite-internal: ../b\n  garden: ../c\n  shop: ../d\ncategories:${categories}`, "base.yaml", { machine });
const refusal = (categories: string, machine = true) => {
  try { read(categories, machine); return ""; } catch (err){ return (err as Error).message; }
};
const FULL = `
  tools:
    kite: {public: kite-public, internal: kite-internal}
    store: shop
  personal: [garden]
`;

{
  const { filed } = read(FULL);
  ok("a mapping names the sides of a project",
     JSON.stringify(filed.slice(0, 2)) === JSON.stringify([
       { word: "kite-public", category: "tools", project: "kite", side: "public" },
       { word: "kite-internal", category: "tools", project: "kite", side: "internal" }]), JSON.stringify(filed));
  ok("one word is a project of one base", filed[2].word === "shop" && filed[2].project === "store" && filed[2].side === null);
  ok("a list under a category gives each base its own name", filed[3].project === "garden" && filed[3].category === "personal");
  ok("a list under a project names no side",
     read("\n  work:\n    kite: [kite-public, kite-internal]\n").filed.every((one) => one.project === "kite" && one.side === null));
  ok("a registry that sorts nothing says so", parseBase("bases: {}\n", "base.yaml", { machine: true }).filed.length === 0
     && read("\n").filed.length === 0 && read("\n  tools:\n").filed.length === 0);
}

{
  ok("a base does not sort itself", refusal(FULL, false).includes("'categories' is said by the connections base"), refusal(FULL, false));
  ok("one base stands in one place", refusal("\n  a: [garden]\n  b: [garden]\n").includes("names 'garden' twice"));
  for (const wrong of [" [garden]\n", " garden\n", "\n  a: garden\n", "\n  a: [1]\n", "\n  a: [[garden]]\n", "\n  a: {p: {side: [garden]}}\n"])
    ok(`refused: ${JSON.stringify(wrong)}`, refusal(wrong).startsWith("base.yaml: 'categories'"), refusal(wrong));
  /* Else a base could not be disconnected before the file was edited by hand. */
  ok("a word nothing is connected under is no fault", refusal("\n  a: [gone, garden]\n") === "");
}

{
  const bases = ["garden", "kite-internal", "poems", "kite-public"].map((name) => ({ name }));
  const rows = rowsOf(bases, read(FULL).filed);
  ok("rows come in the order of the categories, and the rest after them",
     rows.map((row) => row.project).join() === "kite,garden,poems", JSON.stringify(rows));
  ok("the bases of a project share a row, in the order they are filed",
     rows[0].bases.map(({ base, side }) => `${base.name}:${side}`).join() === "kite-public:public,kite-internal:internal");
  ok("a base filed nowhere has no category", rows[2].category === null);
  ok("no base is lost", rows.flatMap((row) => row.bases).length === bases.length);
  const same = rowsOf(bases, read("\n  a: {one: garden}\n  b: {one: kite-public}\n").filed);
  ok("one name in two categories is two rows", same.filter((row) => row.project === "one").length === 2);
}

report();
