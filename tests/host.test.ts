/* The page's host: what the reader, the bar and a plane share.
 *
 *     node tests/host.test.ts
 *
 * No browser: the host touches the DOM only through the two parts it is handed,
 * so a stand-in for each is enough. */
import "./machine-guard.ts";
import { noteLinks } from "../core/links.ts";
import { buildPayload, readNotes } from "../core/spa.ts";
import type { Filter } from "../core/plane.ts";
import { spaPage } from "../shell/assemble.ts";
import { createHost } from "../templates/page/host.ts";
import type { HostParts } from "../templates/page/host.ts";
import type { Plane } from "../templates/page/plane.ts";
import { ok, report } from "./harness.ts";

const TYPES = { known: ["note", "index"], default: "index" };
const notes = readNotes([
  { path: "README.md", text: "# Корень\n\n[вложенная](kb/README.md)\n" },
  { path: "kb/README.md", text: "---\ntype: note\n---\n\n# Вложенная\n" },
], TYPES, noteLinks);
const payload = buildPayload({ id: "t", notes, graphs: [],
  base: { types: [{ id: "note", label: "Заметки", color: null }, { id: "index", label: "Указатели", color: null }],
          default: "index", strict: true, knowledge: [], bases: {}, language: "en" },
  layout: { path: "layout.json", text: null } });
/* Stand-ins: a text node and an element, as far as `inPanel` looks at them. The
   toolbar and the corner are only handed on, never asked. */
const inside = { nodeType: 3 } as unknown as Node & EventTarget;
const outside = { nodeType: 1 } as unknown as Node & EventTarget;
const parts = () => ({ toolbar: {} as HTMLElement, corner: {} as HTMLElement, status: { textContent: "" as string | null },
                       bar: { getBoundingClientRect: () => ({ bottom: 57 }) },
                       panels: [{ contains: (n: Node | null) => n === inside }] }) satisfies HostParts;

const host = createHost(payload, parts());
ok("a note is found by the name it answers to", host.note("kb/README.md")?.title === "Вложенная");
ok("and by its path", host.note("README.md")?.id === "README.md");
ok("every type is on at first, and nothing is typed",
   host.filter().text === "" && [...host.filter().types].sort().join() === "index,note");

let heard = 0;
const stop = host.on("notes", () => { heard++; });
host.updateNote("kb/README.md", "---\ntype: note\n---\n\n# Правленая\n");
ok("a save is read again and heard once", host.note("kb/README.md")?.title === "Правленая" && heard === 1);
ok("and keeps the name it answers to", host.notes().map((n) => n.id).sort().join() === "README.md,kb/README.md");
stop();
host.updateNote("kb/README.md", "# Снова\n");
ok("an unsubscribed listener hears nothing more", heard === 1);

/* Typed by a cast, not an annotation: assigned only inside the listener, an
   annotated `null` stays `null` to the compiler at the line that reads it. */
let said = null as Filter | null;
host.on("filter", (f) => { said = f; });
host.setFilter({ text: "корень", types: new Set(["index"]), bases: true });
ok("a new filter is kept and announced", host.filter().text === "корень" && said?.text === "корень");

const opened: string[] = [], focused: string[] = [];
host.on("open", (id) => opened.push(id));
host.on("focus", (id) => focused.push(id));
host.openNote("README.md"); host.focus("kb/README.md");
ok("open and focus are announced with the note", opened.join() === "README.md" && focused.join() === "kb/README.md");

const read: (string | null)[] = [];
host.on("reading", (id) => read.push(id));
ok("nothing is read at first", host.reading() === null);
host.setReading("README.md"); host.setReading("README.md"); host.setReading(null);
ok("what the reader shows is kept and announced once per change",
   read.length === 2 && read[0] === "README.md" && read[1] === null && host.reading() === null,
   JSON.stringify(read));

/* An atlas: its own notes are read again by their base's vocabulary and keep
   what the build landed in the neighbours. */
const README = { id: "home:README", path: "README.md", file: "README.md", base: "home",
                 title: "Дом", type: "index", status: null, updated: null, body: "",
                 links: ["kept.md", "left:out"], files: [], reaching: ["left:out"] };
