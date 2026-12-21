/* The React side of the interface language: the hook a part draws again
 * with when the language changes, and the language switch. The base page's bar
 * and the connection screen share both; each hands in its own store, the host's
 * `language` or the screen's. Plain DOM code listens with `host.on("lang")`. */
import { useSyncExternalStore } from "react";
import { LANGS } from "../../core/words/index.ts";
import type { LangStore, Say } from "../../core/words/index.ts";

/* The words, said again when the language changes. The language itself is the
   snapshot, so a part draws again on a switch and at no other time. */
export function useWords(store: LangStore): Say {
  useSyncExternalStore(store.subscribe, store.lang);
  return store.t;
}

/* It shows the language it leads to, by its code, which reads the same in every
   interface. With two languages that is the other one. */
export function LangSwitch({ store }: { store: LangStore }){
  const t = useWords(store);
  const to = LANGS.find((l) => l !== store.lang())!;
  const says = t("bar.lang_switch");
  return <button type="button" className="tbtn" id="btn-lang" aria-label={says} title={says}
                 onClick={() => store.set(to)}>{to.toUpperCase()}</button>;
}
