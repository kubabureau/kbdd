/* The Bases part (`connection_screen.bases`): what is connected, and what each base
   declares as its knowledge. A part that knows no id of the screen
   around it, so it can be placed elsewhere — a side panel, another page —
   by mounting it there. The ids and classes inside it are the ones
   connection-screen.css and the browser tests read. */
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { rowsOf, type Row } from "../../core/categories.ts";
import type { Connection, Inside } from "./client.ts";
import type { KnowledgeStore } from "./knowledge.ts";
import { tilde } from "./names.ts";
import { useWords } from "../page/words.tsx";
import type { LangStore } from "../../core/words/index.ts";
import type { RosterStore } from "./roster.ts";

interface Stores { roster: RosterStore; knowledge: KnowledgeStore; lang: LangStore }

function Act({ label, why, run }: { label: string; why?: string; run(): void }){
  return <button type="button" className="tbtn" title={why} onClick={run}>{label}</button>;
}

export function BasesPart({ roster, knowledge, lang }: Stores){
  const list = useSyncExternalStore(roster.subscribe, roster.state);
  const open = useSyncExternalStore(knowledge.subscribe, () => knowledge.state().open);
  /* The connections base is not in the list. It comes with the tool and holds
     the registry — it is the thing the list is made of, not an item in it, and
     closing it would be asking the list about itself (ADR-0006). What it draws
     is reached from the bar instead. */
  const shown = list ? list.bases.filter((b) => !b.fixed) : [];
  const home = list?.home ?? "";
  const rows = rowsOf(shown, list?.sorting.filed ?? []);
  const categories = [...new Set(rows.map((row) => row.category))];
  /* Undefined is every category, and null is the bases that are in none. A
     category that has left the list with its last base is no choice any more. */
  const [asked, choose] = useState<string | null | undefined>(undefined);
  const chosen = asked !== undefined && categories.includes(asked) ? asked : undefined;
  /* A base that has just been connected is shown, whatever was chosen: the
     status line says it is there, and the list has to agree. */
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!list) return;
    const now = new Set(rows.flatMap((row) => row.bases.map(({ base }) => base.name)));
    const before = known.current;
    known.current = now;
    if (before && chosen !== undefined
        && rows.some((row) => row.category !== chosen && row.bases.some(({ base }) => !before.has(base.name)))) choose(undefined);
  }, [list]);
  /* Which base of a project its row shows, by the row: the first one until the
     person chooses. */
  const [sides, setSides] = useState<Record<string, string>>({});
  return (
    <>
      {list?.sorting.fault && <SortFault why={list.sorting.fault} lang={lang} />}
      {/* One group is no choice: a machine that sorts nothing sees the list as
          it was. */}
      {categories.length > 1 && <Categories categories={categories} chosen={chosen} choose={choose} lang={lang} />}
      <ul id="bases">
        {rows.filter((row) => chosen === undefined || row.category === chosen).map((row) => {
          const key = JSON.stringify([row.category, row.project]);
          const seen = row.bases.find(({ base }) => base.name === sides[key]) ?? row.bases[0];
          const twin = chosen === undefined && rows.some((one) => one !== row && one.project === row.project);
          const turn = (name: string) => {
            setSides({ ...sides, [key]: name });
            /* An open panel stays with its row, and now speaks of the base the
               row shows. */
            if (open === seen.base.name && name !== open) knowledge.toggle(name);
          };
          return (
            <Fragment key={key}>
              <BaseRow base={seen.base} called={row.project} among={twin ? row.category : null} sides={<Sides row={row} seen={seen.base.name} turn={turn} lang={lang} />}
                       home={home} open={open === seen.base.name} roster={roster} knowledge={knowledge} lang={lang} />
              {open === seen.base.name && <KnowledgePanel base={seen.base} roster={roster} knowledge={knowledge} lang={lang} />}
            </Fragment>
          );
        })}
      </ul>
    </>
  );
}

function SortFault({ why, lang }: { why: string; lang: LangStore }){
  return <p id="sort-fault" className="lede bad">{useWords(lang)("connection_screen.sort_fault", { why })}</p>;
}

/* What part of the list is seen. The words of the categories are the person's
   own, out of the registry, and are not translated. */
function Categories({ categories, chosen, choose, lang }: { categories: (string | null)[]; chosen: string | null | undefined;
                                                            choose(category: string | null | undefined): void; lang: LangStore }){
  const t = useWords(lang);
  return (
    <div id="categories" role="group" aria-label={t("connection_screen.categories")}>
      <Pick label={t("connection_screen.all")} on={chosen === undefined} run={() => choose(undefined)} />
      {categories.map((category) => (
        <Pick key={JSON.stringify(category)} label={category ?? t("connection_screen.no_category")}
              on={chosen === category} run={() => choose(category)} />
      ))}
    </div>
  );
}

/* The switch between the bases of one project, beside the name they share. A
   base with no side of its own is called by its word. */
function Sides({ row, seen, turn, lang }: { row: Row<Connection>; seen: string; turn(name: string): void; lang: LangStore }){
  const t = useWords(lang);
  if (row.bases.length === 1) return row.bases[0].side === null ? null : <span className="side">{row.bases[0].side}</span>;
  return (
    <span className="sides" role="group" aria-label={t("connection_screen.sides", { project: row.project })}>
      {row.bases.map(({ base, side }) => (
        <Pick key={base.name} label={side ?? base.name} on={base.name === seen} run={() => turn(base.name)} />
      ))}
    </span>
  );
}

