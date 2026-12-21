/* The page's status line as a store. Shaped as `HostParts.status` is
   — a `textContent` to write — so the host, and the tests that hand it an
   element instead, need not change; the foot reads it from here. */
export interface Status {
  /* Read as a string, written as an element's is — null included, which an
     element reads back as the empty line. */
  get textContent(): string;
  set textContent(next: string | null);
  subscribe(run: () => void): () => void;
}

export function createStatus(): Status {
  let text = "";
  const listeners = new Set<() => void>();
  return {
    get textContent(): string { return text; },
    set textContent(next: string | null){
      text = next ?? "";
      for (const run of listeners) run();
    },
    subscribe(run){ listeners.add(run); return () => { listeners.delete(run); }; },
  };
}
