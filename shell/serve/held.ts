/* The bases a server holds: every base its registry names, which of them are
 * open, and where a name a base writes in a link answers.
 *
 * Two different lifetimes, deliberately (ADR-0006). Which projects exist is a
 * fact in a file and outlives the process. Which are open is state of this process
 * and dies with it — closing a base changes nothing on disk. The state is the
 * server's, so it lives in what `createHeld` returns, one per server.
 *
 * Each base keeps its own declared knowledge, because one shared list would
 * blind one of them: a base may lie inside another's repository.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { type Base, parseBase } from "../../core/base.ts";
import { Refused } from "../../core/refusal.ts";
import { BASE_FILE } from "../paths.ts";
import { byMachineRule } from "../registry.ts";
import { neighbourAt } from "../read-base.ts";

/* A base this process holds: the registry's word for it, where it is, what it
   reads, whether it is open, and its neighbours by root. */
export interface Held {
  name: string;
  root: string;
  knowledge: string[];
  open: boolean;
  near: { name: string; root: string }[];
  /* Why the base is not here, for a line of the registry whose folder has gone:
     a circumstance, as `kbdd check` and `kbdd bases` call it (ADR-0009), held closed and
     never served. Null for a base that is here. */
  absent: string | null;
}

export interface Holding {
  /* The registry's own word: the connections base, always open. */
  registryName(): string;
  all(): Held[];
  get(name: string): Held | undefined;
  /* The base that sits at a root and is open. */
  heldAt(root: string | null): Held | undefined;
  /* Where each name these bases may write in a link answers. */
  addresses(roots: string[]): Record<string, string | null>;
  /* What a base declares, read by the rule of the place it sits in. */
  declaration(root: string): Base;
  /* The list read again from the registry; a name that survives keeps whether
     it was open, a new one starts open. */
  refresh(): void;
}

export function createHeld(registry: string): Holding {
  const held = new Map<string, Held>();
  let registryName = "";

  /* A base in the machine's own place reads its neighbours by the machine's
     rule: absolute paths, because that is what a list of what is connected here
     looks like (ADR-0006). */
  const declaration = (root: string) =>
    parseBase(readFileSync(join(root, BASE_FILE), "utf8"), `${basename(root)}/${BASE_FILE}`,
              { machine: byMachineRule(registry, root) });

  /* Roots are what bases are compared by, because names are not comparable: the
     name in a link belongs to the base that wrote it, the name in the registry
     belongs to the registry, and `tool` in one is `kbdd` in the other. Matching
     by name loses the neighbour without a word (ADR-0007). */
  const heldAt = (root: string | null) => [...held.values()].find((b) => b.open && b.root === root);

  return {
    registryName: () => registryName,
    all: () => [...held.values()],
    get: (name) => held.get(name),
    heldAt,
    declaration,
    /* Every declared name is in the answer, addressed or not. The names are also
       what tells `neighbour:` from a URL scheme, so leaving out the ones that are
       closed would turn a link into a neighbour that happens to be down into an
       external link to nowhere. A name two bases resolve to two different
       folders is left unaddressed rather than guessed at. */
    addresses(roots){
      const found = new Map<string, string | null>();
      for (const root of roots)
        for (const [name, said] of Object.entries(declaration(root).bases)){
          const at_ = heldAt(neighbourAt(registry, root, said));
          const at = at_ ? `/${at_.name}` : null;
          found.set(name, found.has(name) && found.get(name) !== at ? null : at);
        }
      return Object.fromEntries(found);
    },
    refresh(){
      /* Read whole, then swapped in. A base named in the registry whose folder
         has gone is a refusal, and a refusal halfway through would leave the
         process holding a list that is neither the old one nor the new. */
      const next = new Map<string, Held>();
      const add = (name: string, root: string) => {
        if (next.has(name))
          throw new Refused("two-bases-one-word", { name, roots: `${next.get(name)!.root}, ${root}` },
                            `two bases would answer to /${name}: ${next.get(name)!.root} and ${root}`);
        if (!existsSync(join(root, BASE_FILE))){
          /* The registry itself has to be there: it is the list. A line of it
             that names a folder gone is held absent rather than stopping the
             server, and a write to the list re-reads it without a 400 over a
             line nobody touched. */
          if (resolve(root) === resolve(registry))
            throw new Refused("not-a-base", { root }, `${root} is not a base: no ${BASE_FILE} in it`);
          next.set(name, { name, root, knowledge: [], open: false, near: [],
                           absent: `${root} is not a base on this disk: no ${BASE_FILE} in it` });
          return null;
        }
        const said = declaration(root);
        const was = held.get(name);
        /* Neighbours kept as roots beside their names (ADR-0007). */
        next.set(name, { name, root, knowledge: said.knowledge, open: was ? was.open : true, absent: null,
                         near: Object.entries(said.bases)
                           .map(([near, said_]) => ({ name: near, root: neighbourAt(registry, root, said_) }))
                           .filter((n): n is Held["near"][number] => !!n.root) });
        return said;
      };
      const registered = add(basename(registry), registry)!;
      for (const [name, where] of Object.entries(registered.bases))
        add(name, resolve(registry, where));

      registryName = basename(registry);
      held.clear();
      for (const [name, base] of next) held.set(name, base);
    },
  };
}
