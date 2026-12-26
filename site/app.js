import { API_URL } from "./config.js";
import { priceChart } from "./chart.js";
import { el } from "./dom.js";
import { kr, lastDays, longDate, offerNotes, search, unitPrice, usedTags, verdictText } from "./format.js";

const view = document.querySelector("#view");
const input = document.querySelector("#query");
const RANGES = [["30 dagar", 30], ["90 dagar", 90], ["Hela tiden", 0]];

let meta;
let products;
// Without exact products that a description covers. Their own pages still work, for old links.
let listed;
let tags;

async function get(path) {
  const response = await fetch(`${API_URL}/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

const findStore = ({ store_id }) => meta.stores.find((store) => store.id === store_id);
const findBranch = (offer) => findStore(offer)?.branches.find((branch) => branch.id === offer.branch_id);

function shopName(offer) {
  return [findStore(offer)?.name ?? offer.store_id, findBranch(offer)?.name].filter(Boolean).join(", ");
}

/** Where a day's lowest price was, and for which product when that can change. */
function whereText(day) {
  return [shopName(day), day.product_name].filter(Boolean).join(": ");
}

function tagLinks(shown) {
  return el("ul", { class: "tags" }, shown.map((tag) => el("li", {}, el("a", { href: `#/kategori/${tag.id}` }, tag.name))));
}

function startPage() {
  const names = meta.stores.map((store) => store.name).join(", ");
  return [
    el("p", {}, "Skriv vad du letar efter, så visar vi priset nu och hur det har ändrats."),
    el("p", { class: "quiet" }, `Vi följer ${listed.length} varor hos ${names}.`),
    tags.length ? [el("h2", {}, "Eller välj en kategori"), tagLinks(tags)] : null,
  ];
}

function productList(found, most = found.length) {
  return [
    el("p", { class: "quiet", role: "status" }, found.length === 1 ? "1 vara" : `${found.length} varor`),
    el(
      "ul",
      { class: "results" },
      found.slice(0, most).map((product) =>
        el(
          "li",
          {},
          el(
            "a",
            { href: `#/vara/${product.id}` },
            el("span", {}, product.name),
            el("span", { class: "price" }, product.lowest_ore === null ? "Slut i lager" : `från ${kr(product.lowest_ore)}`),
          ),
        ),
      ),
    ),
  ];
}

function tagPage(id) {
  const tag = tags.find((known) => known.id === id);
  if (!tag) return [el("p", {}, "Den här kategorin finns inte hos oss.")];
  return [el("h1", {}, tag.name), productList(listed.filter((product) => product.tags.includes(id)))];
}

function resultsPage(query) {
  const found = search(listed, query, tags);
  if (!found.length) {
    return [el("p", {}, `Vi hittade inget för ”${query}”. Prova ett kortare eller vanligare ord.`)];
  }
  return [
    productList(found, 50),
    found.length > 50 ? el("p", { class: "quiet" }, "Vi visar de 50 första. Skriv mer för att hitta rätt.") : null,
  ];
}

function offerRow(offer) {
  const name = shopName(offer);
  // The address comes from a store, so only ordinary web links are made clickable.
  const link = /^https?:\/\//.test(offer.url) ? el("a", { href: offer.url, rel: "noopener noreferrer" }, name) : name;
  const notes = offerNotes(offer);
  if (offer.in_stock === false) notes.unshift("Slut i lager");
  if (offer.observed_on !== meta.latest_day) notes.push(`Pris från ${longDate(offer.observed_on)}`);
  return el("li", {}, el("span", {}, link), el("span", { class: "price" }, kr(offer.price_ore)), notes.length ? el("p", { class: "quiet" }, notes.join(" · ")) : null);
}

function historySection(history) {
  if (!history.lowest.length) return [el("p", {}, "Vi har inga tidigare priser för den här varan.")];
  if (history.lowest.length === 1) {
    const since = longDate(history.lowest[0].date);
    return [el("p", {}, `Vi började följa priset ${since}. Här kommer en graf när vi har priser från fler dagar.`)];
  }
  const holder = el("div");
  const buttons = RANGES.map(([label, count]) =>
    el("button", { type: "button", "aria-pressed": "false", onclick: () => choose(count) }, label),
  );
  let chosen = 90;
  const draw = () => {
    const width = Math.max(280, holder.clientWidth);
    holder.replaceChildren(priceChart(lastDays(history.lowest, chosen), whereText, width));
  };
  const choose = (count) => {
    chosen = count;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(RANGES[i][1] === count)));
    draw();
  };
  // Runs when the graph is first put on the page, and when its width changes.
  let drawnWidth = 0;
  new ResizeObserver(() => {
    if (holder.clientWidth === drawnWidth) return;
    drawnWidth = holder.clientWidth;
    choose(chosen);
  }).observe(holder);

  const rows = history.lowest
    .toReversed()
    .map((day) => el("tr", {}, el("td", {}, longDate(day.date)), el("td", {}, whereText(day)), el("td", {}, kr(day.lowest_ore))));
  return [
    el("div", { class: "ranges", role: "group", "aria-label": "Hur långt bakåt" }, buttons),
    holder,
    el(
      "details",
      {},
      el("summary", {}, "Visa priserna som tabell"),
      el("table", {}, el("thead", {}, el("tr", {}, ["Dag", "Butik", "Lägsta pris"].map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, rows)),
    ),
  ];
}