const atlas = createHost({ ...payload, ownAddress: "home", notes: [README],
                           groups: { base: { label: "Базы", color: null }, index: { label: "Указатели", color: null } },
                           types: { known: ["base", "index"], default: "base" },
                           ownTypes: TYPES }, parts());
atlas.updateNote("home:README", "# Дом\n\n[к своей](kept.md)\n");
ok("an untyped own note of an atlas takes its base's default, not the atlas's",
   atlas.note("home:README")?.type === "index", atlas.note("home:README")?.type);
ok("and keeps its edges into the neighbours", atlas.note("home:README")?.links.join() === "kept.md,left:out",
   atlas.note("home:README")?.links.join());

/* A note whose path on the map is not where it lies: a neighbour's, qualified
   whole. Read again, its links resolve from the file and its name comes from
   the file — from the qualified path a link would land beside the base's
   name, not beside the note. */
const OUT = { id: "left:out", path: "left:out.md", file: "notes/out.md", base: "left", foreign: true,
              title: "Наружу", type: "index", status: null, updated: null, body: "", links: [], files: [] };
const far = createHost({ ...payload, ownAddress: "home", notes: [OUT],
                         groups: { base: { label: "Базы", color: null }, index: { label: "Указатели", color: null } },
                         types: { known: ["base", "index"], default: "base" },
                         ownTypes: TYPES }, parts());
far.updateNote("left:out", "[рядом](near.md)\n");
ok("a note that lies elsewhere than its path resolves its links from where it lies",
   far.note("left:out")?.links.join() === "notes/near.md", far.note("left:out")?.links.join());
ok("and with no heading is named by its file", far.note("left:out")?.title === "out",
   far.note("left:out")?.title);

/* A save that brings a type nobody carried: with no chip for it, and a
   filter that shows only what a chip switched on, the note would leave the map
   until a reload. The host keeps the chips, and the new one comes on. */
const loose = buildPayload({ id: "l", graphs: [],
  notes: readNotes([{ path: "a.md", text: "---\ntype: whatever\n---\n\n# А\n" }],
                   { known: null, default: "note" }, noteLinks),
  /* `null` on purpose, though the type says a string: parsed, a base with no
     vocabulary gets `note` here (core/base.ts). Typing the test does not change
     what it feeds the code. */
  base: { types: [], default: null as unknown as string, strict: false, knowledge: [], bases: {}, language: "en" },
  layout: { path: "layout.json", text: null } });
const grows = createHost(loose, parts());
ok("the chips at first are the payload's", Object.keys(grows.groups()).join() === "whatever");
const told: string[] = [];
grows.on("notes", () => told.push("notes"));
grows.on("filter", () => told.push("filter"));
grows.updateNote("a", "---\ntype: fresh\n---\n\n# А\n");
ok("a type nobody carried gets a chip, named by itself", grows.groups().fresh?.label === "fresh",
   JSON.stringify(grows.groups()));
ok("and comes on, so the note stays shown", grows.filter().types.has("fresh"));
ok("the notes are heard before the filter that follows them", told.join() === "notes,filter", told.join());
grows.setFilter({ text: "", types: new Set(["fresh"]), bases: true });
told.length = 0;
grows.updateNote("a", "---\ntype: whatever\n---\n\n# А\n");
ok("a type switched off stays off when a note comes back to it",
   !grows.filter().types.has("whatever") && told.join() === "notes", told.join());

const own = parts();
createHost(payload, own).status("Сохранено: a.md");
ok("the status is written where the page shows it", own.status.textContent === "Сохранено: a.md");

/* What a plane may ask of the page's own furniture, without reading it. */
const furniture = parts();
const asked = createHost(payload, furniture);
ok("the inset is where the page's bar ends", asked.inset() === 57);
ok("an event inside a panel is the panel's, a text node included", asked.inPanel(inside) === true);
ok("one outside is not", asked.inPanel(outside) === false);
ok("and no target is nobody's", asked.inPanel(null) === false);
ok("the corner is handed over as given", asked.corner === furniture.corner);

