/* The state of one map: everything a map instance holds, in one place, and
   nothing else. Data only — the behaviour is in the modules beside
   this, each taking the slice of it that it touches. Not live variables of
   the modules, imported across them: a second mount would find the first
   one's nodes, and nobody could see what a function reads. */
import type { Graph, MapModel, MapNode } from "../../../core/planes/map.ts";
import type { PlaneHost as Host } from "../../page/plane.ts";

export interface View { x: number; y: number; k: number }

export interface MapDom {
  stage: HTMLElement; svg: SVGSVGElement; scene: SVGGElement; glows: SVGDefsElement;
  /* As wide as the reader stands over the stage (`#stage-free`, graph.css). */
  taken: HTMLElement;
  hulls: SVGGElement; edges: SVGGElement; nodes: SVGGElement; band: SVGRectElement;
  mini: SVGSVGElement; minidots: SVGGElement; miniframe: SVGRectElement;
  count: HTMLElement; sel: HTMLButtonElement; exportBtn: HTMLButtonElement | null;
  fit: HTMLButtonElement; reset: HTMLButtonElement;
  /* What the map put into the page's toolbar, to take out again. */
  tools: HTMLElement[];
}

/* One lit edge of the selection: its line, and the gradient that fades it from
   the selected end. An edge between two selected notes is lit whole, with none. */
export interface Lit { ln: SVGLineElement; grad?: SVGLinearGradientElement; from?: string; to?: string }

/* One area of an atlas: its box, its name, and the nodes it holds. Made when
   the map is drawn, and on every frame of a drag moved, not made again. */
export interface Area { rect: SVGRectElement; tag: SVGTextElement; nodes: MapNode[] }

/* The corner's transform from the map's coordinates, kept because a press has
   to run it backwards. */
export interface MiniAt { k: number; cx: number; cy: number; w: number; h: number }

export interface MapState {
  host: Host;
  model: MapModel;
  /* Every listener and subscription of this instance is added with it, so one
     abort takes the instance down. */
  signal: AbortSignal;
  dom: MapDom;
  graph: Graph;
  /* Moved constantly; replaced never — the fields change, not the object. A
     module's `let` would let another layer assign a new object and leave
     everyone else with the old one. */
  view: View;
  sel: Set<string>;
  /* The nodes that passed the filter; replaced on every application of it. */
  shown: Set<string>;
  lines: { at: Map<string, SVGLineElement[]>; lit: Lit[] };
  areas: Area[];
  mini: { at: MiniAt | null; size: { w: number; h: number } | null };
  /* The note the map last looked at, to tell on a return whether the reader
     moved on (mount.ts). Written where the map looks, its own press included:
     not learned by listening to `open`, the page's word to the reader, which a
     plane has no other use for. */
  seen: string | null;
  /* The node that holds the map's one stop in the Tab order (keyboard.ts). */
  stop: string | null;
}

export function createState(host: Host, model: MapModel, signal: AbortSignal, dom: MapDom): MapState {
  return { host, model, signal, dom,
           /* The model's graph, not a copy: what a save rebuilds is what the next
              mount finds, positions included. A copy would have to be
              written back on every take-down, and forgetting to is silent. */
           get graph(){ return model.graph; },
           set graph(next: Graph){ model.graph = next; },
           view: { x: 0, y: 0, k: 1 },
           sel: new Set(), shown: new Set(), lines: { at: new Map(), lit: [] }, areas: [],
           mini: { at: null, size: null }, seen: null, stop: null };
}
