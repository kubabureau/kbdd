/* Typed entities and relations, and the views that turn them into graphs.
 *
 * A domain declares its own vocabulary in a schema — what types of thing exist,
 * what attributes each may carry, which relations are legal between which ends
 * — and the core stays ignorant of the words. Validation is the only thing
 * keeping this layer from becoming a pile of ad-hoc YAML, so everything below
 * refuses rather than guesses.
 *
 * Nothing here touches the filesystem: the caller hands over the texts. So the
 * build, the server and a test all run the same rules on the same input.
 */
import { parse as parseYaml } from "yaml";
import { isId } from "./block.ts";
import { checkColor, requiredText, textOf } from "./graph.ts";
import type { Graph, GraphEdge, GraphNode, Layer, Raw } from "./graph.ts";

export type AttrValue = string | number | string[];
export type Attrs = Record<string, AttrValue>;
export interface AttributeSpec {
  name: string; kind: string; values: string[]; required: boolean; label: string | null;
}
export interface EntityType {
  id: string; label: string; color: string | null; attributes: Record<string, AttributeSpec>;
}
export interface RelationType {
  id: string; label: string | null; sources: string[]; targets: string[];
  attributes: Record<string, AttributeSpec>;
}
export interface Schema {
  id: string; title: string;
  entity_types: Record<string, EntityType>; relation_types: Record<string, RelationType>;
}
export interface Entity { id: string; type: string; label: string; attrs: Attrs; note: string | null }
export interface Relation { type: string; source: string; target: string; attrs: Attrs }
export interface View {
  id: string; title: string; entity_types: string[]; relation_types: string[];
  group_by: string; summary_from: string[]; edge_label_from: string[];
  direction: string; legend: boolean; target_note: string | null;
}
export interface Domain { schema: Schema; entities: Entity[]; relations: Relation[]; views: View[] }
/* A schema file as the caller found it: the text and where it came from. */
export interface Source { text: string; where: string }

/* Provenance lives on every entity and relation: what a statement rests on is
   data on the statement itself. It is reserved: a domain may not redefine
   these names as its own attributes (ADR-0003). */
const PROVENANCE: Record<string, string[] | null> = {
  state: ["proposed", "verified", "disputed", "stale"],
  by: null,      // actor: "user" or an agent id
  at: null,      // ISO date
  source: null,  // list of refs into notes or the append-only stream
};

const ATTR_KINDS = ["text", "number", "enum", "date", "money", "ref", "note"];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d+(\.\d+)?\s+[A-Z]{3}(\s*\/\s*\S+)?$/;

function fail(message: string): never { throw new Error(message); }

/* A value as a message quotes it: a string in quotes, a list in brackets,
   everything else as it prints. */
const r = (value: unknown): string =>
  typeof value === "string" ? `'${value}'`
  : Array.isArray(value) ? `[${value.map(r).join(", ")}]`
  : String(value);

const blank = (value: unknown) => value === null || value === undefined || value === "";

function required(raw: Raw | undefined, key: string, where: string){
  if (!raw || typeof raw !== "object" || blank(raw[key]))
    fail(`${where}: missing required field '${key}'`);
  return raw[key];
}

/* An id may be written in any language: the rule is block.ts's, because a
   view's id names its block. */