function Pick({ label, on, run }: { label: string; on: boolean; run(): void }){
  return <button type="button" className="pick" aria-pressed={on} onClick={run}>{label}</button>;
}

/* `called` is the name of the row, and the word the commands and the links know
   the base by is its title when it is another. `among` is the category, said only
   when another row has the same name. */
function BaseRow({ base, called, among, sides, home, open, roster, knowledge, lang }: Stores & { base: Connection; called: string; among: string | null; sides: ReactNode;
                                                                                          home: string; open: boolean }){
  const t = useWords(lang);
  const word = called === base.name ? undefined : base.name;
  return (
    <li className={"base" + (base.open ? "" : " down")}>
      {base.open
        ? <a className="name" href={`/${base.name}`} title={word}>{called}</a>
        : <><span className="name" title={word}>{called}</span>{" "}<span className="atlas">{t("connection_screen.closed")}</span></>}
      {among !== null && <span className="side">{among}</span>}
      {sides}
      {/* Beside the name, in the same quiet word as «closed»: a fact of this
          machine about the base, not something to act on (ADR-0012). */}
      {base.readOnly && <>{" "}<span className="ro" title={t("connection_screen.read_only_title")}>{t("connection_screen.read_only")}</span></>}
      <code>{tilde(base.root, home)}</code>
      {/* Its own buttons for each base: a second press of a key on Disconnect must
          not reach the next base of the project, which now stands in the row. */}
      <span className="acts" key={base.name}>
        <Act label={base.open ? t("connection_screen.close") : t("connection_screen.open")}
             run={() => roster.act({ do: base.open ? "close" : "open", name: base.name })} />
        <Act label={t("connection_screen.disconnect")} why={t("connection_screen.disconnect_title")}
             run={() => roster.act({ do: "disconnect", name: base.name })} />
        {/* The count is the way in, not a label beside one. What a person wants
            when they see «Knowledge · 0» is to fix it, and the number is the
            thing they are looking at when they want that. */}
        <button type="button" className={"tbtn knows" + (base.notes === null ? " bad" : "")}
                title={base.error || t("connection_screen.knowledge_title")}
                aria-expanded={open} onClick={() => knowledge.toggle(base.name)}>
          {t("connection_screen.knowledge", { n: base.notes === null ? "?" : base.notes })}
        </button>
      </span>
    </li>
  );
}

/* Under the row it belongs to rather than beside it: the list is about one
   base, and a panel that floats has to say which one every time it opens. */
function KnowledgePanel({ base, roster, knowledge, lang }: Stores & { base: Connection }){
  const t = useWords(lang);
  const { at, walk } = useSyncExternalStore(knowledge.subscribe, knowledge.state);
  return (
    <li className="knowledge">
      <div className="declared">
        {!base.knowledge.length && (
          <p className="lede">{t("connection_screen.nothing_declared")}</p>
        )}
        {base.knowledge.map((path) => (
          <div key={path} className="declared-row">
            <code>{path}</code>
            <Act label={t("connection_screen.remove")} why={t("connection_screen.remove_title")}
                 run={() => roster.act({ do: "undeclare", name: base.name, path })} />
          </div>
        ))}
        {/* A declared path that is not on disk stops the base being built at
            all. Here it shows beside the list that caused it, rather than as
            a server error when the base is opened. */}
        {base.error && <p className="lede bad">{base.error}</p>}
      </div>
      <div className="wherein">{at ? `${base.name}/${at}` : base.name}</div>
      <ul className="insides">{walk && <Walk base={base} walk={walk} roster={roster} knowledge={knowledge} lang={lang} />}</ul>
    </li>
  );
}

function Walk({ base, walk, roster, knowledge, lang }: Stores & { base: Connection; walk: Inside }){
  const t = useWords(lang);
  const parent = walk.parent;
  return (
    <>
      {parent !== null && (
        <li className="folder"><button type="button" className="walk" onClick={() => knowledge.step(parent)}>..</button></li>
      )}
      {walk.entries.map((entry) => (
        <Offer key={entry.path} base={base} entry={entry} roster={roster} knowledge={knowledge} lang={lang} />
      ))}
      {!walk.entries.length && <li className="lede">{t("connection_screen.nothing_here")}</li>}
    </>
  );
}

/* One thing that could be declared, with what is in it.
 *
 * The number of notes under a folder is read off the disk and is not a guess
 * about what they are. It is also the whole reason the list is worth showing:
 * `docs 228` beside `vendor 388` is a choice only the person can make, and a
 * guesser would take the bigger one. */
function Offer({ base, entry, roster, knowledge, lang }: Stores & { base: Connection; entry: Inside["entries"][number] }){
  const t = useWords(lang);
  return (
    <li className={"folder" + (entry.folder ? "" : " note")}>
      {entry.folder
        ? <button type="button" className="walk" onClick={() => knowledge.step(entry.path)}>{entry.name}</button>
        /* A note is a leaf, and does not wear the class that means «you can go
           in here». Wearing it, it would read as a button that empties the
           list: the walk would be asked to list a file. */
        : <span className="leaf">{entry.name}</span>}
      {/* Only for a folder: a `.md` file wears its own count in its name. */}
      {entry.folder && <span className="tag">{`${entry.notes} md`}</span>}
      {base.knowledge.includes(entry.path)
        ? <span className="tag on">{t("connection_screen.declared")}</span>
        : <Act label={t("connection_screen.declare")} run={() => roster.act({ do: "declare", name: base.name, path: entry.path })} />}
    </li>
  );
}
