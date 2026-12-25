---
type: map
updated: 2026-12-22
---

# How the tool is built

The tool's modules and what each of them imports. The build makes the diagram below from `.kbdd/data/entities/kbdd.yaml` and inserts it; nothing in it is edited by hand. The number of modules is not written here: the diagram knows it, and prose that repeats it is wrong from the first file added.

## Four rings

The architecture is Onion in four rings ([ADR-0015](../02-decisions/ADR-0015-rings-typescript-react.md)), and every import arrow points inward. The rings go in order of dependency: each imports only those that lie deeper.

**domain** — `core/`. The rules; neither the DOM nor the file system. So esbuild bundles the same module for the browser and node imports it for the build: one set of rules on both sides, not two implementations that must agree.

**infrastructure** — `shell/paths`, `walk`, `assemble`, `bundler`, `rpc`, `atomic`. The outside world with no knowledge of bases: paths, the walk over the disk, the assembly and the bundling of a page, JSON-RPC framing, a file replaced whole.

**application** — `shell/built`, `connections`, `knowledge`, `notes`, `registry`, `read-base`. Use cases: they answer with data, with no printing and no exit code, and whoever asks decides what a refusal turns into.

**adapters** — `shell/cli` (with its launcher, `shell/kbdd.js`), `serve` (with what it holds and hears, `shell/serve/`), `mcp` and the page (`templates/js/`, `templates/page/`, `templates/planes/`, `templates/connection-screen/`). The way in for a person and for an agent. They do not import each other: each answers its own counterpart, and when one adapter leans on another, an edit to one entry breaks the other. The page is one adapter made of many files, and those import each other freely, with one exception: a plane module (`plane:` on the module map) is imported only by its own plane and by `templates/page/planes.ts`.

**Infrastructure stands deeper than the application ring, not outside it** as in textbook Onion. There are no ports: the application code calls the file system directly, not through an interface. This is a named gap. A port appears when an external dependency gets a second implementation, not before.

**State lives at the entry points, not in the use cases.** The application ring keeps nothing between calls: which registry answers a name is an argument of every function that asks it, handed down by the entry point — the machine's own from `cli` and `mcp`, the one named on the command line from `serve`. The adapters do keep module state, on purpose: the server's held bases, watchers and listeners, the command's parsed arguments, the page's host, address and menu. An entry point owns its process, and a page owns its window; a use case that held state would answer two shells differently.

**A folder is a place, not a ring.** `shell/` holds three rings at once, and a rule written down by folders would not tell them apart. So each module's ring is written on the module map, beside the module.

## How this diagram differs from an ordinary architecture diagram

In one thing: it is checked. `tests/architecture.test.ts` reads the real `import` statements from the sources and fails when the data differs from them: a module that is not declared, a forgotten edge, an invented link. It also fails when an arrow points outward. An architecture diagram that nothing checks against the code starts to lie within a month and goes on looking convincing; [diagrams-as-data](diagrams-as-data.md) says why.

The check also makes the map a live example for [entities-and-views](entities-and-views.md): domain, schema, view and target note, on a subject that belongs to the tool itself.

**A new module is declared on the module map**, with its ring, in the same change that adds it. A plane module also gets `plane:`.

## Links

- [entities-and-views](entities-and-views.md) — the model this domain is described by
- [diagrams-as-data](diagrams-as-data.md) — why the diagram lives in data
- [ADR-0015-rings-typescript-react](../02-decisions/ADR-0015-rings-typescript-react.md) — why one core serves the browser and node, why rings, and where they are incomplete
- [ADR-0017-the-page-is-planes](../02-decisions/ADR-0017-the-page-is-planes.md) — the page's modules: planes behind one seam

<!-- kbdd:begin id=v-modules -->
<!-- generated from .kbdd/data/entities/kbdd.yaml by kbdd — edits inside this block are overwritten -->

