/* The connection screen's status line as a store. Its own and not the base
   page's `status.ts`: this one says whether the phrase is bad, and giving the
   base page's that flag for another screen's sake would tie two screens to one
   module. */

export interface Line { text: string; bad: boolean }

export interface StatusLine {
  state(): Line;
  subscribe(run: () => void): () => void;
  show(text: string, bad?: boolean): void;
}

export function createStatusLine(): StatusLine {
  let line: Line = { text: "", bad: false };
  const listeners = new Set<() => void>();
  return {
    state: () => line,
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
    show(text, bad = false){
      line = { text, bad };
      for (const run of listeners) run();
    },
  };
}
