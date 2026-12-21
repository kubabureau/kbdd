/* The Add part (`connection_screen.add_base`): the disk walk and the name a folder joins
   the list under. Like the Bases part, it knows no id of the screen
   around it. */
import { useSyncExternalStore } from "react";
import type { FoldersStore } from "./folders.ts";
import type { LangStore, Say } from "../../core/words/index.ts";
import { useWords } from "../page/words.tsx";
import { tilde } from "./names.ts";

export function AddPart({ folders, lang }: { folders: FoldersStore; lang: LangStore }){
  const t = useWords(lang);
  const { found, name, readOnly } = useSyncExternalStore(folders.subscribe, folders.state);
  return (
    <>
      <p className="lede">{t("connection_screen.picker_lede")}</p>
      <div id="where">{found ? tilde(found.at, found.home) : ""}</div>
      <ul id="folders">
        {found?.parent && <Row label=".." path={found.parent} isBase={false} folders={folders} t={t} />}
        {found?.entries.map((entry) => (
          <Row key={entry.path} label={entry.name} path={entry.path} isBase={entry.base} folders={folders} t={t} />
        ))}
      </ul>
      <div id="act">
        <label htmlFor="name">{t("connection_screen.name")}</label>
        {/* Held by the store and answered in the same event: React draws an
            external store's change synchronously, so the caret stays put. */}
        <input id="name" autoComplete="off" spellCheck={false} value={name}
               onChange={(ev) => folders.setName(ev.target.value)} />
        {/* Unable to be pressed until the walk has answered: there is no folder
            to act on, and a button that does nothing says nothing. */}
        {/* Beside Connect, which is the one act it changes: a base made here is
            made to be written, so Create waits while it is on (ADR-0012). */}
        <label className="ro" title={t("connection_screen.read_only_title")}>
          <input type="checkbox" id="read-only" checked={readOnly}
                 onChange={(ev) => folders.setReadOnly(ev.target.checked)} />
          {t("connection_screen.read_only")}
        </label>
        <button type="button" className="tbtn" id="btn-connect" disabled={!found}
                onClick={() => folders.connect()}>{t("connection_screen.connect")}</button>
        <button type="button" className="tbtn" id="btn-create" disabled={!found || readOnly}
                onClick={() => folders.create()}>{t("connection_screen.create")}</button>
      </div>
    </>
  );
}

function Row({ label, path, isBase, folders, t }: { label: string; path: string; isBase: boolean; folders: FoldersStore; t: Say }){
  return (
    <li className={"folder" + (isBase ? " isbase" : "")}>
      <button type="button" className="walk" onClick={() => folders.walk(path)}>{label}</button>
      {isBase && <span className="tag">{t("connection_screen.is_base")}</span>}
    </li>
  );
}
