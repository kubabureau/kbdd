# Examples

Two small bases that show what kbdd does with a base that is alive. They are about Quillfield Tool Library, an invented neighbourhood library that lends tools instead of books. The place, the library, the people and the numbers are all made up.

| Folder | The base calls itself | What it holds |
|---|---|---|
| [`tool-library/`](tool-library/README.md) | `tool-library` | the library's decisions, its policies and its catalogue |
| [`volunteer-handbook/`](volunteer-handbook/README.md) | `volunteer-handbook` | the roles of the volunteers and the procedures they follow |

## What they show

- **Declared types with colours.** Each base declares its note types in `.kbdd/data/base.yaml`. A note with a type outside the list fails the build.
- **Links.** The notes link to each other with ordinary relative markdown links. `kbdd check` fails on a link that leads nowhere.
- **A neighbour.** Each base links into the other: the library writes `handbook:procedures/safety-briefing.md`, the handbook writes `library:policies/borrowing.md`. The word before the colon is local to the base that writes it; `bases:` in its `base.yaml` maps the word to the name the neighbour declares for itself.
- **A superseded decision.** `D-002` (a paper sign-out sheet) is replaced by `D-005` (online booking). The library's `base.yaml` requires a superseded note to carry a section "Closed by" that links to the note that replaced it, and that note must link back.
- **Required sections.** A proposed decision must list "What to learn". A procedure in the handbook must have "Steps".
- **Diagrams as data.** `.kbdd/data/graphs/loan.yaml` and `.kbdd/data/graphs/shift.yaml` are the sources of the two diagrams. `kbdd build` draws each into its note, between the `kbdd:begin` and `kbdd:end` markers.

## Open them

From the root of this repository, with the `kbdd` command installed (see the main [README](../README.md)):

```bash
kbdd connect examples/tool-library && kbdd connect examples/volunteer-handbook
kbdd serve
```

The first line names both bases on your machine, so that each one can find its neighbour. The second starts the app on <http://127.0.0.1:4321>: open `/tool-library`, `/volunteer-handbook`, or `/atlas` for both on one map.

To check them, or to build the page that opens from a file without a server:

```bash
kbdd check examples/tool-library     # green: no drift, no broken link, no missing required part
kbdd spa examples/tool-library       # writes examples/tool-library/.kbdd/kb.html
```

Without the `connect` line the bases still open and stay green. The links into the neighbour are then unchecked: `kbdd check` lists them as `unchecked`, and they do not fail it.

### Without touching your own registry

`kbdd connect` writes to the connections base of your machine, `~/.kbdd/connections`: the registry that maps a base name to a folder. To try the examples without that, point `KBDD_HOME` at an empty folder for the session:

```bash
export KBDD_HOME="$(mktemp -d)"
```

Then run the two lines above. When you are done, `kbdd disconnect tool-library` and `kbdd disconnect volunteer-handbook` take the bases out of the registry again. Nothing on disk changes.