/* The interface language: the base language at first, switched by the page,
   and heard by every part that shows words. */
const speaks = createHost(payload, parts());
ok("the host speaks the payload's language", speaks.lang() === "en" && speaks.t("reader.larger") === "Larger");
const switched: string[] = [];
speaks.on("lang", (l) => switched.push(l));
const t = speaks.t;
speaks.setLang("ru"); speaks.setLang("ru");
ok("a switch is kept and heard once", speaks.lang() === "ru" && switched.join() === "ru", switched.join());
ok("and the same `t` speaks the new language, so a part holding it need not ask again",
   t("reader.larger") === "Крупнее" && t("reader.scale_now", { percent: 90 }) === "сейчас 90%");
/* Text the page writes into the base's files is the base's, not the person's. */
ok("tBase keeps the base language after the person switches",
   speaks.tBase("map.layout_file_note").startsWith("Node positions") && speaks.t("map.layout_file_note").startsWith("Положения"));
/* A base language the tool has no words for: English, not keys. */
const wrong = createHost({ ...payload, language: "de" }, parts());
ok("a payload with a language the page has no words for speaks English",
   wrong.lang() === "en" && wrong.t("reader.larger") === "Larger");
/* A base that declares Russian: its page speaks Russian with no switch, and
   says so in the file before a script runs. */
const russian = { ...payload, language: "ru" as const };
const ruHost = createHost(russian, parts());
ok("a page of a base that declares Russian speaks Russian", ruHost.lang() === "ru" && ruHost.t("reader.larger") === "Крупнее");
ok("and its file says so in <html lang>", (await spaPage(russian)).includes('<html lang="ru">'));
/* The person's kept choice, handed in by the page (page.ts): the host starts
   from it by the one rule, and the base's words stay the base's. */
const chosen = createHost(payload, parts(), "ru");
ok("a kept choice the host starts from", chosen.lang() === "ru" && chosen.t("reader.larger") === "Крупнее");
ok("and the base's words stay in what the base declared", chosen.tBase("map.layout_file_note").startsWith("Node positions"));
ok("a kept choice that is not a language is ignored", createHost(payload, parts(), "de").lang() === "en");
/* The switch is the store's, and the host hears it as `lang`. */
const stored = createHost(payload, parts());
const heardLang: string[] = [];
stored.on("lang", (l) => heardLang.push(l));
stored.interfaceLanguage.set("ru");
ok("a switch made on the host's store is heard as `lang`", stored.lang() === "ru" && heardLang.join() === "ru");

/* On an atlas too, a type called `base` is a base's own type with its own
   label: the collapsed bases are no type, and their chip is the bar's. */
const chips = createHost({ ...payload, ownAddress: "home", notes: [README],
                           groups: { base: { label: "Основания", color: null }, index: { label: "Указатели", color: null } },
                           types: { known: ["base", "index"], default: "base" },
                           ownTypes: TYPES }, parts());
chips.setLang("ru");
ok("the atlas leaves a type called base as the base declared it", chips.groups().base.label === "Основания",
   JSON.stringify(chips.groups()));
ok("and the collapsed bases start shown", chips.filter().bases);
/* On one base `base` is a type like any other, and its label is the base's. */
const single = createHost({ ...payload, groups: { base: { label: "Основания", color: null } } }, parts());
single.setLang("ru");
ok("a base's own type called `base` keeps its declared label",
   single.groups().base.label === "Основания", JSON.stringify(single.groups()));

/* What a plane is handed, asked of the contract rather than of a plane: the
   page's writers are not in it, nor the page's word to the reader, so a plane
   reaching for either does not compile. Held by `typecheck`: a
   contract widened back to the whole host makes these two lines lie, and the
   compiler says so before the run does. */
type Handed = Parameters<Plane<unknown>["mount"]>[2];
const noWriter: [Extract<keyof Handed, "payload" | "updateNote" | "setFilter" | "setReading" | "focus">] extends [never]
  ? true : false = true;
const noOpen: "open" extends Parameters<Handed["on"]>[0] ? false : true = true;
ok("a plane is not handed the page's writers", noWriter);
ok("nor its word to the reader", noOpen);

report();
