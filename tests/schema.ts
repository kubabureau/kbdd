/* Checks a value against the subset of JSON Schema the MCP contract uses, so
 * the tests can hold every tool's answer to the shape it declares.
 *
 * Written here rather than taken from a package: the subset is nine keywords,
 * a validator for all of JSON Schema would be the repository's only reason for
 * a dependency, and it would accept keywords this contract has decided not to
 * use. Test code; it is not shipped. */
import type { Schema } from "../shell/mcp.ts";

const KEYWORDS = new Set(["type", "properties", "required", "additionalProperties", "items",
                          "enum", "anyOf", "minItems", "maxItems"]);

/* The JSON type of a value, in the schema's own words. */
function kind(value: unknown){
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function fits(type: string, value: unknown){
  if (type === "integer") return Number.isInteger(value);
  return kind(value) === type;
}

/* `null` when the value fits; otherwise where it does not and why, as the
   first mismatch found. One mismatch is enough to fail a test, and the first
   is the one to fix. */
export function validate(schema: Schema, value: unknown, at = "$"): string | null {
  if (schema.type !== undefined){
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((type) => fits(type, value)))
      return `${at}: expected ${allowed.join(" or ")}, got ${kind(value)}`;
  }
  if (schema.enum && !schema.enum.some((one) => one === value))
    return `${at}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`;
  if (schema.anyOf && !schema.anyOf.some((branch) => validate(branch, value, at) === null))
    return `${at}: fits none of ${schema.anyOf.length} shapes`;

  if (kind(value) === "object"){
    const object = value as Record<string, unknown>;
    for (const name of schema.required ?? [])
      if (!(name in object)) return `${at}.${name}: required`;
    for (const [name, field] of Object.entries(object)){
      const own = schema.properties?.[name];
      if (own){
        const why = validate(own, field, `${at}.${name}`);
        if (why) return why;
      } else if (schema.additionalProperties === false){
        return `${at}.${name}: not in the schema`;
      } else if (schema.additionalProperties){
        const why = validate(schema.additionalProperties, field, `${at}.${name}`);
        if (why) return why;
      }
    }
  }

  if (Array.isArray(value)){
    if (schema.minItems !== undefined && value.length < schema.minItems)
      return `${at}: ${value.length} items, at least ${schema.minItems}`;
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      return `${at}: ${value.length} items, at most ${schema.maxItems}`;
    if (schema.items)
      for (const [index, item] of value.entries()){
        const why = validate(schema.items, item, `${at}[${index}]`);
        if (why) return why;
      }
  }
  return null;
}

/* The keywords of a schema that are not in the subset, each with its path. */
export function strangers(schema: Schema, at = "$"): string[] {
  const found: string[] = [];
  for (const [keyword, inner] of Object.entries(schema)){
    if (!KEYWORDS.has(keyword)){ found.push(`${at}.${keyword}`); continue; }
    if (keyword === "properties")
      for (const [name, field] of Object.entries(inner as Record<string, Schema>))
        found.push(...strangers(field, `${at}.properties.${name}`));
    if (keyword === "items") found.push(...strangers(inner as Schema, `${at}.items`));
    if (keyword === "additionalProperties" && inner !== false)
      found.push(...strangers(inner as Schema, `${at}.additionalProperties`));
    if (keyword === "anyOf")
      (inner as Schema[]).forEach((branch, index) =>
        found.push(...strangers(branch, `${at}.anyOf[${index}]`)));
  }
  return found;
}
