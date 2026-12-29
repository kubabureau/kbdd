# Security

kbdd runs on one person's machine, with that person's rights. It reads and writes files in the bases connected on the machine. It has no accounts, sends nothing over the network and calls no model.

## What the tool guards

- **The server answers only on this machine unless told otherwise.** `kbdd serve` listens on `127.0.0.1`. It has no password: anything that reaches it can edit notes, connect bases and open folders. Started with `--host` on another address, it prints each address it answers on and says that there is no password. The network it is on is then the whole boundary ([README](README.md#server)).
- **A page of another site cannot use the server.** The browser of the person at the machine reaches loopback from any page it has open. So the server refuses a request whose `Origin` is not its own address, refuses a request made under a name other than `localhost` or an IP address, and reads a body only as `application/json`.
- **A write stays inside the base.** A path that climbs out of the base, or that lies outside the paths the base declares as its notes, is refused before a file changes. The tool writes its own files only under `.kbdd/` ([ADR-0001](kb/02-decisions/ADR-0001-a-base-is-a-project.md)).
- **A symbolic link that leads out of a base is not followed**, for a read or for a write. What lies behind it does not get into the page, a snapshot or the MCP tools.
- **An agent may do less than a person.** An agent reads text it did not write, and a prompt injected into that text can steer it. So the MCP tools refuse to declare or write a hidden path or an instruction file of an agent, such as `CLAUDE.md` or `AGENTS.md`, and refuse to lift a read-only mark ([ADR-0012](kb/02-decisions/ADR-0012-read-only-connection.md)).
- **A base can be connected read-only.** Every tool then refuses to write into it on this machine.
- **A file is replaced whole or not at all.** A write goes to a new file beside the target and is renamed into place, so a crash leaves the old file. The new file takes the mode of the file it replaces.
- **A note is text, not code.** The reader shows the HTML in a note as text, and it does not open a link that runs code or carries a page of its own (`javascript:`, `data:`, `vbscript:`, `blob:`, `filesystem:`). An image that a note names loads from the web, from the note itself (`data:image/`) or from a file of the project, and any other source shows its alt ([ADR-0026](kb/02-decisions/ADR-0026-the-reader-shows-images.md)).
- **The server hands a page only images, and only from inside an open base.** A path that leaves the base, by its spelling or through a symbolic link, is answered as a file that is not there. An image goes out in a sandbox, so an SVG opened by its address runs nothing, and a page of another site is not given it to show.
- **A built page asks the network for nothing of its own.** `kb.html` holds its scripts and styles, and a test opens it and fails on any request that leaves the file. The page asks the web for one thing only: an image that a note names there, when that note is read.
- **The installed package has one dependency**, `yaml`, which has none of its own, and neither has an install script.

## What it leaves to you

- **Who can reach the server.** On an address other than loopback, everyone on that network can write to your bases.
- **Which images your notes name.** A note that shows an image from the web tells that host when the note is read, as any page that shows the image does.
- **What you connect.** A base that another person wrote is data to kbdd. An agent that reads it through the MCP tools reads that person's text, and the refusals above narrow what the text can make the agent do; they do not remove the risk.
- **The machine.** A program that already runs with your rights can change your notes without kbdd.

## Report a vulnerability

Do not open a public issue for a vulnerability. Report it in private, in one of two ways:

- on GitHub: the **Security** tab of [kubabureau/kbdd](https://github.com/kubabureau/kbdd/security), then **Report a vulnerability**;
- by mail to <bureau@kuba.house>.

Say which version it is (`kbdd --version`), how to make it happen, and what it lets an attacker do. Fixes go into the newest version on npm; an older 0.x version gets none.
