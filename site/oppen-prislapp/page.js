import { el } from "../dom.js";
import { check } from "./check.js";

const get = (id) => document.getElementById(id);

async function showStores() {
  const { stores } = await (await fetch("stores.json")).json();
  if (!stores.length) return;
  get("stores").replaceChildren(
    el("ul", { class: "results" }, stores.map((store) =>
      el("li", {}, el("a", { href: store.url }, el("span", {}, store.name), el("span", { class: "quiet" }, `sedan ${store.since}${store.signed ? ", signerade priser" : ""}`))))),
  );
}

get("check-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const { kind, errors, advice } = check(get("file").value);
  const name = kind === "prices" ? "Prisfilen" : "Tillståndsfilen";
  const title = errors.length ? `${errors.length} fel att rätta` : `${name} följer standarden`;
  const shown = errors.slice(0, 50);
  get("result").replaceChildren(
    el("h3", {}, title),
    el("ul", {}, shown.map((text) => el("li", {}, text)), advice.map((text) => el("li", {}, `Tips: ${text}`))),
    errors.length > shown.length ? el("p", { class: "quiet" }, `De första ${shown.length} visas.`) : "",
  );
});

for (const button of document.querySelectorAll("button[data-example]")) {
  button.addEventListener("click", () => {
    get("file").value = get(button.dataset.example).textContent;
    get("check-form").requestSubmit();
    get("check").scrollIntoView();
  });
}

// The page already says that no store is listed, so nothing more is needed if the list cannot be read.
showStores().catch(() => {});
