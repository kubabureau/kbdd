/* The interface's English words, and the source of the keys: `ru.ts` is checked
 * against this file by the compiler. A value is a string, or a function when
 * the word takes a parameter, so a word used without its parameter does not
 * compile (ADR-0019). British spelling, as the base.
 */
export const en = {
  "reader.smaller": "Smaller",
  "reader.larger": "Larger",
  "reader.scale_now": (p: { percent: number }) => `now ${p.percent}%`,
  "connection_screen.connected": (p: { n: number }) => `${p.n} connected`,
  /* The connection screen. */
  "connection_screen.bases": "Bases",
  "connection_screen.add_base": "Add a base",
  "part.counter": "Counter",
  "part.registry": "Registry",
  "part.add": "Add",
  "connection_screen.registry_versioned": (p: { where: string }) => `Registry and observations — in ${p.where}, under git.`,
  "connection_screen.registry_unversioned": (p: { where: string }) => `Registry and observations — in ${p.where}. This is not a cache: observations are written by hand and kept nowhere else. It is worth starting a git repository there — the tool does not do it.`,
  "connection_screen.categories": "Categories",
  "connection_screen.all": "All",
  "connection_screen.no_category": "Not sorted",
  "connection_screen.sort_fault": (p: { why: string }) => `The bases are not sorted: ${p.why}`,
  "connection_screen.sides": (p: { project: string }) => `Bases of ${p.project}`,
  "connection_screen.closed": "closed",
  "connection_screen.open": "Open",
  "connection_screen.close": "Close",
  "connection_screen.disconnect": "Disconnect",
  "connection_screen.disconnect_title": "Remove from the registry. The base's files stay on disk",
  "connection_screen.knowledge": (p: { n: number | string }) => `Knowledge · ${p.n}`,
  "connection_screen.knowledge_title": "Which paths of this project the tool reads as notes",
  "connection_screen.nothing_declared": "Nothing is declared — so the base has no notes. The tool does not guess what is knowledge here: choose a folder or a note below.",
  "connection_screen.remove": "Remove",
  "connection_screen.remove_title": "The tool will stop reading this path. The files stay where they are",
  "connection_screen.nothing_here": "There are no folders and no notes here",
  "connection_screen.declared": "declared",
  "connection_screen.declare": "Declare",
  "connection_screen.picker_lede": "The page cannot open a folder picker — the server shows the folders as a list. A base is connected once, so the cost is small.",
  "connection_screen.name": "Name",
  "connection_screen.connect": "Connect",
  "connection_screen.create": "Create a base here",
  "connection_screen.is_base": "base",
  "connection_screen.read_only": "read-only",
  "connection_screen.read_only_title": "This machine reads the base and writes nothing into it",
  "connection_screen.done_create": "The base is created and connected.",
  "connection_screen.done_connect": "The base is connected.",
  "connection_screen.done_disconnect": "The base is removed from the registry. The files stay.",
  "connection_screen.done_declare": "Declared. The tool reads this path as notes.",
  "connection_screen.done_undeclare": "The path is no longer knowledge. The files stay.",
  "connection_screen.done_ok": "Done.",
  /* The language switch: its visible label is the other language's code, which
     is the same in every interface; this is what it says it does. */
  "bar.lang_switch": "Switch the interface to Russian",
  /* The parts of the page, named in the sentence a failed part says. */
  "part.bar": "Bar",
  "part.reader": "Reader",
  "part.note": "Note",
  "part.status": "Status line",
  "part.menu": "Menu",
  "region.refused": (p: { part: string; why: string }) => `Part of the page “${p.part}” did not come up: ${p.why}`,
  "bar.chips_off": "Shift+click — turn all off",
  "bar.chips_on": "Shift+click — turn all on",
  "bar.bases": "Bases",
  "bar.atlas": "Atlas",
  "bar.neighbours": "Neighbours",
  "bar.neighbours_title": "Bases this one may link to by name",
  "bar.as_of": (p: { generated: string; n: number }) => `as of ${p.generated} · ${p.n} notes`,
  "bar.search": "Search titles and text…",
  "bar.theme": "Theme",
  "place.right": "Right",
  "place.centre": "Centre",
  "reader.place_there": "Move the reader window there",
  "reader.edit": "Edit",
  "reader.edit_in_base": "Edit in base",
  "reader.save": "Save",
  "reader.edit_far_title": (p: { base: string }) => `A note of the base “${p.base}”: go into that base to edit it there`,
  "reader.save_far_title": "This note is read-only here",
  "reader.read_only_title": "This base is connected read-only on this machine",
  "reader.tabs": "Open notes",
  "reader.close_tab": "Close the tab",
  "reader.close_all": "Close all tabs",
  "reader.source": "The note's text in Markdown",
  "reader.cannot_open_base": (p: { base: string }) => `Cannot open the base “${p.base}” from here`,
  "reader.saved": (p: { path: string }) => `Saved: ${p.path}`,
  "reader.save_failed": (p: { why: string }) => `Could not save: ${p.why}`,
  "server.writes_to_files": "Edits are written to the files.",
  "server.read_only_base": "This base is connected read-only on this machine: edits are not written.",
  "server.from_file_readonly": "This page is opened from a file and is read-only.",
  "server.from_file_how_to_edit": "To edit, open the base through “kbdd serve”.",
  /* What a refusal says on a page (core/refusal.ts). */
  "refusal.path-missing": "No path was given.",
  "refusal.path-absolute": (p: { path: string }) => `${p.path} is not a path inside the base.`,
  "refusal.path-climbs": (p: { path: string }) => `${p.path} climbs out of the base.`,
  "refusal.path-twice": (p: { path: string }) => `${p.path} is declared twice.`,
  "refusal.path-is-root": (p: { path: string }) => `${p.path} is the whole project: name the folders and files that hold knowledge.`,
  "refusal.path-resolves-outside": (p: { path: string }) => `${p.path} does not lead inside the base.`,
  "refusal.outside-knowledge": (p: { path: string; knowledge: string }) => `${p.path} is not in what this base reads as knowledge (${p.knowledge || "nothing is declared"}).`,
  "refusal.not-a-note": (p: { path: string }) => `Only notes are written, and ${p.path} is not a note.`,
  "refusal.not-writable": (p: { path: string }) => `Only notes and the layout can be written, not ${p.path}.`,
  "refusal.no-such-note": (p: { base: string; path: string }) => `There is no note ${p.path} in ${p.base}.`,
  "refusal.no-such-path": (p: { path: string }) => `There is no ${p.path} in this base.`,
  "refusal.type-undeclared": (p: { type: string; declared: string }) => `This base does not declare the type ${p.type}. Declared: ${p.declared}.`,
  "refusal.broken-links": (p: { targets: string }) => `The note links to what is not there: ${p.targets}.`,
  "refusal.requires-more": (p: { whys: string }) => `This base requires more of the note: ${p.whys}.`,
  "refusal.inline-list": (p: { key: string }) => `${p.key} is written on one line in the base's config; add the entry by hand, or write it as a block.`,
  "refusal.not-a-name": (p: { name: string }) => `${p.name} is not a name: lowercase letters, digits and dashes.`,
  "refusal.name-is-scheme": (p: { name: string }) => `${p.name} is a link scheme and would hide every link written with it.`,
  "refusal.name-is-route": (p: { name: string }) => `${p.name} is a page of the server, and a base connected under it would never open. Choose another name.`,
  "refusal.name-taken": (p: { name: string; at: string }) => `${p.name} is already connected, at ${p.at}.`,
  "refusal.name-not-declared": (p: { name: string }) => `${p.name} is not connected here.`,
  "refusal.cannot-edit-as-text": (p: { name: string }) => `${p.name} is written in a way this screen cannot edit; change the base's config by hand.`,
  "refusal.knowledge-already": (p: { path: string }) => `${p.path} is already read as knowledge.`,
  "refusal.knowledge-not-declared": (p: { path: string }) => `${p.path} is not read as knowledge.`,
  "refusal.knowledge-not-a-note": (p: { path: string }) => `${p.path} is declared as knowledge but is not a note: a single file has to end in .md.`,
  "refusal.comes-with-the-tool": "The connections base comes with the tool, and so does what it reads.",
  "refusal.not-a-base": (p: { root: string }) => `${p.root} is not a base.`,
  "refusal.already-a-base": (p: { root: string }) => `${p.root} is a base already: connect it instead.`,
  "refusal.not-a-folder": (p: { root: string }) => `${p.root} is not a folder.`,
  "refusal.folder-not-empty": (p: { root: string }) => `${p.root} is not empty: a base is made from the command line only in an empty folder.`,
  "refusal.no-base-named": (p: { connected: string }) => `No base was named.`,
  "refusal.connected-twice": (p: { root: string; words: string }) => `${p.root} is connected twice, as ${p.words}: say which to take out.`,
  "refusal.nothing-connected-as": (p: { word: string; connected: string }) => `Nothing is connected as ${p.word}.`,
  "refusal.registry-always-open": "The connections base holds the list and is always open.",
  "refusal.registry-not-read-only": "The connections base holds the list and cannot be connected read-only.",
  "refusal.read-only-not-yes-no": "Read-only is either on or off.",
  "refusal.base-read-only": (p: { name: string }) => `The base “${p.name}” is connected read-only on this machine: nothing is written into it.`,
  "refusal.read-only-mark-held": (p: { name: string }) => `The base “${p.name}” is connected read-only, and only a person changes that, from the command line or this screen.`,
  "refusal.path-hidden": (p: { path: string }) => `${p.path} is a hidden path: an agent does not declare or write one.`,
  "refusal.agent-instructions": (p: { path: string }) => `${p.path} is an instruction file of an agent: an agent does not declare or write one.`,
  "refusal.two-bases-one-word": (p: { name: string; roots: string }) => `Two bases would answer to ${p.name}: ${p.roots}.`,
  "refusal.unknown-base": (p: { name: string }) => `There is no base called ${p.name}.`,
  "refusal.base-absent": (p: { root: string }) => `${p.root} is not on this disk.`,
  "refusal.outside-the-walk": (p: { path: string; ceiling: string }) => `${p.path} is not a folder this screen reaches: it takes a full path under ${p.ceiling}.`,
  "refusal.unknown-action": (p: { action: string }) => `The server does not know the action ${p.action}.`,
  "refusal.language-unknown": (p: { language: string; languages: string }) => `There are no words for the language ${p.language}; the languages are ${p.languages}.`,
  "refusal.nothing-selected": "Nothing is selected.",
  "refusal.base-not-open": (p: { name: string }) => `No base is open at /${p.name}.`,
  "refusal.text-missing": "The text of the note was not sent.",
  "refusal.no-neighbours": (p: { root: string }) => `${p.root} declares no neighbouring bases, and an atlas is a base beside its neighbours.`,
  "refusal.not-here": (p: { path: string }) => `There is nothing at ${p.path}.`,
  "refusal.server-failed": (p: { why: string }) => `The server could not do it: ${p.why}`,
  "refusal.changed-on-disk": (p: { path: string }) => `${p.path} changed on disk since it was opened: copy your text, then open the note again.`,
  "refusal.not-utf-8": (p: { path: string }) => `${p.path} is not saved: on disk it is not UTF-8, and saving would replace its letters. Convert it to UTF-8 first.`,
  "refusal.body-too-large": (p: { limit: string }) => `The server takes at most ${p.limit} bytes in one request.`,
  "reader.changed_on_disk": "The note changed on disk. The page reloads when you stop editing.",
  "server.answered": (p: { status: number }) => `the server answered ${p.status}`,
  "server.nowhere_to_write": "this page is opened from a file, so there is nowhere to write",
  "markdown.mermaid_note": "The diagram is also interactive on the map on the left.",
  "markdown.not_exported": "This document was not included in the base export",
  /* The titles of a link into another base: where it opens, or why it does not. */
  "markdown.open_in_base": (p: { base: string }) => `Open in the base “${p.base}”`,
  "markdown.in_base": (p: { base: string }) => `A note in the base “${p.base}”`,
  "markdown.in_base_absent": (p: { base: string }) => `A note in the base “${p.base}”: no base connected here has this name`,
  "markdown.project_file": "A file of the project, not a note of the base",
  "plane.map": "Map",
  "plane.surroundings": "Surroundings",
  "plane.map_hint": "Click — open, Shift+click — select, Shift+drag — select what is visible. Dragging moves the selection as one. Background — pan, wheel — zoom, Esc — reset.",
  "plane.surroundings_hint": "Click a card — open the note and stand in its surroundings. Esc — put the reader away, ✕ — close the notes.",
  "plane.refused": (p: { label: string; why: string }) => `Plane “${p.label}” did not start: ${p.why}`,
  "plane.unknown": (p: { asked: string; shown: string }) => `There is no plane “${p.asked}”; showing “${p.shown}”`,
  "map.export": "Export",
  "map.export_title": "Save the selection to one file",
  "map.fit": "Fit",
  "map.fit_title": "Fit the graph to the screen",
  "map.layout": "Layout",
  "map.layout_title": "Return the layout to the last rebuild",
  "map.nodes": "Notes on the map",
  "map.selected": (p: { n: number }) => `${p.n} selected · clear`,
  /* Written into the base's layout file, so it is said in the base language. */
  "map.layout_file_note": "Node positions of the base's map. Machine-owned: drag the nodes on the map, do not hand-edit.",
  "map.exported": (p: { n: number }) => `Notes exported: ${p.n}`,
  "map.export_failed": (p: { why: string }) => `Could not export: ${p.why}`,
  "map.layout_failed": (p: { why: string }) => `Could not save the layout: ${p.why}`,
  "map.base_title": (p: { title: string; n: number }) => `${p.title} — notes: ${p.n}. Open the base`,
  "menu.open_base": (p: { base: string }) => `Open the base “${p.base}”`,
  "menu.open_folder": "Open the folder",
  "menu.close": "Close",
  "menu.close_title": "Take the base off this machine until the server restarts. The files are not touched",
  "menu.disconnect": "Disconnect",
  "menu.disconnect_title": "Remove the line from the registry. The base's files stay on disk",
  "surroundings.collapsed_base": (p: { base: string; n: number }) => `base ${p.base}, notes: ${p.n}`,
  "surroundings.from_model": "from the model",
  "surroundings.nobody": "Nobody",
  "surroundings.hidden": (p: { n: number }) => `${p.n} more hidden by the filter`,
  "surroundings.counts": (p: { inbound: number; outbound: number }) => `linked from: ${p.inbound} · links to: ${p.outbound}`,
  "surroundings.start_title": "Where to start",
  "surroundings.start_text": "Open a note and its surroundings will stand here. The most connected of those the filter kept:",
  "surroundings.start_none": "The filter kept no notes.",
  "surroundings.incoming": "Link here",
  "surroundings.outgoing": "It links to",
  /* The atlas: the chip of collapsed bases, and what a collapsed base says in the
     reader. Its body is markdown, so the way in is a link the reader opens. */
  "atlas.bases": "Bases",
  "atlas.base_whole": (p: { map: string }) => `The whole base — ${p.map}.`,
  /* The text of the link `atlas.base_whole` puts its `map` in. */
  "atlas.base_whole_link": "on its own map",
  "atlas.base_notes": (p: { n: number }) => `notes: ${p.n}`,
  "atlas.base_shown": (p: { n: number }) => `shown here: ${p.n}`,
  "atlas.base_hidden": (p: { n: number }) => `collapsed: ${p.n}`,
  /* Text the tool writes into a base: the readings tables. It takes the base
     language, not a person's (ADR-0019). */
  "measure.base": "Base",
  "measure.notes": "Notes",
  "measure.border": "Crossing",
  "measure.share": "Share",
  "measure.total": "total",
  "measure.from": "From",
  "measure.to": "To",
  "measure.links": "Links",
  /* Comments and lines the tool adds to a base's own files. */
  "written.bases_comment": "The bases this corpus may refer to by name.",
  "written.knowledge_comment": "The paths the tool reads as notes. From the root of the project.",
  "written.read_only_comment": "The connections this machine reads and never writes into.",
  "written.ignore": "The built pages: derived, rebuilt by one command.\n# Everything else here is source, and is versioned.",
  "new_base.file": `# What the base knows about itself.
#
# The name, the paths that hold knowledge and, if they are needed, the note
# types. All of it is a fact about this project, not about the tool that opened it.

# The language of the base: the language its notes are written in, and of the
# text the tool writes into it. \`kbdd check\` says so when most notes are in
# another. The interface's own language is each person's choice.
language: en

# The name is what the base calls itself, and what a neighbour links to it by.
# The word it is connected under on a machine is the registry's.
name: __NAME__

# The paths the tool reads as notes, from the project's root.
#
# They are declared, not excluded: a list of exclusions is complete only until
# the next folder somebody creates. An empty list is an empty base, and that is
# a normal first state, not a stub.
knowledge: []
`,
  "new_registry.file": `# What the connections base knows about itself.
#
# The connections base comes with the tool. Its content is claims about pairs of
# projects; its \`bases:\` is the list of what is connected on this machine.
#
# The paths here are absolute, and this is the only file where that is allowed:
# it is about the machine, not about a project, and it never leaves the machine.

name: connections

language: en

types:
  - id: observation
    label: Observations
  - id: index
    label: Indexes

default: index

knowledge: []
`,
} as const;
