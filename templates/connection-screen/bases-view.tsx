/* The Bases part (`connection_screen.bases`): what is connected, and what each base
   declares as its knowledge. A part that knows no id of the screen
   around it, so it can be placed elsewhere — a side panel, another page —
   by mounting it there. The ids and classes inside it are the ones
   connection-screen.css and the browser tests read. */
import { Fragment, useSyncExternalStore } from "react";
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
  return (
    <ul id="bases">
      {shown.map((base) => (
        <Fragment key={base.name}>
          <BaseRow base={base} home={home} open={open === base.name} roster={roster} knowledge={knowledge} lang={lang} />
          {open === base.name && <KnowledgePanel base={base} roster={roster} knowledge={knowledge} lang={lang} />}
        </Fragment>
      ))}
    </ul>
  );
}

function BaseRow({ base, home, open, roster, knowledge, lang }: Stores & { base: Connection; home: string; open: boolean }){
  const t = useWords(lang);
  return (
    <li className={"base" + (base.open ? "" : " down")}>
      {base.open
        ? <a className="name" href={`/${base.name}`}>{base.name}</a>
        : <><span className="name">{base.name}</span>{" "}<span className="atlas">{t("connection_screen.closed")}</span></>}
      {/* Beside the name, in the same quiet word as «closed»: a fact of this
          machine about the base, not something to act on (ADR-0012). */}
      {base.readOnly && <>{" "}<span className="ro" title={t("connection_screen.read_only_title")}>{t("connection_screen.read_only")}</span></>}
      <code>{tilde(base.root, home)}</code>
      <span className="acts">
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