```mermaid
flowchart LR
    subgraph grp_0["domain"]
        direction LR
        core_base["core/base.ts<br/>what a project says about itself: its name, the paths that hold knowledge, the note types, the neighbouring bases"]
        core_block["core/block.ts<br/>the generated block inside a note: written between two markers, rewritten in place, and found by the page by the same markers"]
        core_declaration["core/declaration.ts<br/>a base's declaration edited as text: a line into or out of bases: and knowledge:, comments kept; the file a new base starts with"]
        core_atlas["core/atlas.ts<br/>what a collapsed base is, for the build and the page alike: its type, its radius on the map and its body in the reader"]
        core_compose["core/compose.ts<br/>several bases on one map: collapsed neighbours and boundary notes"]
        core_entities["core/entities.ts<br/>the domain schema, the entities themselves and the projection of an entity view into a graph"]
        core_graph["core/graph.ts<br/>the hand-written graph and its validation"]
        core_links["core/links.ts<br/>what counts as a link between notes"]
        core_markdown["core/markdown.ts<br/>the reader's markdown parser: a note's text in, its HTML out; what it does not know about the base comes in as an argument"]
        core_measures["core/measures.ts<br/>readings about the neighbouring bases: computed afresh, not accumulated"]
        core_mermaid["core/mermaid.ts<br/>a graph into a mermaid block for a note"]
        core_categories["core/categories.ts<br/>how a person sorts the bases of this machine: `categories:` read, and the rows of the connection screen"]
        core_names["core/names.ts<br/>the name a folder offers for a base: one rule for the server and the connection screen"]
        core_connection_screen["core/connection-screen.ts<br/>the contract between the server and the connection screen: what is asked and what is answered"]
        core_payload["core/payload.ts<br/>the shape of the payload the build hands the page, and its version; internal, not a contract with clients (ADR-0021)"]
        core_refusal["core/refusal.ts<br/>a refusal said to a person: a code, its parameters and the English sentence; the page says the code in its own words"]
        core_palette["core/palette.ts<br/>the colours a base may name — a preset of the palette or a hex — and how a page paints one; no YAML, so a plane can carry it"]
        core_plane["core/plane.ts<br/>the page's filter and the rule for whether a note matches it — one for all planes"]
        core_planes_map["core/planes/map.ts<br/>the map's projection: a graph from the notes, layout by algorithm, the layout file, the visible nodes"]
        core_planes_surroundings["core/planes/surroundings.ts<br/>a note's surroundings: who links to it and whom it links to, by type, with a filter; where to start without a note"]
        core_required["core/required.ts<br/>what a note must carry: presence is checked, not value"]
        core_words_en["core/words/en.ts<br/>the interface's English words and the source of the keys"]
        core_words_ru["core/words/ru.ts<br/>the interface's Russian words, checked against the English keys by the compiler"]
        core_words_index["core/words/index.ts<br/>the languages of the interface: sayer, which turns a key into a word; wordsFor, the one rule for which dictionary serves a base language; startingLang, the one rule for the language a page opens in; createLang, the one store a page switches"]
        core_spa["core/spa.ts<br/>notes and layout into the page's payload"]
        core_language["core/language.ts<br/>what a base language is (a canonical BCP 47 tag), and which one a base's notes are written in, told by the share of Cyrillic letters in their prose, against the declared one"]
        core_text["core/text.ts<br/>a note's text read into its parts: the front matter, the prose with code and comments cut out, and its sections"]
        core_tokens["core/tokens.ts<br/>the design tokens read from tokens.css, and their audit: a token only the dark theme declares, a token in no group"]
    end
    subgraph grp_1["infrastructure"]
        direction LR
        shell_assemble["shell/assemble.ts<br/>substitution into templates: styles as a list, scripts as the package carries them or built from source"]
        shell_bundler["shell/bundler.ts<br/>a page's script built from its sources by esbuild: in a working copy and at release"]
        shell_paths["shell/paths.ts<br/>the tool's place inside a project: where the data, the layout and the built files lie"]
        shell_rpc["shell/rpc.ts<br/>JSON-RPC 2.0 over a pipe: framing and the answer, without a single piece of knowledge about bases"]
        shell_atomic["shell/atomic.ts<br/>a file replaced whole or not at all: written beside itself and renamed into place"]
        shell_walk["shell/walk.ts<br/>what lies on disk, declared or not: inside a project, and the folders under a ceiling the connection screen walks; the only walk that goes past the declaration; whether a path a client named leads out of the base on disk; and the declaration, read only if it stays inside"]
    end
    subgraph grp_2["application"]
        direction LR
        shell_built["shell/built.ts<br/>what a base must be, as data: build and check without printing"]
        shell_connections["shell/connections.ts<br/>what is connected on this machine and what that changes: list, connect, create, disconnect — as data"]
        shell_notes["shell/notes.ts<br/>writing a note: what a write must meet before the file changes, and the whole act for a caller that writes and rebuilds"]
        shell_knowledge["shell/knowledge.ts<br/>what a base reads as knowledge and what that changes: editing the project's config as text"]
        shell_registry["shell/registry.ts<br/>which base was meant: a path or the name it is connected under; and whether this machine writes into it"]
        shell_read_base["shell/read-base.ts<br/>a base read from the disk into what the core asks for, and its links asked of the disk"]
    end
    subgraph grp_3["adapters"]
        direction LR
        shell_cli["shell/cli.ts<br/>commands: arguments, printing and the exit code; takes its rules from the rest"]
        shell_kbdd["shell/kbdd.js<br/>the command's entry: the node version checked before any TypeScript loads"]
        shell_mcp["shell/mcp.ts<br/>the base for an agent: evidence, refusals before the write and a rebuild after"]
        shell_serve["shell/serve.ts<br/>bases over http: a page on every request, a stream of changes, writing"]
        shell_serve_held["shell/serve/held.ts<br/>the bases a server holds: which the registry names, which are up, where a name a base writes answers"]
        shell_serve_watch["shell/serve/watch.ts<br/>the server's ears: the disk under every base that is up, the pages told when what they show changed, the marks of its own writes"]
        templates_js_boot["templates/js/boot.ts<br/>the page's entry point: host and stores, the language said in <html lang> and kept on a switch, the React root with the plane and its harness, the keyboard, the address"]
        templates_js_dive["templates/js/dive.ts<br/>dive into a base from the atlas: a service of the page, without host — the caller finds the note"]
        templates_js_server["templates/js/server.ts<br/>what the page asks of the server it is served by: a write, an export, a folder shown; and whether there is a server at all"]
        templates_js_connection_screen["templates/js/connection-screen.ts<br/>the connection screen's entry point: client, stores, root"]
        templates_connection_screen_client["templates/connection-screen/client.ts<br/>what the connection screen asks the server and what the server answers; the page changes what the server holds through it too"]
        templates_connection_screen_status_line["templates/connection-screen/status-line.ts<br/>the connection screen's status line: a phrase and a “bad” flag"]
        templates_connection_screen_names["templates/connection-screen/names.ts<br/>a path as a person writes it, and the name the folder would suggest"]
        templates_connection_screen_roster["templates/connection-screen/roster.ts<br/>what is connected on this machine, and the actions on the list"]
        templates_connection_screen_knowledge["templates/connection-screen/knowledge.ts<br/>a base's expanded knowledge panel and the walk inside the project; closes when the base has left the list"]
        templates_connection_screen_folders["templates/connection-screen/folders.ts<br/>the walk over the disk, the name in the field, connect and create"]
        templates_connection_screen_bases_view["templates/connection-screen/bases-view.tsx<br/>the “Bases” part: rows of bases and the knowledge panel; portable — knows nothing of the screen's markup"]
        templates_connection_screen_add_view["templates/connection-screen/add-view.tsx<br/>the “Add” part: the walk over the disk and the name field; portable — knows nothing of the screen's markup"]
        templates_connection_screen_screen["templates/connection-screen/screen.tsx<br/>the connection screen: headings, the line about the registry, the status line, the bar; the parts sit behind error boundaries"]
        templates_js_markdown["templates/js/markdown.ts<br/>the page's answers to the parser: which notes exist, which diagrams, where the neighbours are"]
        templates_js_payload["templates/js/payload.ts<br/>parsing the payload embedded in the page"]
        templates_js_prefs["templates/js/prefs.ts<br/>what a person chose for themselves in this browser: reading and writing that are allowed to forget"]
        templates_js_theme["templates/js/theme.ts<br/>the theme: the person's choice over the system's"]
        templates_page_host["templates/page/host.ts<br/>the page's seam: notes, the filter, the language and events between the reader, the header bar and the plane"]
        templates_page_page["templates/page/page.ts<br/>this page's host, started in the interface language the person kept, one for all of its modules; the plane does not import it"]
        templates_page_bar["templates/page/bar.tsx<br/>the page's bar: the counter, the ways out, the query, the chips, the language switch, the theme — the host's filter, not the map's"]
        templates_page_keys["templates/page/keys.ts<br/>the page's keyboard: one Esc chain — menu, plane, reader; select all; search on “/”"]
        templates_page_plane["templates/page/plane.ts<br/>the plane's contract: projection and mounting; what a plane answers the page"]
        templates_page_planes["templates/page/planes.ts<br/>the planes the page knows: the only place where it imports a plane"]
        templates_page_address["templates/page/address.ts<br/>the page's address: which note and which plane — in the address bar and in the history entry; this module alone writes it"]
        templates_page_frame["templates/page/frame.ts<br/>a markup frame by id; if it is missing — a refusal with a name, not a null inside React"]
        templates_page_lend["templates/page/lend.ts<br/>the plane's share of window.__kbdd: lend it while the plane stands, take it back when it is removed; the page's own field is not given away"]
        templates_page_reader["templates/page/reader.ts<br/>the reader's state: tabs, whether it is open, whether it is being edited — and what it does; effects come from outside"]
        templates_page_status["templates/page/status.ts<br/>the page's status line as a store: host writes, the bottom line reads"]
        templates_page_reader_view["templates/page/reader-view.tsx<br/>the reader drawn: tabs, header bar, note, source; the only place where the page sets the frame's classes itself"]
        templates_page_note["templates/page/note.tsx<br/>the note's body: the HTML of the markdown parse, one link handler, diagrams into marks"]
        templates_page_textsize["templates/page/textsize.ts<br/>how large the note's text is: a step of the scale and the memory of it"]
        templates_page_place["templates/page/place.ts<br/>where the reader's window stands: at the edge or in the middle, and the memory of the choice"]
        templates_page_diagram["templates/page/diagram.tsx<br/>a diagram inside a note: the same graph as on the map, drawn in SVG"]
        templates_page_menu["templates/page/menu.ts<br/>the right-click menu as a store: a service of the page for the map and the bar"]
        templates_page_menu_view["templates/page/menu-view.tsx<br/>the menu drawn: its own #35;menu, placed in the window"]
        templates_page_chrome["templates/page/chrome.tsx<br/>everything around the plane: regions with error boundaries, portals into the frames of base.html"]
        templates_page_words["templates/page/words.tsx<br/>the React side of the interface language: the hook a part draws again with on a switch, and the switch the page's bar and the connection screen share"]
        templates_page_region["templates/page/region.tsx<br/>a part of the page behind its own error boundary: a fallen one speaks about itself and tries again"]
        templates_page_root["templates/page/root.tsx<br/>the page's React root: holds the models and the life of the planes, draws the switcher"]
        templates_planes_map_mount["templates/planes/map/mount.ts<br/>the map as a plane: creates the instance and removes it; the only file through which the page reaches it"]
        templates_planes_surroundings_mount["templates/planes/surroundings/mount.tsx<br/>the surroundings as a plane: its own React root in its own box; the only file through which the page reaches it"]
        templates_planes_surroundings_view["templates/planes/surroundings/view.tsx<br/>the surroundings drawn: three columns or “where to start”"]
        templates_page_guards["templates/page/guards.ts<br/>the page's rules over key presses and selection: menu, fields, reader — not the planes"]
        templates_planes_map_state["templates/planes/map/state.ts<br/>the state of a map instance: graph, camera, selection, its own elements; data only"]
        templates_planes_map_minimap["templates/planes/map/minimap.ts<br/>the minimap in the corner: where you are on the map and where to jump"]
        templates_planes_map_render["templates/planes/map/render.ts<br/>drawing the map: nodes, edges, base areas, highlighting the selection's edges"]
        templates_planes_map_labels["templates/planes/map/labels.ts<br/>placing node labels in eight positions"]
        templates_planes_map_camera["templates/planes/map/camera.ts<br/>the map's camera: fit, zoom at a point, screen to world, bring a note into view"]
        templates_planes_map_selection["templates/planes/map/selection.ts<br/>the map's selection and the buttons that depend on it"]
        templates_planes_map_filter["templates/planes/map/filter.ts<br/>what stays visible on the map: applies the host's filter"]
        templates_planes_map_drafts["templates/planes/map/drafts.ts<br/>the layout the browser holds: the map's draft and the rearrangements of a snapshot's recipient"]
        templates_planes_map_files["templates/planes/map/files.ts<br/>what the map does with files: export of the selection, writing and reverting the layout"]
        templates_planes_map_basemenu["templates/planes/map/basemenu.ts<br/>the menu of a collapsed base: open, folder, close, disconnect"]
        templates_planes_map_wheel["templates/planes/map/wheel.ts<br/>the wheel and Safari gestures over the map"]
        templates_planes_map_pointers["templates/planes/map/pointers.ts<br/>the hand over the map: press, drag, pan, marquee, pinch, towing the corner"]
        templates_planes_map_keyboard["templates/planes/map/keyboard.ts<br/>the keys over the map: one stop in the Tab order, arrows along the shown nodes, Enter opens, Space selects"]
        templates_planes_map_dom["templates/planes/map/dom.ts<br/>the map's markup: the stage, the corner map, the buttons in the page's toolbar"]
    end
    core_atlas -- "imports" --> core_links
    core_atlas -- "imports" --> core_payload
    core_atlas -- "imports" --> core_words_index
    core_compose -- "imports" --> core_atlas
    core_compose -- "imports" --> core_links
    core_compose -- "imports" --> core_payload
    core_compose -- "imports" --> core_spa
    core_entities -- "imports" --> core_graph
    core_entities -- "imports" --> core_block
    core_measures -- "imports" --> core_block
    core_measures -- "imports" --> core_links
    core_mermaid -- "imports" --> core_graph
    core_mermaid -- "imports" --> core_links
    core_markdown -- "imports" --> core_block
    core_markdown -- "imports" --> core_links
    core_base -- "imports" --> core_graph
    core_base -- "imports" --> core_links
    core_graph -- "imports" --> core_palette
    core_graph -- "imports" --> core_block
    templates_page_bar -- "imports" --> core_plane
    templates_page_bar -- "imports" --> core_palette
    templates_page_diagram -- "imports" --> core_palette
    templates_planes_surroundings_view -- "imports" --> core_palette
    templates_planes_surroundings_view -- "imports" --> core_plane
    templates_planes_map_render -- "imports" --> core_palette
    core_base -- "imports" --> core_refusal
    core_declaration -- "imports" --> core_refusal
    core_refusal -- "imports" --> core_words_en
    core_refusal -- "imports" --> core_words_index
    shell_connections -- "imports" --> core_refusal
    shell_knowledge -- "imports" --> core_refusal
    shell_notes -- "imports" --> core_refusal
    shell_serve -- "imports" --> core_refusal
    shell_serve_held -- "imports" --> core_refusal
    templates_js_server -- "imports" --> core_refusal
    templates_connection_screen_client -- "imports" --> core_refusal
    core_base -- "imports" --> core_language
    core_declaration -- "imports" --> core_base
    core_declaration -- "imports" --> core_links
    core_declaration -- "imports" --> core_words_index
    core_declaration -- "imports" --> core_language
    shell_built -- "imports" --> core_required
    core_payload -- "imports" --> core_language
    core_markdown -- "imports" --> core_words_index
    core_spa -- "imports" --> core_block
    core_spa -- "imports" --> core_language
    shell_serve -- "imports" --> shell_serve_held
    shell_serve -- "imports" --> shell_serve_watch
    shell_serve_held -- "imports" --> core_base
    shell_serve_held -- "imports" --> shell_paths
    shell_serve_held -- "imports" --> shell_registry
    shell_serve_held -- "imports" --> shell_read_base
    shell_serve_watch -- "imports" --> shell_paths
    shell_serve_watch -- "imports" --> shell_atomic
    shell_serve_watch -- "imports" --> shell_serve_held
    shell_walk -- "imports" --> shell_paths
    shell_walk -- "imports" --> core_refusal
    shell_registry -- "imports" --> core_refusal
    shell_serve -- "imports" --> shell_registry
    shell_serve -- "imports" --> core_words_index
    shell_read_base -- "imports" --> core_words_index
    templates_page_note -- "imports" --> core_words_index
    core_words_index -- "imports" --> core_words_en
    core_words_index -- "imports" --> core_words_ru
    core_words_ru -- "imports" --> core_words_index
    templates_page_host -- "imports" --> core_words_index
    core_measures -- "imports" --> core_words_index
    templates_js_server -- "imports" --> core_words_index
    templates_js_markdown -- "imports" --> core_words_index
    templates_page_region -- "imports" --> core_words_index
    templates_js_boot -- "imports" --> templates_js_prefs
    core_required -- "imports" --> core_base
    core_required -- "imports" --> core_links
    core_required -- "imports" --> core_text
    core_links -- "imports" --> core_text
    core_markdown -- "imports" --> core_text
    core_spa -- "imports" --> core_text
    core_spa -- "imports" --> core_base
    core_spa -- "imports" --> core_graph
    core_spa -- "imports" --> core_payload
    shell_assemble -- "imports" --> core_graph
    shell_assemble -- "imports" --> shell_bundler
    shell_assemble -- "imports" --> core_mermaid
    shell_assemble -- "imports" --> core_payload
    shell_built -- "imports" --> core_block
    shell_built -- "imports" --> core_language
    core_language -- "imports" --> core_text
    core_measures -- "imports" --> core_language
    core_words_index -- "imports" --> core_language
    shell_mcp -- "imports" --> core_language
    shell_built -- "imports" --> shell_assemble
    shell_built -- "imports" --> shell_atomic
    shell_built -- "imports" --> core_measures
    shell_built -- "imports" --> shell_paths
    shell_built -- "imports" --> shell_read_base
    shell_built -- "imports" --> shell_registry
    shell_built -- "imports" --> core_base
    shell_built -- "imports" --> core_refusal
    shell_built -- "imports" --> shell_walk
    shell_read_base -- "imports" --> core_required
    shell_read_base -- "imports" --> shell_registry
    shell_read_base -- "imports" --> shell_walk
    shell_mcp -- "imports" --> shell_built
    shell_mcp -- "imports" --> shell_rpc
    shell_mcp -- "imports" --> shell_paths
    shell_mcp -- "imports" --> shell_read_base
    shell_mcp -- "imports" --> core_base
    shell_mcp -- "imports" --> core_links
    shell_mcp -- "imports" --> core_refusal
    shell_connections -- "imports" --> core_base
    shell_connections -- "imports" --> core_names
    shell_connections -- "imports" --> core_language
    templates_connection_screen_names -- "imports" --> core_names
    shell_connections -- "imports" --> core_declaration
    shell_connections -- "imports" --> shell_paths
    shell_connections -- "imports" --> shell_registry
    shell_mcp -- "imports" --> shell_notes
    shell_notes -- "imports" --> core_base
    shell_notes -- "imports" --> core_payload
    shell_notes -- "imports" --> core_spa
    shell_notes -- "imports" --> shell_built
    shell_notes -- "imports" --> shell_atomic
    shell_notes -- "imports" --> shell_paths
    shell_notes -- "imports" --> shell_registry
    shell_notes -- "imports" --> shell_read_base
    shell_notes -- "imports" --> shell_walk
    shell_knowledge -- "imports" --> shell_walk
    shell_serve -- "imports" --> shell_notes
    shell_knowledge -- "imports" --> core_base
    shell_knowledge -- "imports" --> core_declaration
    shell_connections -- "imports" --> shell_atomic
    shell_knowledge -- "imports" --> shell_atomic
    shell_knowledge -- "imports" --> shell_paths
    shell_knowledge -- "imports" --> shell_registry
    shell_mcp -- "imports" --> shell_knowledge
    shell_serve -- "imports" --> shell_knowledge
    shell_cli -- "imports" --> shell_connections
    shell_mcp -- "imports" --> shell_connections
    shell_serve -- "imports" --> shell_connections
    shell_cli -- "imports" --> shell_built
    shell_cli -- "imports" --> shell_registry
    shell_mcp -- "imports" --> shell_registry
    shell_mcp -- "imports" --> shell_walk
    shell_serve -- "imports" --> shell_walk
    shell_registry -- "imports" --> core_base
    shell_registry -- "imports" --> shell_paths
    shell_registry -- "imports" --> shell_walk
    shell_connections -- "imports" --> shell_walk
    shell_cli -- "imports" --> shell_assemble
    shell_cli -- "imports" --> shell_read_base
    shell_cli -- "imports" --> shell_paths
    shell_cli -- "imports" --> shell_atomic
    shell_cli -- "imports" --> shell_walk
    shell_cli -- "imports" --> core_language
    shell_serve -- "imports" --> shell_assemble
    shell_serve -- "imports" --> shell_atomic
    shell_serve -- "imports" --> core_base
    shell_serve -- "imports" --> core_connection_screen
    shell_serve -- "imports" --> shell_read_base
    shell_serve -- "imports" --> shell_paths
    shell_read_base -- "imports" --> core_base
    shell_read_base -- "imports" --> core_compose
    shell_read_base -- "imports" --> core_entities
    shell_read_base -- "imports" --> core_graph
    shell_read_base -- "imports" --> core_measures
    shell_read_base -- "imports" --> core_links
    shell_read_base -- "imports" --> core_markdown
    shell_read_base -- "imports" --> core_refusal
    shell_read_base -- "imports" --> core_payload
    shell_read_base -- "imports" --> core_spa
    shell_read_base -- "imports" --> shell_paths
    templates_js_boot -- "imports" --> templates_js_payload
    templates_js_boot -- "imports" --> templates_js_markdown
    templates_js_boot -- "imports" --> templates_js_server
    templates_js_server -- "imports" --> templates_js_payload
    templates_js_server -- "imports" --> core_connection_screen
    templates_js_server -- "imports" --> core_payload
    templates_js_server -- "imports" --> templates_connection_screen_client
    templates_js_payload -- "imports" --> core_payload
    templates_js_payload -- "imports" --> templates_page_frame
    templates_js_dive -- "imports" --> core_payload
    templates_js_boot -- "imports" --> templates_page_frame
    templates_js_connection_screen -- "imports" --> templates_page_frame
    templates_js_markdown -- "imports" --> core_markdown
    templates_js_markdown -- "imports" --> templates_page_address
    templates_page_host -- "imports" --> core_links
    templates_page_host -- "imports" --> core_payload
    templates_page_host -- "imports" --> core_plane
    templates_page_host -- "imports" --> core_spa
    templates_page_page -- "imports" --> templates_page_frame
    templates_page_page -- "imports" --> templates_js_payload
    templates_page_page -- "imports" --> templates_page_host
    templates_js_boot -- "imports" --> templates_page_page
    core_planes_map -- "imports" --> core_payload
    templates_js_boot -- "imports" --> templates_page_planes
    templates_js_boot -- "imports" --> templates_page_root
    templates_js_boot -- "imports" --> templates_page_address
    templates_js_boot -- "imports" --> templates_page_lend
    templates_js_boot -- "imports" --> templates_page_keys
    templates_page_keys -- "imports" --> templates_page_plane
    templates_page_reader -- "imports" --> templates_page_address
    templates_page_reader -- "imports" --> templates_page_host
    templates_page_page -- "imports" --> templates_page_reader
    templates_page_page -- "imports" --> templates_page_address
    templates_page_page -- "imports" --> templates_js_server
    templates_page_page -- "imports" --> templates_js_dive
    templates_page_keys -- "imports" --> templates_page_reader
    templates_page_menu_view -- "imports" --> templates_page_menu
    templates_page_chrome -- "imports" --> templates_page_menu_view
    templates_page_chrome -- "imports" --> templates_page_status
    templates_page_page -- "imports" --> templates_page_status
    templates_page_keys -- "imports" --> templates_page_menu
    templates_page_guards -- "imports" --> templates_page_menu
    templates_planes_map_basemenu -- "imports" --> templates_page_menu
    templates_planes_map_pointers -- "imports" --> templates_page_menu
    templates_js_boot -- "imports" --> templates_page_chrome
    templates_page_reader_view -- "imports" --> templates_page_host
    templates_page_reader_view -- "imports" --> templates_page_note
    templates_page_reader_view -- "imports" --> templates_page_place
    templates_page_reader_view -- "imports" --> templates_page_reader
    templates_page_reader_view -- "imports" --> templates_page_textsize
    templates_page_note -- "imports" --> templates_js_markdown
    templates_page_note -- "imports" --> core_markdown
    templates_page_note -- "imports" --> templates_page_host
    templates_page_textsize -- "imports" --> templates_js_prefs
    templates_js_theme -- "imports" --> templates_js_prefs
    templates_planes_map_drafts -- "imports" --> templates_js_prefs
    templates_page_place -- "imports" --> templates_js_prefs
    templates_page_chrome -- "imports" --> templates_page_host
    templates_page_chrome -- "imports" --> templates_page_reader
    templates_page_chrome -- "imports" --> templates_page_reader_view
    templates_page_diagram -- "imports" --> core_payload
    templates_page_note -- "imports" --> templates_page_diagram
    templates_page_note -- "imports" --> core_payload
    templates_page_note -- "imports" --> core_atlas
    templates_js_boot -- "imports" --> templates_page_diagram
    templates_page_bar -- "imports" --> templates_page_host
    templates_page_bar -- "imports" --> templates_js_theme
    templates_page_bar -- "imports" --> templates_js_server
    templates_page_bar -- "imports" --> templates_page_menu
    templates_page_bar -- "imports" --> core_payload
    templates_connection_screen_client -- "imports" --> core_connection_screen
    shell_walk -- "imports" --> core_connection_screen
    templates_page_chrome -- "imports" --> templates_page_bar
    templates_page_chrome -- "imports" --> templates_page_region
    templates_page_reader_view -- "imports" --> templates_page_region
    templates_page_plane -- "imports" --> core_payload
    templates_page_plane -- "imports" --> core_words_index
    templates_page_plane -- "imports" --> templates_page_host
    templates_page_planes -- "imports" --> templates_planes_map_mount
    templates_page_planes -- "imports" --> templates_planes_surroundings_mount
    templates_planes_surroundings_mount -- "imports" --> core_planes_surroundings
    templates_planes_surroundings_mount -- "imports" --> templates_page_plane
    templates_planes_surroundings_mount -- "imports" --> templates_planes_surroundings_view
    templates_planes_surroundings_view -- "imports" --> core_planes_surroundings
    templates_planes_surroundings_view -- "imports" --> templates_page_plane
    templates_planes_surroundings_view -- "imports" --> templates_js_dive
    templates_page_root -- "imports" --> templates_page_host
    templates_page_root -- "imports" --> templates_page_address
    templates_page_root -- "imports" --> templates_page_plane
    templates_planes_map_mount -- "imports" --> core_planes_map
    templates_planes_map_mount -- "imports" --> templates_page_plane
    core_planes_map -- "imports" --> core_plane
    core_planes_surroundings -- "imports" --> core_payload
    core_planes_surroundings -- "imports" --> core_plane
    core_planes_surroundings -- "imports" --> core_language
    templates_js_boot -- "imports" --> templates_page_guards
    templates_page_guards -- "imports" --> templates_page_host
    templates_page_guards -- "imports" --> templates_page_plane
    templates_planes_map_mount -- "imports" --> templates_js_server
    templates_planes_map_mount -- "imports" --> templates_planes_map_state
    templates_planes_map_state -- "imports" --> core_planes_map
    templates_planes_map_state -- "imports" --> templates_page_plane
    templates_planes_map_minimap -- "imports" --> core_planes_map
    templates_planes_map_minimap -- "imports" --> templates_planes_map_state
    templates_planes_map_render -- "imports" --> core_atlas
    templates_planes_map_render -- "imports" --> core_payload
    templates_planes_map_render -- "imports" --> core_planes_map
    templates_planes_map_render -- "imports" --> templates_planes_map_minimap
    templates_planes_map_render -- "imports" --> templates_planes_map_state
    templates_planes_map_camera -- "imports" --> templates_planes_map_state
    templates_planes_map_camera -- "imports" --> templates_planes_map_render
    templates_planes_map_filter -- "imports" --> core_plane
    templates_planes_map_filter -- "imports" --> core_planes_map
    templates_planes_map_filter -- "imports" --> templates_planes_map_selection
    templates_planes_map_filter -- "imports" --> templates_planes_map_state
    templates_planes_map_labels -- "imports" --> templates_planes_map_render
    templates_planes_map_labels -- "imports" --> templates_planes_map_state
    templates_planes_map_selection -- "imports" --> templates_planes_map_render
    templates_planes_map_selection -- "imports" --> templates_planes_map_state
    templates_planes_map_drafts -- "imports" --> core_payload
    templates_planes_map_drafts -- "imports" --> core_planes_map
    templates_planes_map_drafts -- "imports" --> templates_planes_map_state
    templates_planes_map_files -- "imports" --> core_planes_map
    templates_planes_map_files -- "imports" --> templates_js_server
    templates_planes_map_files -- "imports" --> templates_planes_map_camera
    templates_planes_map_files -- "imports" --> templates_planes_map_drafts
    templates_planes_map_files -- "imports" --> templates_planes_map_filter
    templates_planes_map_files -- "imports" --> templates_planes_map_labels
    templates_planes_map_files -- "imports" --> templates_planes_map_render
    templates_planes_map_files -- "imports" --> templates_planes_map_state
    templates_planes_map_basemenu -- "imports" --> templates_js_server
    templates_planes_map_basemenu -- "imports" --> templates_js_dive
    templates_planes_map_basemenu -- "imports" --> core_payload
    templates_planes_map_basemenu -- "imports" --> templates_planes_map_state
    templates_planes_map_mount -- "imports" --> templates_planes_map_basemenu
    templates_planes_map_mount -- "imports" --> templates_planes_map_camera
    templates_planes_map_mount -- "imports" --> templates_planes_map_files
    templates_planes_map_mount -- "imports" --> templates_planes_map_pointers
    templates_planes_map_mount -- "imports" --> templates_planes_map_keyboard
    templates_planes_map_keyboard -- "imports" --> templates_planes_map_camera
    templates_planes_map_keyboard -- "imports" --> templates_planes_map_pointers
    templates_planes_map_keyboard -- "imports" --> templates_planes_map_filter
    templates_planes_map_keyboard -- "imports" --> templates_planes_map_selection
    templates_planes_map_keyboard -- "imports" --> templates_planes_map_state
    templates_planes_map_mount -- "imports" --> templates_planes_map_render
    templates_planes_map_mount -- "imports" --> templates_planes_map_selection
    templates_planes_map_mount -- "imports" --> templates_planes_map_wheel
    templates_planes_map_pointers -- "imports" --> templates_js_dive
    templates_planes_map_pointers -- "imports" --> templates_planes_map_basemenu
    templates_planes_map_pointers -- "imports" --> templates_planes_map_camera
    templates_planes_map_pointers -- "imports" --> templates_planes_map_files
    templates_planes_map_pointers -- "imports" --> templates_planes_map_labels
    templates_planes_map_pointers -- "imports" --> templates_planes_map_minimap
    templates_planes_map_pointers -- "imports" --> templates_planes_map_render
    templates_planes_map_pointers -- "imports" --> templates_planes_map_selection
    templates_planes_map_pointers -- "imports" --> core_payload
    templates_planes_map_pointers -- "imports" --> core_planes_map
    templates_planes_map_pointers -- "imports" --> templates_planes_map_state
    templates_planes_map_wheel -- "imports" --> templates_planes_map_camera
    templates_planes_map_wheel -- "imports" --> templates_planes_map_render
    templates_planes_map_wheel -- "imports" --> templates_planes_map_state
    templates_planes_map_dom -- "imports" --> templates_planes_map_state
    templates_planes_map_dom -- "imports" --> core_words_index
    templates_planes_map_mount -- "imports" --> templates_planes_map_dom
    templates_planes_map_mount -- "imports" --> templates_planes_map_drafts
    templates_planes_map_mount -- "imports" --> templates_planes_map_filter
    templates_planes_map_mount -- "imports" --> templates_planes_map_labels
    templates_connection_screen_roster -- "imports" --> templates_connection_screen_client
    templates_connection_screen_roster -- "imports" --> templates_connection_screen_status_line
    templates_connection_screen_knowledge -- "imports" --> templates_connection_screen_client
    templates_connection_screen_knowledge -- "imports" --> templates_connection_screen_roster
    templates_connection_screen_knowledge -- "imports" --> templates_connection_screen_status_line
    templates_connection_screen_folders -- "imports" --> templates_connection_screen_client
    templates_connection_screen_folders -- "imports" --> templates_connection_screen_names
    templates_connection_screen_folders -- "imports" --> templates_connection_screen_roster
    templates_connection_screen_folders -- "imports" --> templates_connection_screen_status_line
    templates_js_connection_screen -- "imports" --> templates_connection_screen_client
    templates_js_connection_screen -- "imports" --> templates_connection_screen_folders
    templates_js_connection_screen -- "imports" --> templates_connection_screen_knowledge
    templates_js_connection_screen -- "imports" --> templates_connection_screen_roster
    templates_js_connection_screen -- "imports" --> templates_connection_screen_status_line
    templates_js_connection_screen -- "imports" --> templates_connection_screen_screen
    templates_connection_screen_bases_view -- "imports" --> core_categories
    core_base -- "imports" --> core_categories
    core_connection_screen -- "imports" --> core_categories
    shell_registry -- "imports" --> core_categories
    templates_connection_screen_bases_view -- "imports" --> templates_connection_screen_client
    templates_connection_screen_bases_view -- "imports" --> templates_connection_screen_knowledge
    templates_connection_screen_bases_view -- "imports" --> templates_connection_screen_names
    templates_connection_screen_bases_view -- "imports" --> templates_connection_screen_roster
    templates_connection_screen_add_view -- "imports" --> templates_connection_screen_folders
    templates_connection_screen_add_view -- "imports" --> templates_connection_screen_names
    templates_connection_screen_screen -- "imports" --> templates_js_theme
    templates_connection_screen_screen -- "imports" --> templates_page_region
    templates_connection_screen_screen -- "imports" --> core_words_index
    templates_connection_screen_add_view -- "imports" --> core_words_index
    templates_connection_screen_client -- "imports" --> core_words_index
    templates_connection_screen_roster -- "imports" --> core_words_index
    templates_connection_screen_folders -- "imports" --> core_words_index
    templates_js_connection_screen -- "imports" --> templates_js_prefs
    templates_page_bar -- "imports" --> templates_page_words
    templates_page_chrome -- "imports" --> templates_page_words
    templates_page_page -- "imports" --> templates_js_prefs
    templates_page_root -- "imports" --> templates_page_words
    templates_page_words -- "imports" --> core_words_index
    templates_connection_screen_add_view -- "imports" --> templates_page_words
    templates_connection_screen_bases_view -- "imports" --> templates_page_words
    templates_connection_screen_bases_view -- "imports" --> core_words_index
    templates_connection_screen_screen -- "imports" --> templates_page_words
    templates_js_connection_screen -- "imports" --> core_words_index
    core_connection_screen -- "imports" --> core_words_index
    shell_assemble -- "imports" --> core_words_index
    shell_connections -- "imports" --> core_words_index
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_add_view
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_bases_view
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_folders
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_knowledge
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_names
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_roster
    templates_connection_screen_screen -- "imports" --> templates_connection_screen_status_line
    templates_page_keys -- "imports" --> templates_page_guards
    templates_planes_map_minimap -- "imports" --> templates_planes_map_dom
    templates_planes_map_render -- "imports" --> templates_planes_map_dom
```

<!-- kbdd:end id=v-modules -->
