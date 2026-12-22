---
type: adr
id: ADR-0026
status: accepted
updated: 2026-12-22
---

# ADR-0026 — The reader shows the images a note names

## Context

A note is plain markdown, and it reads on a code host and in any editor ([ADR-0001](ADR-0001-a-base-is-a-project.md)). There a note shows its images: `![alt](src)`, and a badge, which is an image as the text of a link. The reader had no rule for an image. It showed `!` and a link to the picture, and it showed a badge as broken text. The link layer read `![alt](x.md)` as a link to `x.md` and drew an edge for it.

The page has two properties that an image touches. A note is text and not code: the reader shows HTML as text and does not open a `javascript:` link. And the page is one file that opens with no server and makes no network request ([ADR-0017](ADR-0017-the-page-is-planes.md)).

An image comes from one of three places: the web, the text of the note itself (`data:`), or a file of the project beside the notes. A file of the project is often outside the declared knowledge: a README shows a picture from `docs/`.

## Options considered

**The reader shows no image.** Not taken: a note then shows less in the tool's own page than on a code host, and the face of a project, its README, reads as broken text.

**Only images of the project, none from the web.** Not taken: a badge and a hosted picture are what a note written for a code host holds. The reader would show the alt of each, and the note would still read worse here than there.

**The build puts the project's images into `kb.html`.** Not taken: the page would grow by every picture of the base, and the page is built on an action, apart from the build ([ADR-0018](ADR-0018-a-snapshot-is-the-selection.md)). A note that holds its picture as `data:image/` already has this, by the author's own choice.

**An image from the web loads only after a click.** Not taken: a badge is read at a glance, and a picture behind a click is a link. The cost of the request is stated below.

**The reader shows an image from the web, from the note and from the project.** Taken.

## Decision

**`![alt](src)` is an image.** The source takes the forms a link's destination takes. The alt goes into an attribute as text: it is escaped, and nothing that the parser sets aside is put back inside it.

**An image loads from three places, and any other source shows the alt as text.** The list says what is allowed. An `<img>` runs nothing, an SVG included, so the list does not exist to keep a script out. It keeps the page from asking the machine for `file:` or for the scheme of another application while a note is only read.

- **The web:** `http:`, `https:`, and `//host`, which is read as `https:`. The browser asks for the image when the note is read.
- **The note itself:** `data:image/`. This image needs nothing but the note, so it shows in a page opened from a file with no network, and in a snapshot.
- **The project:** a source with no scheme is a file of the project. Its path is found from the note as a link's is, so a path that climbs out of the base is no image.

**The page is told where the project's files answer.** The payload carries `filesAt`, and whoever makes the page sets it: the page of a served base gets the server's route, and `kb.html` gets the way up from the tool's folder to the root of the base. A snapshot gets none, because it is sent alone, and the atlas gets none, because it shows the notes of several bases. A page that is told none shows the alt.

**The server hands a page the images of an open base, and nothing else.** The route is `GET /<base>/file/<path>`. It answers for a file whose extension is that of an image and whose path stays inside the base on disk; a link that leads out of the base is not followed. The file need not be declared knowledge, as the file a link leads to need not be. Every refusal is one answer, 404. The image goes out with a sandbox and an empty content policy, so an SVG opened by its address runs nothing as the server; with `nosniff`; and with a policy that keeps a page of another site from showing it.

**An image is not a link.** It shows something and leads nowhere: the map draws no edge for it, and `kbdd check` asks nothing of its source. The reader and the link layer both take the images out first and look for links in what is left, so they agree. A badge is a link, and its target is checked as any link's is.

## Consequences

- A page asks the web for an image that a note names there, when that note is read. The sentence of [ADR-0017](ADR-0017-the-page-is-planes.md) that the page makes no network request now holds for the page's own parts: its scripts, its styles, and what it does when it opens. The host of the image learns that the note was read, as it does from any page that shows the image. With no network the image does not load, and the browser shows its alt.
- `kb.html` moved out of the tool's folder does not find the project's images, and shows their alts.
- The server reads files outside the declared knowledge, for this one purpose and of this one kind. Whoever can reach the server can ask for an image of an open base by its path.
- A link whose text is an image is now a link. A base with a badge that leads to a note that is not there fails `kbdd check`: the changelog marks this `red`, with the migration ([ADR-0021](ADR-0021-versions.md)).
- `![alt](x.md)` is no longer a link. A base that failed `kbdd check` for such a target passes it: the changelog marks this `eased`. The map loses the edge.
- The atlas shows the alt of an image of the project. This stays open.
- The title of an image and its size are not read.

## Links

- [ADR-0001](ADR-0001-a-base-is-a-project.md): a note is plain markdown, and the tool reads the declared knowledge
- [ADR-0017](ADR-0017-the-page-is-planes.md): the page is one file that opens with no server
- [ADR-0018](ADR-0018-a-snapshot-is-the-selection.md): a snapshot is sent alone
- [ADR-0025](ADR-0025-a-link-names-its-section.md): what `kbdd check` asks of a link
