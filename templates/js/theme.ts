/* The theme toggle, for the base page and for the connection screen.

   Two positions, starting from what is visible right now. A three-step cycle
   through "no attribute" would, on a system already dark, set dark on the
   first click and change nothing visible — a button that seems to fire on the
   second press. One module, so `isDarkNow` is not kept twice. */
import { PREF, keep } from "./prefs.ts";


export function isDarkNow(){
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit) return explicit === "dark";
  try { return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); }
  catch (_) { return false; }
}

/* The choice is kept in this browser, like the text size and the reader's
   place: a theme that resets on reload reads as a fault. The template's
   <head> sets it again before anything is drawn. */
export function flipTheme(){
  const next = isDarkNow() ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  keep(PREF.theme, next);
}
