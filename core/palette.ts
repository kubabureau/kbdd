/* The colours a base may name: a preset of the numbered palette, or a hex.
 *
 * Apart from `graph.ts`, which parses YAML, because the page draws with these
 * rules and a plane must not carry a YAML parser to colour a node. One rule for
 * a layer, a node and a note type, wherever they are named and drawn.
 */

/* The numbered palette the layers draw from, or a hex colour written out. Both
   forms exist because a layer usually wants one of the six and an occasional
   node wants exactly one shade. */
export const PRESETS = new Set(["1", "2", "3", "4", "5", "6"]);

/* A colour as a page paints it: a preset is the palette's variable, so it
   follows the theme; a hex is itself; nothing is `otherwise`. One rule for a
   layer, a node and a note type, wherever they are drawn. */
export const paint = (color: string | null | undefined, otherwise = "var(--muted)"): string =>
  !color ? otherwise : PRESETS.has(color) ? `var(--c${color})` : color;
