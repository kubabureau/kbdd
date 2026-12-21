/* A graph as a Mermaid flowchart, plus a legend of links.
 *
 * The legend is not decoration. A Mermaid fence is opaque to anything that reads
 * links, so without it a generated diagram would connect nothing: the notes it
 * draws would sit unrelated on the base map. The legend restates the same nodes as
 * ordinary markdown links, which the reader and the link check both understand.
 *
 * Targets are written relative to the note the block lands in, because that is
 * where a person reads them from.
 */

import type { Graph, GraphNode, Layer } from "./graph.ts";
import { asLinkText } from "./links.ts";

/* Order matters: '#' must be escaped first, otherwise it would mangle the '#'
   introduced by the quote escape into '#35;quot;'. */
const ESCAPES: [string, string][] = [["#", "#35;"], ['"', "#quot;"]];

/* A line break in a label is a break in the drawn label, and every other
   control character a space: written raw, a newline breaks out of the Mermaid
   statement into lines of the note — one that closes the fence, or any text
   the data chooses. */
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/g;
const esc = (text: unknown) => ESCAPES.reduce((s, [from, to]) => s.split(from).join(to),
  String(text).replace(/\r?\n/g, "<br/>").replace(CONTROL, " "));
/* The legend is markdown, one list item per node: there a line break is a
   space too. */
const oneLine = (text: string) => text.replace(/\r?\n/g, " ").replace(CONTROL, " ");

const q = (value: string) => `'${value}'`;

/* Words Mermaid's flowchart grammar reads as its own, from its lexer
   (packages/mermaid/src/diagrams/flowchart/parser/flow.jison, v10.9.8 and
   v11.0.0 alike). A node or a subgraph by such a name breaks the whole diagram —
   `end` closes a subgraph that never opened — so it is drawn with a `_` in
   front. The lexer takes the first rule that matches, not the longest, and only
   `end` is bounded (`"end"\b`): an id that merely starts with one of
   STARTS (`classes`, `graphql`) is lexed as the keyword too. `click`, `call`
   and `href` are keywords only before white space, which a line end is, so an
   id equal to one breaks at the end of an edge. `default` and `direction` are
   not here: `default` may stand in an id (`idStringToken`), and `direction`
   is read only before a direction such as `TB`. The lexer reads by case, so
   `End` and `Class` are names. A word Mermaid adds later breaks the same way
   until it is added here. */
const STARTS = ["style", "linkStyle", "interpolate", "classDef", "class", "graph", "flowchart",
                "subgraph", "_self", "_blank", "_parent", "_top"];
const WORDS = new Set(["end", "click", "call", "href"]);
const isKeyword = (drawn: string) => WORDS.has(drawn) || STARTS.some((word) => drawn.startsWith(word));

/* The id a node or a layer is drawn under: Mermaid takes letters, digits and
   `_` in an id, and none of its own words. */
const safeId = (id: string) => {
  const drawn = id.split("-").join("_").split(".").join("_");
  return isKeyword(drawn) ? `_${drawn}` : drawn;
};

/* The path from the folder `from` to `target`, both relative to the base's
   root, in `/` form. */
function relative(target: string, from: string){
  if (!from) return target;
  const base = from.split("/").filter(Boolean);
  const to = target.split("/").filter(Boolean);
  let i = 0;
  while (i < base.length && i < to.length && base[i] === to[i]) i++;
  return [...Array(base.length - i).fill(".."), ...to.slice(i)].join("/");
}

function renderNode(node: GraphNode){
  let label = esc(node.label);
  /* Only <br/> is used here on purpose: Mermaid handles it even when HTML labels
     are disabled, whereas richer tags like <small> can end up rendered as
     literal text depending on the host's security level. */
  if (node.summary) label = `${label}<br/>${esc(node.summary)}`;
  return `${safeId(node.id)}["${label}"]`;
}

/* Declared layers, plus a synthetic catch-all for nodes in none of them. */
function orderedLayers(graph: Graph): Layer[] {
  const layers = [...graph.layers];
  if (graph.nodes.some((n) => n.layer === null)) layers.push({ id: "__unassigned__", label: "", color: null });
  return layers;
}

/* The mapping to Mermaid ids is not one to one, and a mapping that is would
   rewrite every readable id in every diagram. So two ids that land on one
   Mermaid id are refused by name: drawn, they would be one node. A drawn layer
   is a subgraph, and Mermaid keeps subgraphs and nodes under one set of ids. */
function distinctIds(graph: Graph, layers: Layer[]){
  const drawn = new Map<string, string>();
  const named = [
    ...layers.map((layer) => ({ id: layer.id, name: `layer ${q(layer.id)}` })),
    ...graph.nodes.map((node) => ({ id: node.id, name: `node ${q(node.id)}` })),
  ];
  for (const { id, name } of named){
    const before = drawn.get(safeId(id));
    if (before !== undefined)
      throw new Error(`graph ${q(graph.id)}: ${before} and ${name} draw as one Mermaid id; rename one`);
    drawn.set(safeId(id), name);
  }
}

export function renderMermaid(graph: Graph): string {
  const lines = ["```mermaid", `flowchart ${graph.direction}`];
  distinctIds(graph, orderedLayers(graph).filter((layer) =>
    layer.id !== "__unassigned__" && graph.nodes.some((n) => n.layer === layer.id)));

  for (const layer of orderedLayers(graph)){
    if (layer.id === "__unassigned__"){
      for (const node of graph.nodes.filter((n) => n.layer === null))
        lines.push(`    ${renderNode(node)}`);
      continue;
    }
    const members = graph.nodes.filter((n) => n.layer === layer.id);
    if (!members.length) continue;
    lines.push(`    subgraph ${safeId(layer.id)}["${esc(layer.label)}"]`);
    lines.push("        direction LR");
    for (const node of members) lines.push(`        ${renderNode(node)}`);
    lines.push("    end");
  }

  for (const edge of graph.edges){
    const arrow = edge.label ? `-- "${esc(edge.label)}" -->` : "-->";
    lines.push(`    ${safeId(edge.source)} ${arrow} ${safeId(edge.target)}`);
  }
  lines.push("```");

  const legend = graph.legend
    ? graph.nodes.filter((n): n is GraphNode & { note: string } => Boolean(n.note))
    : [];
  if (legend.length){
    const targetFolder = (graph.target_note || "").includes("/")
      ? (graph.target_note || "").slice(0, (graph.target_note || "").lastIndexOf("/"))
      : "";
    lines.push("");
    for (const node of legend){
      const target = targetFolder ? relative(node.note, targetFolder) : node.note;
      lines.push(`- [${asLinkText(oneLine(node.label))}](${target})${node.summary ? ` — ${oneLine(node.summary)}` : ""}`);
    }
  }
  return lines.join("\n");
}
