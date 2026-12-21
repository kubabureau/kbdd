/* A path as a person writes it, and the name a folder would offer.
 *
 *     node tests/connection-screen-names.test.ts */
import "./machine-guard.ts";
import { suggest as derived } from "../shell/connections.ts";
import { REGISTRY } from "../shell/paths.ts";
import { suggest, tilde } from "../templates/connection-screen/names.ts";
import { ok, report } from "./harness.ts";

ok("a path under home is written from ~", tilde("/h/dev/project", "/h") === "~/dev/project");
ok("home itself is ~", tilde("/h", "/h") === "~");
ok("a sibling that only starts the same is not under it", tilde("/hx/a", "/h") === "/hx/a");
ok("without a home the path stays as it is", tilde("/h/a", "") === "/h/a");

ok("a folder's name is lowered and dashed", suggest("/h/My Project") === "my-project", suggest("/h/My Project"));
ok("leading non-letters go", suggest("/h/2fa-tool") === "fa-tool", suggest("/h/2fa-tool"));
ok("and a name with nothing left is «base»", suggest("/h/123") === "base", suggest("/h/123"));
ok("dashes at the ends go", suggest("/h/-x-") === "x", suggest("/h/-x-"));

/* The screen offers what the server derives, by one rule. The names are
   ones no base on the test machine holds, so the server adds no number. */
for (const folder of ["Zz Project", "2zz-tool", "-zzx-", "Ünï Zz", "zz_under.score"])
  ok(`the screen and the server derive one name from «${folder}»`,
     suggest(`/h/${folder}`) === derived(REGISTRY, `/h/${folder}`),
     `${suggest(`/h/${folder}`)} / ${derived(REGISTRY, `/h/${folder}`)}`);

report();
