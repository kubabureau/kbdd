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
const fault = (categories: string) => {
  const { sorting } = read(categories);
  return sorting.fault === null ? "" : sorting.filed.length ? "sorts in spite of its fault" : sorting.fault;
};
const FULL = `
  tools:
    kite: {public: kite-public, internal: kite-internal}
    store: shop
  personal: [garden]
`;

{
  const { filed } = read(FULL).sorting;
  ok("a mapping names the sides of a project",
     JSON.stringify(filed.slice(0, 2)) === JSON.stringify([
       { word: "kite-public", category: "tools", project: "kite", side: "public" },
       { word: "kite-internal", category: "tools", project: "kite", side: "internal" }]), JSON.stringify(filed));
  ok("one word is a project of one base", filed[2].word === "shop" && filed[2].project === "store" && filed[2].side === null);
  ok("a list under a category gives each base its own name", filed[3].project === "garden" && filed[3].category === "personal");
  ok("a list under a project names no side",
     read("\n  work:\n    kite: [kite-public, kite-internal]\n").sorting.filed.every((one) => one.project === "kite" && one.side === null));
  ok("a registry that sorts nothing says so", parseBase("bases: {}\n", "base.yaml", { machine: true }).sorting.filed.length === 0
     && read("\n").sorting.filed.length === 0 && read("\n  tools:\n").sorting.filed.length === 0);
}

{
  let refused = "";
  try { read(FULL, false); } catch (err){ refused = (err as Error).message; }
  ok("a base does not sort itself", refused.includes("'categories' is said by the connections base"), refused);
  ok("one base stands in one place", fault("\n  a: [garden]\n  b: [garden]\n") === "'categories' names 'garden' twice");
  for (const wrong of [" [garden]\n", " garden\n", "\n  a: garden\n", "\n  a: [true]\n", "\n  a: [[garden]]\n",
                       "\n  a: {p: {side: [garden]}}\n", "\n  '': [garden]\n", "\n  a: {'': garden}\n", "\n  a: {p: {'': garden}}\n"])
    ok(`sorts nothing and says why: ${JSON.stringify(wrong)}`, fault(wrong).startsWith("'categories'"), fault(wrong));
  ok("a fault leaves the bases connected", Object.keys(read("\n  a: [garden, garden]\n").bases).length === 4);
  ok("a word nothing is connected under is no fault", fault("\n  a: [gone, garden]\n") === "");
  ok("nor is a line not finished yet", fault("\n  a:\n    kite:\n    shop: {public: }\n") === "");
  ok("a number is a name, and keeps its place",
     read("\n  b: [garden]\n  2025: [shop]\n  2024: [kite-public]\n").sorting.filed.map((one) => one.category).join() === "b,2025,2024");
}

{
  const bases = ["garden", "kite-internal", "poems", "kite-public"].map((name) => ({ name }));
  const rows = rowsOf(bases, read(FULL).sorting.filed);
  ok("rows come in the order of the categories, and the rest after them",
     rows.map((row) => row.project).join() === "kite,garden,poems", JSON.stringify(rows));
  ok("the bases of a project share a row, in the order they are filed",
     rows[0].bases.map(({ base, side }) => `${base.name}:${side}`).join() === "kite-public:public,kite-internal:internal");
  ok("a base filed nowhere has no category", rows[2].category === null);
  ok("no base is lost", rows.flatMap((row) => row.bases).length === bases.length);
  const same = rowsOf(bases, read("\n  a: {one: garden}\n  b: {one: kite-public}\n").sorting.filed);
  ok("one name in two categories is two rows", same.filter((row) => row.project === "one").length === 2);
}

report();
