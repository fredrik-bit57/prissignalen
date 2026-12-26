import { el } from "../dom.js";
import { ENGLISH, t } from "../text.js";
import { check } from "./check.js";

const get = (id) => document.getElementById(id);

async function showStores() {
  const { stores } = await (await fetch(new URL("stores.json", import.meta.url))).json();
  if (!stores.length) return;
  get("stores").replaceChildren(
    el("ul", { class: "results" }, stores.map((store) =>
      el("li", {}, el("a", { href: store.url }, el("span", {}, store.name), el("span", { class: "quiet" }, `${t("sedan", "since")} ${store.since}${store.signed ? t(", signerade priser", ", signed prices") : ""}`))))),
  );
}

get("check-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const { kind, errors, advice } = check(get("file").value, ENGLISH ? "en" : "sv");
  const name = kind === "prices" ? t("Prisfilen", "The price file") : t("Tillståndsfilen", "The permission file");
  const title = errors.length ? t(`${errors.length} fel att rätta`, `${errors.length} ${errors.length === 1 ? "mistake" : "mistakes"} to fix`) : `${name} ${t("följer standarden", "follows the standard")}`;
  const shown = errors.slice(0, 50);
  get("result").replaceChildren(
    el("h3", {}, title),
    el("ul", {}, shown.map((text) => el("li", {}, text)), advice.map((text) => el("li", {}, `${t("Tips", "Tip")}: ${text}`))),
    errors.length > shown.length ? el("p", { class: "quiet" }, t(`De första ${shown.length} visas.`, `The first ${shown.length} are shown.`)) : "",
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