async function productPage(id) {
  const summary = products.find((product) => product.id === id);
  if (!summary) return [el("p", {}, "Den här varan finns inte hos oss.")];
  const [product, history] = await Promise.all([get(`products/${id}.json`), get(`products/${id}/history.json`)]);
  const available = product.lowest_ore !== null;
  const perUnit = product.described && available ? product.offers[0].unit_price : null;
  return [
    el("h1", {}, product.name),
    el("p", { class: "quiet" }, available ? "Lägsta pris nu" : "Just nu"),
    el("p", { class: "now" }, available ? kr(product.lowest_ore) : "Slut i lager"),
    perUnit ? el("p", { class: "quiet" }, unitPrice(perUnit)) : null,
    available ? el("p", { class: `verdict ${product.verdict.level}` }, verdictText(product.verdict)) : null,
    tagLinks(tags.filter((tag) => summary.tags.includes(tag.id))),
    el("h2", {}, "Så har priset ändrats"),
    historySection(history),
    el("h2", {}, "Butiker"),
    product.described ? el("p", { class: "quiet" }, "Vi visar den billigaste varan som passar beskrivningen i varje butik.") : null,
    product.offers.length
      ? el("ul", { class: "offers" }, product.offers.map(offerRow))
      : el("p", {}, "Ingen av våra butiker har varan just nu."),
    el("p", { class: "quiet" }, "Medlemspriser och mängdrabatter räknas inte in i lägsta pris."),
  ];
}

let latest = 0;
async function render({ focus = false } = {}) {
  const turn = ++latest;
  const [, address, value = ""] = location.hash.split("/");
  // Links from before 26 December 2026 say "tagg".
  const page = address === "tagg" ? "kategori" : address;
  let text = "";
  try {
    text = decodeURIComponent(value);
  } catch {
    // A broken link is treated as an empty search.
  }
  const query = page === "kategori" ? "" : text;
  if (page !== "vara" && input.value.trim() !== query) input.value = query;

  let content;
  try {
    if (page === "vara") content = await productPage(text);
    else if (page === "kategori") content = tagPage(text);
    else if (text) content = resultsPage(text);
    else content = startPage();
  } catch (error) {
    console.error(error);
    content = [el("p", { role: "alert" }, "Det gick inte att hämta priserna. Försök igen om en stund.")];
  }
  // A slow answer must not replace a page the visitor has already left for another.
  if (turn !== latest) return;
  view.replaceChildren(...content.flat(Infinity).filter(Boolean));
  const heading = view.querySelector("h1")?.textContent;
  document.title = heading ? `${heading} | Prissignalen` : "Prissignalen";
  if (focus && (page === "vara" || page === "kategori")) {
    scrollTo(0, 0);
    view.focus({ preventScroll: true });
  }
}

function showSearch() {
  const query = input.value.trim();
  history.replaceState(null, "", query ? `#/sok/${encodeURIComponent(query)}` : "#/");
  render();
}

async function start() {
  try {
    const [loadedMeta, found] = await Promise.all([get("meta.json"), get("search.json")]);
    meta = loadedMeta;
    // Just after a release, a browser can still have an older answer without tags.
    products = found.products.map((product) => ({ ...product, tags: product.tags ?? [] }));
    listed = products.filter((product) => !product.covered_by);
    tags = usedTags(meta.tags ?? [], listed);
  } catch (error) {
    console.error(error);
    view.replaceChildren(el("p", { role: "alert" }, "Det gick inte att hämta priserna. Försök igen om en stund."));
    return;
  }
  document.querySelector("#sample-notice").hidden = !meta.sample;
  document.querySelector("#updated").textContent = `Priserna är från ${longDate(meta.latest_day)}.`;

  input.addEventListener("input", showSearch);
  document.querySelector("#search").addEventListener("submit", (event) => {
    event.preventDefault();
    showSearch();
  });
  addEventListener("hashchange", () => render({ focus: true }));
  await render();
}

start();
