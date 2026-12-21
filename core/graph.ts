/* A hand-written graph: nodes, edges and layers, in a YAML file a person edits.
 *
 * A diagram is *data*, not a picture. Nothing here carries coordinates — a
 * generated diagram is laid out by whatever draws it.
 *
 * Loud, never silent. A node in a layer nobody declared, an edge to a node that
 * is not there, a colour outside the palette: each is an error naming the file
 * and the offending id, because the alternative is a diagram that quietly draws
 * something other than what was written.
 */
import { parse as parseYaml } from "yaml";

import { isId } from "./block.ts";
import { PRESETS } from "./palette.ts";

/* What YAML hands over before anything here has looked at it. Named rather than
   spelled `any` at every parameter, so the one place that trusts nothing is
   visible as such: these functions are the validation, and what they return is
   typed. */
export type Raw = Record<string, any>;

export interface Layer { id: string; label: string; color: string | null }
export interface GraphNode {
  id: string; label: string; layer: string | null;
  note: string | null; summary: string | null; color: string | null;
}
export interface GraphEdge { source: string; target: string; label: string | null; color: string | null }
export interface Graph {
  id: string; title: string; target_note: string | null; direction: string;
  legend: boolean; layers: Layer[]; nodes: GraphNode[]; edges: GraphEdge[];
}

const q = (value: unknown) => `'${value}'`;
function fail(message: string): never { throw new Error(message); }

/* Three or six hex digits, the two forms a page can paint. */
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function checkColor(value: unknown, where: string): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value);
  if (PRESETS.has(text) || HEX.test(text))
    return text;
  fail(`${where}: color must be a preset '1'-'6' or a hex string like '#FF0000', got ${q(text)}`);
}

/* A field a person writes as text, or null when it is not written. A scalar
   YAML read as a number or a boolean is the text it prints: `label: 2024` means
   the text. A mapping or a list is no text, and is refused rather than drawn as
   `[object Object]` or carried to the page as a structure the type does not
   say it is. Shared with the entities, whose fields are the same kind. */
export function textOf(raw: Raw | undefined, key: string, where: string): string | null {
  const value = raw?.[key];
  if (value === undefined || value === null) return null;
  if (typeof value === "object")
    fail(`${where}: ${q(key)} is text, not a ${Array.isArray(value) ? "list" : "mapping"}`);
  return String(value);
}

function required(raw: Raw | undefined, key: string, where: string){
  const value = raw?.[key];
  if (value === undefined || value === null || value === "")
    fail(`${where}: missing required field ${q(key)}`);
  return value;
}

/* A text field that has to be written. */
export function requiredText(raw: Raw | undefined, key: string, where: string): string {
  const value = textOf(raw, key, where);
  if (value === null || value === "") fail(`${where}: missing required field ${q(key)}`);
  return value;
}

export function parseGraph(text: string, where: string): Graph {
  const raw = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: top level must be a mapping`);

  const layers: Layer[] = [];
  for (const item of raw.layers || []){
    const id = String(required(item, "id", `${where}: layer`));
    layers.push({
      id,
      label: textOf(item, "label", `${where}: layer ${id}`) ?? id,
      color: checkColor(item.color, `${where}: layer ${id}`) ?? null,
    });
  }
  const layerIds = new Set(layers.map((l) => l.id));

  const nodes: GraphNode[] = [];
  const seen = new Set<string>();
  for (const item of raw.nodes || []){
    const id = String(required(item, "id", `${where}: node`));
    if (seen.has(id)) fail(`${where}: duplicate node id ${q(id)}`);
    seen.add(id);
    const layer = item.layer ?? null;
    if (layer !== null && !layerIds.has(String(layer)))
      fail(`${where}: node ${q(id)} references undeclared layer ${q(layer)}`);
    nodes.push({
      id,
      label: requiredText(item, "label", `${where}: node ${id}`),
      layer: layer === null ? null : String(layer),
      note: textOf(item, "note", `${where}: node ${id}`),
      summary: textOf(item, "summary", `${where}: node ${id}`),
      color: checkColor(item.color, `${where}: node ${id}`) ?? null,
    });
  }

  const edges: GraphEdge[] = [];
  for (const item of raw.edges || []){
    const source = String(required(item, "from", `${where}: edge`));
    const target = String(required(item, "to", `${where}: edge`));
    for (const endpoint of [source, target])
      if (!seen.has(endpoint))
        fail(`${where}: edge ${source}->${target} references unknown node ${q(endpoint)}`);
    edges.push({
      source, target,
      label: textOf(item, "label", `${where}: edge ${source}->${target}`),
      color: checkColor(item.color, `${where}: edge ${source}->${target}`) ?? null,
    });
  }

  /* The id names the graph's block in its note, so it is held to the rule
     the block's markers are found by. */
  const id = String(required(raw, "id", where));
  if (!isId(id)) fail(`${where}: ${q(id)} is not a valid id (letters, digits, . _ -)`);
  return {
    id,
    title: requiredText(raw, "title", where),
    target_note: textOf(raw, "target_note", where),
    direction: String(raw.direction ?? "TD"),
    /* A hand-written graph always gets its legend: it is what makes the notes a
       mermaid fence draws visible to anything that reads links. Only a second
       view of the same entities in one note turns it off, and that is a view's
       decision, not a file's. */
    legend: true,
    layers, nodes, edges,
  };
}
