/* The surroundings as a plane: the only file through which the page
   reaches it. React inside, behind the same contract the map's island keeps. */
import { createRoot } from "react-dom/client";
import { surroundings, projectSurroundings, startHere } from "../../../core/planes/surroundings.ts";
import type { SurroundingsModel, Group } from "../../../core/planes/surroundings.ts";
import { refuse } from "../../page/plane.ts";
import type { Plane } from "../../page/plane.ts";
import { SurroundingsView } from "./view.tsx";

const ids = (groups: Group[]): string[] => groups.flatMap((g) => g.cards.map((c) => c.note.id));

/* What the surroundings lend `window.__kbdd` while they stand, for the browser
   tests: who is in the middle, who is on either side, and where they would start. */
export interface SurroundingsDebug {
  readonly CENTRE: string | null;
  readonly INCOMING: string[];
  readonly OUTGOING: string[];
  readonly START: string[];
}

export const surroundingsPlane: Plane<SurroundingsModel> = {
  id: "surroundings",
  label: (t) => t("plane.surroundings"),
  hint: (t) => t("plane.surroundings_hint"),
  project: projectSurroundings,
  mount(el, model, host){
    /* A box of its own. The page takes a plane down inside its root's commit,
       where React's rule is not to unmount another root synchronously — a
       development build says so, and a production one quietly finishes the
       unmount after the commit. So the box leaves the slot at once, and its
       root is unmounted a moment later, off the page (plane.ts). */
    const box = document.createElement("div");
    box.className = "surroundings-box";
    el.append(box);
    /* An error while drawing happens in this root, after `mount` returned:
       the page's root cannot catch it, and React alone would leave an empty
       box. Said here, as the page says a plane that failed to stand. */
    const root = createRoot(box, { onUncaughtError: (err) => refuse(box, host, surroundingsPlane.label(host.t), err) });
    root.render(<SurroundingsView model={model} host={host} />);
    /* What the tests read, computed as the view computes it — not read off the
       DOM, which arrives a frame later. */
    const now = () => surroundings(host.notes(), model.semantic, host.reading(), host.filter(), host.groups(), model.baseLanguage);
    return {
      unmount(){ box.remove(); queueMicrotask(() => root.unmount()); },
      /* No `escape`: nothing of its own to drop, so Esc goes on to the reader.

         No gesture here is a held press, and the words are worth copying. All
         of them on Cmd+A, and only these: the page's own select-all would take
         the bar along. */
      selectable: true,
      selectAll(){ getSelection()?.selectAllChildren(box); },
      debug: {
        get CENTRE(){ return now().centre?.id ?? null; },
        get INCOMING(){ return ids(now().incoming); },
        get OUTGOING(){ return ids(now().outgoing); },
        get START(){ return startHere(host.notes(), model.semantic, host.filter(), model.baseLanguage).map((n) => n.id); },
      } satisfies SurroundingsDebug,
    };
  },
};
