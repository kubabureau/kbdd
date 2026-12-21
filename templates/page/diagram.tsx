/* A diagram inside a note, drawn from the same data as the map — no Mermaid, no
   library. It does not know
   where a click leads: whoever draws passes it in. */
import { useId } from "react";
import type { CSSProperties } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { paint } from "../../core/palette.ts";
import type { PayloadGraph, PayloadLayer } from "../../core/payload.ts";

const BOX_W = 210, BOX_H = 66, GAP_X = 26, GAP_Y = 78, PAD = 22, LABEL_H = 20;

interface Row { layer: PayloadLayer | null; ids: string[]; box?: { x: number; y: number; w: number; h: number } }
export interface Layout { rows: Row[]; pos: Record<string, { x: number; y: number }>; width: number; height: number }

/* Layers top to bottom, a layer's nodes side by side and centred on the widest
   row; nodes of no known layer last. */
export function layoutGraph(g: PayloadGraph): Layout {
  const rows: Row[] = [];
  for (const layer of g.layers){
    const ids = g.nodes.filter((n) => n.layer === layer.id).map((n) => n.id);
    if (ids.length) rows.push({ layer, ids });
  }
  const loose = g.nodes.filter((n) => !n.layer || !g.layers.some((l) => l.id === n.layer));
  if (loose.length) rows.push({ layer: null, ids: loose.map((n) => n.id) });

  const widest = Math.max(1, ...rows.map((r) => r.ids.length));
  const total = widest * BOX_W + (widest - 1) * GAP_X;
  const pos: Layout["pos"] = {};
  let y = PAD;
  for (const row of rows){
    const w = row.ids.length * BOX_W + (row.ids.length - 1) * GAP_X;
    const x0 = PAD + (total - w) / 2;
    const top = y + (row.layer ? LABEL_H : 0);
    row.ids.forEach((id, k) => { pos[id] = { x: x0 + k * (BOX_W + GAP_X), y: top }; });
    row.box = { x: x0 - 12, y, w: w + 24, h: BOX_H + (row.layer ? LABEL_H : 0) + 12 };
    y = top + BOX_H + GAP_Y;
  }
  return { rows, pos, width: total + PAD * 2, height: y - GAP_Y + PAD };
}

export function Diagram({ graph, open }: { graph: PayloadGraph; open?(id: string): void }){
  const L = layoutGraph(graph);
  /* An id is the document's, and a note may hold several diagrams: one fixed
     id would be several elements with it. React's id is unique per page
     but spelt with characters a `url(#…)` reference need not survive. */
  const arrow = "dg-arrow-" + useId().replace(/[^A-Za-z0-9_-]/g, "");
  const centre = (id: string) => {
    const p = L.pos[id];
    return p ? { x: p.x + BOX_W / 2, y: p.y + BOX_H / 2 } : null;
  };
  return <svg className="dg" viewBox={`0 0 ${L.width} ${L.height}`} preserveAspectRatio="xMidYMin meet">
    <defs>
      <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0 0 L8 4 L0 8 z" className="dg-arrow" />
      </marker>
    </defs>
    {L.rows.filter((row) => row.layer && row.box).map((row) => <g key={row.layer!.id}>
      <rect className="dg-band" x={row.box!.x} y={row.box!.y} width={row.box!.w} height={row.box!.h} rx={10} />
      <text className="dg-band-label" x={row.box!.x + 12} y={row.box!.y + 14}>{row.layer!.label}</text>
    </g>)}
    {graph.edges.map((e, k) => {
      const a = centre(e.s), b = centre(e.t);
      if (!a || !b) return null;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const trim = (p: { x: number; y: number }, sign: number) => ({
        x: p.x + (sign * dx / d) * Math.min(BOX_W / 2, Math.abs(d / 2)),
        y: p.y + (sign * dy / d) * Math.min(BOX_H / 2 + 4, Math.abs(d / 2)),
      });
      const from = trim(a, 1), to = trim(b, -1);
      return <g key={k}>
        <line className="dg-edge" x1={from.x} y1={from.y} x2={to.x} y2={to.y} markerEnd={`url(#${arrow})`} />
        {e.label && <text className="dg-edge-label" x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 3}>{e.label}</text>}
      </g>;
    })}
    {graph.nodes.map((n) => {
      const p = L.pos[n.id];
      if (!p) return null;
      const dot = { "--dot": paint(n.color, "var(--accent)") } as CSSProperties;
      const words = <><b>{n.label}</b>{n.summary && <span>{n.summary}</span>}</>;
      /* A box that opens a note is a button, so the keyboard reaches it;
         a box that names none is a picture and stays out of the Tab order. */
      return <foreignObject key={n.id} x={p.x} y={p.y} width={BOX_W} height={BOX_H}>
        {n.note && open
          ? <button type="button" className="dg-node linked" style={dot} onClick={() => open(n.note!)}>{words}</button>
          : <div className="dg-node" style={dot}>{words}</div>}
      </foreignObject>;
    })}
  </svg>;
}

/* For the browser tests' hook (`__kbdd.drawDiagram`), which draws into an element
   it made and reads the result in the same breath: rendered under flushSync, so
   the drawing is there when the call returns. Handed the graph rather than its
   name: a component module that read the page's payload for itself would be
   one more module reading a global, for the sake of a test. */
export function drawDiagram(el: HTMLElement, g: PayloadGraph | undefined, open?: (id: string) => void): void {
  if (!g) return;
  const root = createRoot(el);
  flushSync(() => root.render(<Diagram graph={g} open={open} />));
}
