/* A part of the page behind its own error boundary: one that fails to
   draw says so where it would have been and on the status line, and the rest
   of the page goes on. Under a single boundary a reader that threw would take
   the bar, the switch and the map down with it — the half-alive page the
   planes do not allow either.

   Its own module rather than chrome.tsx's: the reader's view puts regions
   inside itself, and chrome.tsx imports the reader's view. */
import { Component } from "react";
import type { ReactNode } from "react";
import type { Say } from "../../core/words/index.ts";

interface RegionProps {
  /* The part's name, already said in the interface language. */
  name: string;
  /* The words of the page or the screen the part sits in. */
  t: Say;
  say(text: string): void;
  /* Tried again when this changes. Without it a part that failed once would
     stay failed for the page's life: one note whose diagram could not be drawn
     would leave the reader dead until a reload, where only that note should
     fail. */
  retry?: unknown;
  children?: ReactNode;
}

const said = (err: unknown) => (err instanceof Error ? err.message : String(err));
const sentence = (props: RegionProps, why: string) =>
  props.t("region.refused", { part: props.name, why });

export class Region extends Component<RegionProps, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError(err: unknown){
    return { failed: said(err) };
  }
  componentDidCatch(err: unknown){
    /* After the commit, not in it. A part caught here is caught before the
       root's own layout effect, which says the page's first line as the plane
       stands — and that line would cover the failure of a part that failed as
       the page booted. */
    const text = sentence(this.props, said(err));
    queueMicrotask(() => this.props.say(text));
  }
  componentDidUpdate(before: RegionProps){
    if (this.state.failed !== null && !Object.is(before.retry, this.props.retry)) this.setState({ failed: null });
  }
  render(){
    if (this.state.failed === null) return this.props.children;
    return <p className="region-refused">{sentence(this.props, this.state.failed)}</p>;
  }
}