function checkId(value: string, where: string){
  if (!isId(value)) fail(`${where}: ${r(value)} is not a valid id (letters, digits, . _ -)`);
  return value;
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

function asTuple(value: unknown): string[] {
  if (blank(value)) return [];
  return asList(value).map(String);
}

/* Attribute declarations, shared by entity types and relation types. */
function parseAttributes(body: Raw, loc: string, coreFields: string[]): Record<string, AttributeSpec> {
  const attrs: Record<string, AttributeSpec> = {};
  for (const [name, given] of Object.entries<Raw | null>(body.attributes || {})){
    const spec = given || {};
    const at = `${loc}, attribute ${name}`;
    if (name in PROVENANCE || coreFields.includes(name))
      fail(`${at}: ${r(name)} is reserved by the core`);
    const kind = String(required(spec, "type", at));
    if (!ATTR_KINDS.includes(kind))
      fail(`${at}: unknown kind ${r(kind)}, expected one of ${r([...ATTR_KINDS].sort())}`);
    const values = (spec.values || []).map(String);
    if (kind === "enum" && !values.length) fail(`${at}: enum needs a non-empty 'values' list`);
    attrs[name] = { name, kind, values,
                    required: Boolean(spec.required ?? false), label: textOf(spec, "label", at) };
  }
  return attrs;
}

function asTypes(body: Raw, key: string, loc: string, entityTypes: Record<string, EntityType>){
  const names = asList(required(body, key, loc)).map(String);
  for (const name of names)
    if (!(name in entityTypes))
      fail(`${loc}: '${key}' references undeclared entity type ${r(name)}`);
  return names;
}

export function parseSchema(text: string, where: string): Schema {
  const raw = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: top level must be a mapping`);

  const schema: Schema = { id: String(required(raw, "id", where)),
                   title: String(required(raw, "title", where)),
                   entity_types: {}, relation_types: {} };

  for (const [typeId, given] of Object.entries<Raw | null>(raw.entities || {})){
    const body = given || {};
    const loc = `${where}: entity type ${typeId}`;
    checkId(String(typeId), loc);
    schema.entity_types[typeId] = {
      id: String(typeId),
      label: textOf(body, "label", loc) ?? String(typeId),
      color: checkColor(body.color, loc) ?? null,
      attributes: parseAttributes(body, loc, ["id", "type", "label", "note"]),
    };
  }

  for (const [relId, given] of Object.entries<Raw | null>(raw.relations || {})){
    const body = given || {};
    const loc = `${where}: relation ${relId}`;
    checkId(String(relId), loc);
    schema.relation_types[relId] = {
      id: String(relId),
      label: textOf(body, "label", loc),
      sources: asTypes(body, "from", loc, schema.entity_types),
      targets: asTypes(body, "to", loc, schema.entity_types),
      attributes: parseAttributes(body, loc, ["type", "from", "to"]),
    };
  }

  if (!Object.keys(schema.entity_types).length)
    fail(`${where}: a schema with no entity types is not useful`);
  return schema;
}

function checkValue(value: unknown, spec: AttributeSpec, loc: string): AttrValue {
  if (spec.kind === "enum"){
    if (!spec.values.includes(String(value))) fail(`${loc}: ${r(value)} not in ${r(spec.values)}`);
    return String(value);
  }
  if (spec.kind === "number"){
    if (typeof value !== "number") fail(`${loc}: expected a number, got ${r(value)}`);
    return value;
  }
  if (spec.kind === "date"){
    if (!DATE.test(String(value))) fail(`${loc}: expected YYYY-MM-DD, got ${r(value)}`);
    return String(value);
  }
  if (spec.kind === "money"){
    if (!MONEY.test(String(value)))
      fail(`${loc}: expected '<amount> <CUR>' optionally '/ period', got ${r(value)}`);
    return String(value);
  }
  return String(value);
}

function checkProvenance(key: string, value: unknown, loc: string): AttrValue {
  const allowed = PROVENANCE[key];
  if (key === "source") return asList(value).map(String);
  if (allowed && !allowed.includes(String(value)))
    fail(`${loc}: ${key} must be one of ${r(allowed)}, got ${r(value)}`);
  return String(value);
}

/* Attributes a thing may carry: those its type declares, plus provenance, plus
   the fields the core owns. Anything else is a typo that would otherwise sit
   there looking meaningful. */
function collect(item: Raw, specs: Record<string, AttributeSpec>, loc: string): Attrs {
  const attrs: Attrs = {};
  for (const spec of Object.values(specs)){
    if (spec.required && blank(item[spec.name]))
      fail(`${loc}: required attribute ${r(spec.name)} is missing`);
  }
  for (const spec of Object.values(specs)){
    if (spec.name in item && item[spec.name] !== null && item[spec.name] !== undefined)
      attrs[spec.name] = checkValue(item[spec.name], spec, `${loc}.${spec.name}`);
  }
  for (const key of Object.keys(PROVENANCE)){
    if (key in item && item[key] !== null && item[key] !== undefined)
      attrs[key] = checkProvenance(key, item[key], loc);
  }
  return attrs;
}

/* A `ref` names another entity of the domain, like the ends of a relation, so
   it can only be checked once every entity is read: a ref may point forward. */
function checkRefs(attrs: Attrs, specs: Record<string, AttributeSpec>, byId: Record<string, Entity>, loc: string){
  for (const spec of Object.values(specs))
    if (spec.kind === "ref" && spec.name in attrs && !(String(attrs[spec.name]) in byId))
      fail(`${loc}.${spec.name}: ${r(attrs[spec.name])} is not an entity of this domain`);
}

/* A `note` attribute names a note of the base the domain sits in, by its path
   from the base's root, as the entity's own `note` does. The caller hands over
   the notes, because only it has read the base. */
function checkNotes(attrs: Attrs, specs: Record<string, AttributeSpec>, notes: ReadonlySet<string>, loc: string){
  for (const spec of Object.values(specs))
    if (spec.kind === "note" && spec.name in attrs && !notes.has(String(attrs[spec.name])))
      fail(`${loc}.${spec.name}: ${r(attrs[spec.name])} is not a note of this base`);
}

/* `notes` is the path of every note of the base, from its root. */
export function parseDomain({ text, where }: Source, schemas: Record<string, Source>,
                            notes: ReadonlySet<string>): Domain {
  const raw = parseYaml(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail(`${where}: top level must be a mapping`);

  const schemaName = String(required(raw, "schema", where));
  const found = schemas[schemaName];
  if (!found) fail(`${where}: schema ${r(schemaName)} not found at ${schemaName}.yaml`);
  const schema = parseSchema(found.text, found.where);

  const entities: Entity[] = [];
  const seen = new Set<string>();
  for (const item of raw.entities || []){
    let loc = `${where}: entity`;
    const id = checkId(String(required(item, "id", loc)), loc);
    loc = `${where}: entity ${id}`;
    if (seen.has(id)) fail(`${loc}: duplicate id`);
    seen.add(id);
    const typeId = String(required(item, "type", loc));
    if (!(typeId in schema.entity_types)) fail(`${loc}: undeclared type ${r(typeId)}`);
    const etype = schema.entity_types[typeId];

    const known = new Set([...Object.keys(etype.attributes), ...Object.keys(PROVENANCE),
                           "id", "type", "label", "note"]);
    for (const key of Object.keys(item))
      if (!known.has(key))
        fail(`${loc}: attribute ${r(key)} is not declared for type ${r(typeId)}`);

    const note = textOf(item, "note", loc);
    if (note !== null && !notes.has(note)) fail(`${loc}: note ${r(note)} is not a note of this base`);
    const attrs = collect(item, etype.attributes, loc);
    checkNotes(attrs, etype.attributes, notes, loc);
    entities.push({ id, type: typeId, label: requiredText(item, "label", loc), attrs, note });
  }

  const byId = Object.fromEntries(entities.map((e) => [e.id, e]));
  for (const entity of entities)
    checkRefs(entity.attrs, schema.entity_types[entity.type].attributes, byId, `${where}: entity ${entity.id}`);
  const relations: Relation[] = [];
  for (const item of raw.relations || []){
    let loc = `${where}: relation`;
    const relType = String(required(item, "type", loc));
    const source = String(required(item, "from", loc));
    const target = String(required(item, "to", loc));
    loc = `${where}: relation ${relType} ${source}->${target}`;
    if (!(relType in schema.relation_types)) fail(`${loc}: undeclared relation type ${r(relType)}`);
    const rspec = schema.relation_types[relType];
    const ends: [string, string[], string][] = [[source, rspec.sources, "from"],
                                                [target, rspec.targets, "to"]];
    for (const [endpoint, allowed, side] of ends){
      if (!(endpoint in byId)) fail(`${loc}: unknown entity ${r(endpoint)}`);
      if (!allowed.includes(byId[endpoint].type))
        fail(`${loc}: '${side}' is ${r(byId[endpoint].type)} but ${r(relType)} `
             + `only accepts ${r(allowed)}`);
    }
    const known = new Set([...Object.keys(rspec.attributes), ...Object.keys(PROVENANCE),
                           "type", "from", "to"]);
    for (const key of Object.keys(item))
      if (!known.has(key)) fail(`${loc}: unexpected field ${r(key)}`);

    const attrs = collect(item, rspec.attributes, loc);
    checkRefs(attrs, rspec.attributes, byId, loc);
    checkNotes(attrs, rspec.attributes, notes, loc);
    relations.push({ type: relType, source, target, attrs });
  }

  const views: View[] = [];
  for (const item of raw.views || []){
    let loc = `${where}: view`;
    const id = checkId(String(required(item, "id", loc)), loc);
    loc = `${where}: view ${id}`;
    const etypes: string[] = (item.entity_types || Object.keys(schema.entity_types)).map(String);
    const rtypes: string[] = (item.relation_types || Object.keys(schema.relation_types)).map(String);
    const pools: [string[], Record<string, unknown>, string][] =
      [[etypes, schema.entity_types, "entity type"], [rtypes, schema.relation_types, "relation type"]];
    for (const [chosen, pool, what] of pools)
      for (const value of chosen)
        if (!(value in pool)) fail(`${loc}: unknown ${what} ${r(value)}`);

    /* Provenance is carried by every entity whatever its type, so a view may
       group and caption by it. Grouping a diagram by `state` is the natural view of
       a base whose content is claims awaiting confirmation, and refusing it makes
       the one thing provenance exists for — telling a guess from a fact — the
       one thing a diagram cannot be arranged by. */
    const has = (name: string) => name in PROVENANCE
      || etypes.some((t) => name in schema.entity_types[t].attributes);

    const groupBy = String(item.group_by ?? "type");
    if (groupBy !== "type" && !has(groupBy))
      fail(`${loc}: group_by ${r(groupBy)} is not an attribute of any included type`);

    /* Both accept a single name or a list; several attributes make one caption. */
    const summaryFrom = asTuple(item.summary_from);
    for (const value of summaryFrom)
      if (!has(value))
        fail(`${loc}: summary_from ${r(value)} is not an attribute of any included type`);
    const edgeLabelFrom = asTuple(item.edge_label_from);
    for (const value of edgeLabelFrom)
      if (!rtypes.some((t) => value in schema.relation_types[t].attributes))
        fail(`${loc}: edge_label_from ${r(value)} is not an attribute `
             + "of any included relation type");

    views.push({ id, title: requiredText(item, "title", loc),
                 entity_types: etypes, relation_types: rtypes, group_by: groupBy,
                 summary_from: summaryFrom, edge_label_from: edgeLabelFrom,
                 direction: String(item.direction ?? "TD"),
                 legend: Boolean(item.legend ?? true),
                 target_note: textOf(item, "target_note", loc) });
  }

  return { schema, entities, relations, views };
}


/* Anything not yet verified is marked on the drawing itself. A diagram that shows a
   guess and a fact identically is worse than no diagram, and this is the cheapest
   possible enforcement of that - no renderer knows about provenance. */
const STATE_MARK: Record<string, string> = { proposed: "?", disputed: "\u26a0", stale: "\u231b" };

/* Join a label, an attribute value and a provenance marker into one caption. */
function compose(...parts: unknown[]): string | null {
  const pieces: string[] = [];
  for (const part of parts){
    if (part && typeof part === "object" && !Array.isArray(part)){
      const mark = STATE_MARK[String((part as Attrs).state ?? "")];
      if (mark) pieces.push(mark);
    } else if (part !== null && part !== undefined && part !== ""){
      pieces.push(String(part));
    }
  }
  return pieces.join(" \u00b7 ") || null;
}

/* Turn a view into the plain graph the renderers already understand.
 *
 * This is why entities are one module and no renderer knows of them: every
 * diagram, whatever it is a diagram *of*, is the same shape by the time it is
 * drawn.
 */
export function project(domain: Domain, view: View): Graph {
  const schema = domain.schema;
  const included = domain.entities.filter((e) => view.entity_types.includes(e.type));
  const ids = new Set(included.map((e) => e.id));

  let layers: Layer[];
  let keyOf: Record<string, string>;
  if (view.group_by === "type"){
    const order = view.entity_types.filter((t) => included.some((e) => e.type === t));
    layers = order.map((t) => ({ id: t, label: schema.entity_types[t].label,
                                 color: schema.entity_types[t].color }));
    keyOf = Object.fromEntries(included.map((e) => [e.id, e.type]));
  } else {
    /* Enum order from the schema first, so grouping follows the meaning the
       domain declared rather than the order entities happen to be written in. */
    const values: string[] = [];
    /* Provenance has its own declared order, and it is the order of a life:
       proposed, then confirmed or disputed, then gone stale. */
    const provenance = PROVENANCE[view.group_by];
    if (Array.isArray(provenance)) values.push(...provenance);
    for (const t of view.entity_types){
      const spec = schema.entity_types[t].attributes[view.group_by];
      if (spec && spec.kind === "enum")
        for (const v of spec.values) if (!values.includes(v)) values.push(v);
    }
    for (const entity of included){
      const value = String(entity.attrs[view.group_by] ?? "");
      if (value && !values.includes(value)) values.push(value);
    }
    const present = values.filter((v) =>
      included.some((e) => String(e.attrs[view.group_by] ?? "") === v));
    /* Layer ids are positional, not slugged from the label: a label may be in
       any script, and an ASCII slug would collapse every non-Latin one to the
       same empty string. The label carries the human text. */
    const groupId = Object.fromEntries(present.map((v, i) => [v, `grp-${i}`]));
    layers = present.map((v) => ({ id: groupId[v], label: v, color: null }));
    keyOf = Object.fromEntries(included.map((e) =>
      [e.id, groupId[String(e.attrs[view.group_by] ?? "")]]));
  }

  const layerIds = new Set(layers.map((l) => l.id));
  const nodes: GraphNode[] = included.map((e) => ({
    id: e.id,
    label: e.label,
    layer: layerIds.has(keyOf[e.id]) ? keyOf[e.id] : null,
    note: e.note,
    summary: compose(...view.summary_from.map((a) => e.attrs[a]), e.attrs),
    color: schema.entity_types[e.type].color,
  }));

  /* Two relations can differ in attributes the view does not show, and would
     then draw as identical parallel arrows. Collapse them. */
  const edges: GraphEdge[] = [];
  const drawn = new Set<string>();
  for (const r of domain.relations){
    if (!view.relation_types.includes(r.type) || !ids.has(r.source) || !ids.has(r.target))
      continue;
    const label = compose(schema.relation_types[r.type].label,
                          ...view.edge_label_from.map((a) => r.attrs[a]), r.attrs);
    const key = `${r.source}\u0000${r.target}\u0000${label}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    edges.push({ source: r.source, target: r.target, label, color: null });
  }

  return { id: view.id, title: view.title, target_note: view.target_note,
           direction: view.direction, legend: view.legend, layers, nodes, edges };
}
