/* The interface's Russian words. `satisfies Words` makes a missing key, an extra
 * key or a function with other parameters a compile error: a half-translated
 * interface does not build.
 */
import type { Words } from "./index.ts";

export const ru = {
  "reader.smaller": "Мельче",
  "reader.larger": "Крупнее",
  "reader.scale_now": (p: { percent: number }) => `сейчас ${p.percent}%`,
  "connection_screen.connected": (p: { n: number }) => `${p.n} подключено`,
  "connection_screen.bases": "Базы",
  "connection_screen.add_base": "Добавить базу",
  "part.counter": "Счётчик",
  "part.registry": "Реестр",
  "part.add": "Добавить",
  "connection_screen.registry_versioned": (p: { where: string }) => `Реестр и наблюдения — в ${p.where}, под гитом.`,
  "connection_screen.registry_unversioned": (p: { where: string }) => `Реестр и наблюдения — в ${p.where}. Это не кэш: наблюдения написаны руками и больше нигде не лежат. Стоит завести там git — инструмент этого не делает.`,
  "connection_screen.categories": "Категории",
  "connection_screen.all": "Все",
  "connection_screen.no_category": "Без категории",
  "connection_screen.sort_fault": (p: { why: string }) => `Базы не разложены: ${p.why}`,
  "connection_screen.sides": (p: { project: string }) => `Базы проекта ${p.project}`,
  "connection_screen.closed": "закрыта",
  "connection_screen.open": "Открыть",
  "connection_screen.close": "Закрыть",
  "connection_screen.disconnect": "Отключить",
  "connection_screen.disconnect_title": "Убрать из реестра. Файлы базы остаются на диске",
  "connection_screen.knowledge": (p: { n: number | string }) => `Знание · ${p.n}`,
  "connection_screen.knowledge_title": "Какие пути этого проекта инструмент читает как заметки",
  "connection_screen.nothing_declared": "Ничего не объявлено — значит, в базе ноль заметок. Инструмент не угадывает, что здесь знание: выберите папку или заметку ниже.",
  "connection_screen.remove": "Убрать",
  "connection_screen.remove_title": "Инструмент перестанет читать этот путь. Файлы остаются на месте",
  "connection_screen.nothing_here": "Здесь нет ни папок, ни заметок",
  "connection_screen.declared": "объявлено",
  "connection_screen.declare": "Объявить",
  "connection_screen.picker_lede": "Страница не может открыть диалог выбора папки — его показывает сервер списком. База подключается однажды, поэтому цена невелика.",
  "connection_screen.name": "Имя",
  "connection_screen.connect": "Подключить",
  "connection_screen.create": "Создать базу здесь",
  "connection_screen.is_base": "база",
  "connection_screen.read_only": "только для чтения",
  "connection_screen.read_only_title": "Эта машина читает базу и ничего в неё не пишет",
  "connection_screen.done_create": "База создана и подключена.",
  "connection_screen.done_connect": "База подключена.",
  "connection_screen.done_disconnect": "База убрана из реестра. Файлы на месте.",
  "connection_screen.done_declare": "Объявлено. Инструмент читает этот путь как заметки.",
  "connection_screen.done_undeclare": "Путь больше не знание. Файлы на месте.",
  "connection_screen.done_ok": "Готово.",
  "bar.lang_switch": "Переключить интерфейс на английский",
  "part.bar": "Полоса",
  "part.reader": "Ридер",
  "part.note": "Заметка",
  "part.status": "Строка состояния",
  "part.menu": "Меню",
  "region.refused": (p: { part: string; why: string }) => `Часть страницы «${p.part}» не поднялась: ${p.why}`,
  "bar.chips_off": "Shift+клик — снять все",
  "bar.chips_on": "Shift+клик — включить все",
  "bar.bases": "Базы",
  "bar.atlas": "Атлас",
  "bar.neighbours": "Соседи",
  "bar.neighbours_title": "Базы, на которые эта может ссылаться по имени",
  "bar.as_of": (p: { generated: string; n: number }) => `состояние на ${p.generated} · ${p.n} заметок`,
  "bar.search": "Поиск по заголовкам и тексту…",
  "bar.theme": "Тема",
  "place.right": "Справа",
  "place.centre": "По центру",
  "reader.place_there": "Поставить окно ридера туда",
  "reader.edit": "Править",
  "reader.edit_in_base": "Править в базе",
  "reader.save": "Сохранить",
  "reader.edit_far_title": (p: { base: string }) => `Заметка базы «${p.base}»: погрузиться в неё и править там`,
  "reader.save_far_title": "Здесь эта заметка только читается",
  "reader.read_only_title": "Эта база подключена на этой машине только для чтения",
  "reader.tabs": "Открытые заметки",
  "reader.close_tab": "Закрыть вкладку",
  "reader.close_all": "Закрыть все вкладки",
  "reader.source": "Текст заметки в Markdown",
  "reader.cannot_open_base": (p: { base: string }) => `Открыть базу «${p.base}» отсюда нельзя`,
  "reader.saved": (p: { path: string }) => `Сохранено: ${p.path}`,
  "reader.save_failed": (p: { why: string }) => `Не удалось сохранить: ${p.why}`,
  "server.writes_to_files": "Правки пишутся в файлы.",
  "server.read_only_base": "Эта база подключена на этой машине только для чтения: правки не пишутся.",
  "server.from_file_readonly": "Страница открыта из файла и только для чтения.",
  "server.from_file_how_to_edit": "Чтобы править, открой базу через «kbdd serve».",
  /* What a refusal says on a page (core/refusal.ts). */
  "refusal.path-missing": "Путь не указан.",
  "refusal.path-absolute": (p: { path: string }) => `${p.path} — не путь внутри базы.`,
  "refusal.path-climbs": (p: { path: string }) => `${p.path} выходит за пределы базы.`,
  "refusal.path-twice": (p: { path: string }) => `${p.path} объявлен дважды.`,
  "refusal.path-is-root": (p: { path: string }) => `${p.path} — это весь проект: назовите папки и файлы, где лежат знания.`,
  "refusal.path-resolves-outside": (p: { path: string }) => `${p.path} ведёт за пределы базы.`,
  "refusal.outside-knowledge": (p: { path: string; knowledge: string }) => `${p.path} не входит в то, что база читает как знание (${p.knowledge || "ничего не объявлено"}).`,
  "refusal.not-a-note": (p: { path: string }) => `Записываются только заметки, а ${p.path} — не заметка.`,
  "refusal.not-writable": (p: { path: string }) => `Записать можно только заметки и раскладку, но не ${p.path}.`,
  "refusal.no-such-note": (p: { base: string; path: string }) => `В базе ${p.base} нет заметки ${p.path}.`,
  "refusal.no-such-path": (p: { path: string }) => `В этой базе нет ${p.path}.`,
  "refusal.type-undeclared": (p: { type: string; declared: string }) => `Тип ${p.type} в этой базе не объявлен. Объявлены: ${p.declared}.`,
  "refusal.broken-links": (p: { targets: string }) => `Заметка ссылается на то, чего нет: ${p.targets}.`,
  "refusal.requires-more": (p: { whys: string }) => `База требует от заметки большего: ${p.whys}.`,
  "refusal.inline-list": (p: { key: string }) => `${p.key} в конфиге базы записан одной строкой; добавьте запись вручную или запишите список блоком.`,
  "refusal.not-a-name": (p: { name: string }) => `${p.name} — не имя: строчные латинские буквы, цифры и дефисы.`,
  "refusal.name-is-scheme": (p: { name: string }) => `${p.name} — схема ссылки и скрыла бы все ссылки с ней.`,
  "refusal.name-is-route": (p: { name: string }) => `${p.name} — страница сервера, и база под этим именем никогда не откроется. Выберите другое имя.`,
  "refusal.name-taken": (p: { name: string; at: string }) => `${p.name} уже подключена: ${p.at}.`,
  "refusal.name-not-declared": (p: { name: string }) => `${p.name} здесь не подключена.`,
  "refusal.cannot-edit-as-text": (p: { name: string }) => `${p.name} записан так, что этот экран не может его править; измените конфиг базы вручную.`,
  "refusal.knowledge-already": (p: { path: string }) => `${p.path} уже читается как знание.`,
  "refusal.knowledge-not-declared": (p: { path: string }) => `${p.path} не читается как знание.`,
  "refusal.knowledge-not-a-note": (p: { path: string }) => `${p.path} объявлен знанием, но это не заметка: отдельный файл должен оканчиваться на .md.`,
  "refusal.comes-with-the-tool": "База связей приходит с инструментом, и то, что она читает, — тоже.",
  "refusal.not-a-base": (p: { root: string }) => `${p.root} — не база.`,
  "refusal.already-a-base": (p: { root: string }) => `${p.root} уже база: подключите её.`,
  "refusal.not-a-folder": (p: { root: string }) => `${p.root} — не папка.`,
  "refusal.folder-not-empty": (p: { root: string }) => `${p.root} не пуста: из командной строки база создаётся только в пустой папке.`,
  "refusal.no-base-named": (p: { connected: string }) => `База не названа.`,
  "refusal.connected-twice": (p: { root: string; words: string }) => `${p.root} подключена дважды, как ${p.words}: скажите, которую убрать.`,
  "refusal.nothing-connected-as": (p: { word: string; connected: string }) => `Ничего не подключено как ${p.word}.`,
  "refusal.registry-always-open": "База связей держит список и всегда открыта.",
  "refusal.registry-not-read-only": "База связей держит список и не подключается только для чтения.",
  "refusal.read-only-not-yes-no": "«Только для чтения» либо включено, либо нет.",
  "refusal.base-read-only": (p: { name: string }) => `База «${p.name}» подключена на этой машине только для чтения: в неё ничего не пишется.`,
  "refusal.read-only-mark-held": (p: { name: string }) => `База «${p.name}» подключена только для чтения, и снять это может только человек: из командной строки или на этом экране.`,
  "refusal.path-hidden": (p: { path: string }) => `${p.path} — скрытый путь: агент его не объявляет и не пишет.`,
  "refusal.agent-instructions": (p: { path: string }) => `${p.path} — файл инструкций агента: агент его не объявляет и не пишет.`,
  "refusal.two-bases-one-word": (p: { name: string; roots: string }) => `На ${p.name} ответили бы две базы: ${p.roots}.`,
  "refusal.unknown-base": (p: { name: string }) => `Базы ${p.name} нет.`,
  "refusal.base-absent": (p: { root: string }) => `${p.root} нет на этом диске.`,
  "refusal.outside-the-walk": (p: { path: string; ceiling: string }) => `${p.path} — не папка, до которой доходит этот экран: он принимает полный путь внутри ${p.ceiling}.`,
  "refusal.unknown-action": (p: { action: string }) => `Сервер не знает действия ${p.action}.`,
  "refusal.language-unknown": (p: { language: string; languages: string }) => `Для языка ${p.language} нет слов; языки: ${p.languages}.`,
  "refusal.nothing-selected": "Ничего не выбрано.",
  "refusal.base-not-open": (p: { name: string }) => `По адресу /${p.name} нет открытой базы.`,
  "refusal.text-missing": "Текст заметки не пришёл.",
  "refusal.no-neighbours": (p: { root: string }) => `${p.root} не объявляет соседних баз, а атлас — это база рядом с соседями.`,
  "refusal.not-here": (p: { path: string }) => `По адресу ${p.path} ничего нет.`,
  "refusal.server-failed": (p: { why: string }) => `Сервер не смог это сделать: ${p.why}`,
  "refusal.changed-on-disk": (p: { path: string }) => `${p.path} изменился на диске с тех пор, как его открыли: скопируйте свой текст и откройте заметку заново.`,
  "refusal.not-utf-8": (p: { path: string }) => `${p.path} не сохранён: на диске он не в UTF-8, и сохранение заменило бы его буквы. Сначала переведите его в UTF-8.`,
  "refusal.body-too-large": (p: { limit: string }) => `Сервер принимает не больше ${p.limit} байт за один запрос.`,
  "reader.changed_on_disk": "Заметка изменилась на диске. Страница обновится, когда вы закончите правку.",
  "server.answered": (p: { status: number }) => `сервер ответил ${p.status}`,
  "server.nowhere_to_write": "страница открыта из файла — писать некуда",
  "markdown.mermaid_note": "Схема — она же интерактивна на карте слева.",
  "markdown.not_exported": "Этот документ не попал в экспорт базы",
  "markdown.open_in_base": (p: { base: string }) => `Открыть в базе «${p.base}»`,
  "markdown.in_base": (p: { base: string }) => `Заметка в базе «${p.base}»`,
  "markdown.in_base_absent": (p: { base: string }) => `Заметка в базе «${p.base}»: ни одна подключённая здесь база так не называется`,
  "markdown.project_file": "Файл проекта, а не заметка базы",
  "plane.map": "Карта",
  "plane.surroundings": "Окрестность",
  "plane.map_hint": "Клик — открыть, Shift+клик — выделить, Shift+рамка — выделить видимые. Перетаскивание двигает выделенное целиком. Фон — панорама, колесо — зум, Esc — сброс.",
  "plane.surroundings_hint": "Клик по карточке — открыть заметку и встать в её окрестность. Esc — убрать ридер, ✕ — закрыть заметки.",
  "plane.refused": (p: { label: string; why: string }) => `Плоскость «${p.label}» не поднялась: ${p.why}`,
  "plane.unknown": (p: { asked: string; shown: string }) => `Плоскости «${p.asked}» нет — показана «${p.shown}»`,
  "map.export": "Экспорт",
  "map.export_title": "Сохранить выделенное в один файл",
  "map.fit": "Вписать",
  "map.fit_title": "Вписать граф в экран",
  "map.layout": "Раскладка",
  "map.layout_title": "Вернуть раскладку к последней пересборке",
  "map.nodes": "Заметки на карте",
  "map.selected": (p: { n: number }) => `выделено ${p.n} · снять`,
  "map.layout_file_note": "Положения узлов карты базы. Файл ведёт машина: двигай узлы на карте, руками не правь.",
  "map.exported": (p: { n: number }) => `Экспортировано заметок: ${p.n}`,
  "map.export_failed": (p: { why: string }) => `Не удалось экспортировать: ${p.why}`,
  "map.layout_failed": (p: { why: string }) => `Не удалось сохранить раскладку: ${p.why}`,
  "map.base_title": (p: { title: string; n: number }) => `${p.title} — ${p.n} заметок. Открыть базу`,
  "menu.open_base": (p: { base: string }) => `Открыть базу «${p.base}»`,
  "menu.open_folder": "Открыть папку",
  "menu.close": "Закрыть",
  "menu.close_title": "Снять с этой машины до перезапуска сервера. Файлы не трогаются",
  "menu.disconnect": "Отключить",
  "menu.disconnect_title": "Убрать строку из реестра. Файлы базы остаются на диске",
  "surroundings.collapsed_base": (p: { base: string; n: number }) => `база «${p.base}», заметок: ${p.n}`,
  "surroundings.from_model": "из модели",
  "surroundings.nobody": "Никого",
  "surroundings.hidden": (p: { n: number }) => `ещё ${p.n} скрыто фильтром`,
  "surroundings.counts": (p: { inbound: number; outbound: number }) => `ссылаются: ${p.inbound} · ссылается: ${p.outbound}`,
  "surroundings.start_title": "С чего начать",
  "surroundings.start_text": "Откройте заметку — здесь встанет её окрестность. Самые связанные из тех, что оставил фильтр:",
  "surroundings.start_none": "Фильтр не оставил ни одной заметки.",
  "surroundings.incoming": "Ссылаются сюда",
  "surroundings.outgoing": "Ссылается она",
  "atlas.bases": "Базы",
  "atlas.base_whole": (p: { map: string }) => `База целиком — ${p.map}.`,
  "atlas.base_whole_link": "своей картой",
  "atlas.base_notes": (p: { n: number }) => `заметок: ${p.n}`,
  "atlas.base_shown": (p: { n: number }) => `показано здесь: ${p.n}`,
  "atlas.base_hidden": (p: { n: number }) => `свёрнуто: ${p.n}`,
  "measure.base": "База",
  "measure.notes": "Заметок",
  "measure.border": "Пограничных",
  "measure.share": "Доля",
  "measure.total": "всего",
  "measure.from": "Откуда",
  "measure.to": "Куда",
  "measure.links": "Ссылок",
  "written.bases_comment": "Базы, на которые этот корпус может ссылаться по имени.",
  "written.knowledge_comment": "Пути, которые инструмент читает как заметки. От корня проекта.",
  "written.read_only_comment": "Подключения, которые эта машина читает и никогда не пишет.",
  "written.ignore": "Собранные страницы: производное, пересобирается одной командой.\n# Всё остальное здесь — источник, и версионируется.",
  "new_base.file": `# Что база знает о себе.
#
# Имя, пути со знанием и — если они нужны — типы заметок. Всё это факты про этот
# проект, а не про инструмент, который его открыл.

# Язык базы: язык её заметок и текста, который инструмент пишет в неё.
# \`kbdd check\` скажет, если большая часть заметок на другом. Язык самого
# интерфейса каждый выбирает сам.
language: ru

# Имя — то, как база называет себя и по чему на неё ссылается сосед. Слово,
# под которым она подключена на машине, — дело реестра.
name: __NAME__

# Пути, которые инструмент читает как заметки. От корня проекта.
#
# Объявляются, а не исключаются: список исключений полон ровно до следующей
# папки, которую кто-нибудь создаст. Пустой список — пустая база, и это
# нормальное начальное состояние, а не заглушка.
knowledge: []
`,
  "new_registry.file": `# Что база связей знает о себе.
#
# База связей приходит с инструментом. Её содержимое — утверждения о парах
# проектов; её \`bases:\` — список того, что подключено на этой машине.
#
# Пути здесь абсолютные, и это единственный файл, где так можно: он про машину, а
# не про проект, и никуда с неё не уезжает.

name: connections

language: ru

types:
  - id: observation
    label: Наблюдения
  - id: index
    label: Указатели

default: index

knowledge: []
`,
} satisfies Words;
