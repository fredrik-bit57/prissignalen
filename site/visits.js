import { VISITS_URL } from "./config.js";

/** The page's address as it is counted. What someone searched for is left out, and so is everything after a "?". */
export function countedPath(pathname, page = "", id = "") {
  const home = pathname.replace(/index\.html$/, "");
  if (page === "sok") return `${home}sok`;
  return id ? `${home}${page}/${id}` : home;
}

let last;
/** Counts that a page was opened. Nothing is saved in the browser, and nothing about the visitor is added. */
export function countVisit(path, title) {
  // Only the real site is counted, not a copy on someone's computer or a test in an automatic browser.
  if (location.hostname !== "prissignalen.se" || navigator.webdriver || path === last) return;
  last = path;
  const address = `${VISITS_URL}?${new URLSearchParams({ p: path, t: title, rnd: Math.random().toString(36).slice(2) })}`;
  // A visit that cannot be counted must never disturb the page.
  fetch(address, { mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true }).catch(() => {});
}
