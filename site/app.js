import { API_URL } from "./config.js";
import { priceChart } from "./chart.js";
import { el } from "./dom.js";
import { inEnglish } from "./english.js";
import { brandAndSize, count, daily, kr, lastDays, longDate, offerNotes, price, search, unitPrice, usedTags, verdictText } from "./format.js";
import { ENGLISH, t } from "./text.js";

const view = document.querySelector("#view");
const input = document.querySelector("#query");
const otherLanguage = document.querySelector("#other-language");
const RANGES = [[t("30 dagar", "30 days"), 30], [t("90 dagar", "90 days"), 90], [t("Hela tiden", "All time"), 0]];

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

/** The site is there to show what the standard is for, so the start page says that first. */
function aboutExample() {
  return el(
    "section",
    { class: "about-example" },
    el("h2", {}, t("En exempelsida för Öppen prislapp", "An example site for Öppen prislapp")),
    el("p", {}, t(
      "Öppen prislapp är en gemensam och öppen standard som butiker kan använda för att dela sina priser. Prissignalen visar vad man kan göra med sådana priser.",
      "Öppen prislapp is a common, open standard that stores can use to share their prices. Prissignalen shows what can be done with such prices.",
    )),
    el("p", { class: "quiet" }, t(
      "Ingen butik har anslutit sig ännu. Priserna här är därför ett litet urval från butikernas webbplatser, och det kan finnas billigare alternativ.",
      "No store has joined yet. The prices here are therefore a small selection from the stores' websites, and there may be cheaper choices.",
    )),
    el("p", {}, el("a", { href: "oppen-prislapp/" }, t("Läs om Öppen prislapp", "Read about Öppen prislapp"))),
  );
}

function startPage() {
  const names = meta.stores.map((store) => store.name).join(", ");
  return [
    aboutExample(),
    el("p", {}, t("Skriv vad du letar efter, så visar vi priset nu och hur det har ändrats.", "Type what you are looking for, and we show the price now and how it has changed.")),
    el("p", { class: "quiet" }, t(`Vi följer ${count(listed.length)} varor hos ${names}.`, `We follow ${count(listed.length)} products at ${names}.`)),
    tags.length ? [el("h2", {}, t("Eller välj en kategori", "Or choose a category")), tagLinks(tags.filter((tag) => !tag.parent))] : null,
  ];
}

const AT_A_TIME = 50;

function productList(found) {
  const row = (product) => {
    const about = brandAndSize(product);
    return el(
      "li",
      {},
      el(
        "a",
        { href: `#/vara/${product.id}` },
        el("span", {}, product.name, about ? el("span", { class: "about" }, about) : null),
        el("span", { class: "price" }, product.lowest_ore === null ? t("Slut i lager", "Out of stock") : `${t("från", "from")} ${price(product.lowest_ore, product.price_per)}`),
      ),
    );
  };
  const list = el("ul", { class: "results" }, found.slice(0, AT_A_TIME).map(row));
  // A large grocery store has tens of thousands of products, which is too much for a phone to show at once.
  const more = el("button", { type: "button", class: "more", onclick: () => {
    const next = found.slice(list.children.length, list.children.length + AT_A_TIME).map(row);
    list.append(...next);
    if (list.children.length >= found.length) more.remove();
    // Otherwise someone who uses the keyboard would have to go through the list again.
    next[0].querySelector("a").focus({ preventScroll: true });
  } }, t("Visa fler", "Show more"));
  return [
    el("p", { class: "quiet", role: "status" }, found.length === 1 ? t("1 vara", "1 product") : `${count(found.length)} ${t("varor", "products")}`),
    list,
    found.length > AT_A_TIME ? more : null,
  ];
}

function tagPage(id) {
  const tag = tags.find((known) => known.id === id);
  if (!tag) return [el("p", {}, t("Den här kategorin finns inte hos oss.", "We do not have this category."))];
  const narrower = tags.filter((known) => known.parent === id);
  return [el("h1", {}, tag.name), narrower.length ? tagLinks(narrower) : null, productList(listed.filter((product) => product.tags.includes(id)))];
}

function resultsPage(query) {
  const found = search(listed, query, tags);
  if (!found.length) {
    return [el("p", {}, t(`Vi hittade inget för ”${query}”. Prova ett kortare eller vanligare ord.`, `We found nothing for “${query}”. Try a shorter or more common word.`))];
  }
  return productList(found);
}

function offerRow(offer) {
  const name = shopName(offer);
  // The address comes from a store, so only ordinary web links are made clickable.
  const link = /^https?:\/\//.test(offer.url) ? el("a", { href: offer.url, rel: "noopener noreferrer" }, name) : name;
  const notes = offerNotes(offer);
  if (offer.in_stock === false) notes.unshift(t("Slut i lager", "Out of stock"));
  if (offer.observed_on !== meta.latest_day) notes.push(`${t("Pris från", "Price read on")} ${longDate(offer.observed_on)}`);
  return el("li", {}, el("span", {}, link), el("span", { class: "price" }, price(offer.price_ore, offer.price_per)), notes.length ? el("p", { class: "quiet" }, notes.join(" · ")) : null);
}

function historySection(lowest) {
  if (!lowest.length) return [el("p", {}, t("Vi har inga tidigare priser för den här varan.", "We have no earlier prices for this product."))];
  if (lowest.length === 1) {
    const since = longDate(lowest[0].date);
    return [
      el("p", {}, t(
        `Vi började följa priset ${since}. Här kommer en graf när vi har priser från fler dagar.`,
        `We started following the price on ${since}. A graph will appear here when we have prices from more days.`,
      )),
    ];
  }
  const holder = el("div");
  const buttons = RANGES.map(([label, days]) =>
    el("button", { type: "button", "aria-pressed": "false", onclick: () => choose(days) }, label),
  );
  let chosen = 90;
  const draw = () => {
    const width = Math.max(280, holder.clientWidth);
    holder.replaceChildren(priceChart(lastDays(lowest, chosen), whereText, width));
  };
  const choose = (days) => {
    chosen = days;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(RANGES[i][1] === days)));
    draw();
  };
  // Runs when the graph is first put on the page, and when its width changes.
  let drawnWidth = 0;
  new ResizeObserver(() => {
    if (holder.clientWidth === drawnWidth) return;
    drawnWidth = holder.clientWidth;
    choose(chosen);
  }).observe(holder);

  const rows = lowest
    .toReversed()
    .map((day) => el("tr", {}, el("td", {}, longDate(day.date)), el("td", {}, whereText(day)), el("td", {}, kr(day.lowest_ore))));
  return [
    el("div", { class: "ranges", role: "group", "aria-label": t("Hur långt bakåt", "How far back") }, buttons),
    holder,
    el(
      "details",
      {},
      el("summary", {}, t("Visa priserna som tabell", "Show the prices as a table")),
      el("table", {}, el("thead", {}, el("tr", {}, [t("Dag", "Day"), t("Butik", "Store"), t("Lägsta pris", "Lowest price")].map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, rows)),
    ),
  ];
}

async function productPage(id) {
  const summary = products.find((product) => product.id === id);
  if (!summary) return [el("p", {}, t("Den här varan finns inte hos oss.", "We do not have this product."))];
  const product = await get(`products/${id}.json`);
  const available = product.lowest_ore !== null;
  const about = brandAndSize(summary);
  const perUnit = product.described && available ? product.offers[0].unit_price : null;
  return [
    el("h1", {}, summary.name),
    summary.swedish_name ? el("p", { class: "quiet swedish-name" }, "In Swedish: ", el("span", { lang: "sv" }, summary.swedish_name)) : null,
    about ? el("p", { class: "quiet under-name" }, about) : null,
    el("p", { class: "quiet" }, available ? t("Lägsta pris nu", "Lowest price now") : t("Just nu", "Right now")),
    el("p", { class: "now" }, available ? price(product.lowest_ore, product.price_per) : t("Slut i lager", "Out of stock")),
    perUnit ? el("p", { class: "quiet" }, unitPrice(perUnit)) : null,
    available ? el("p", { class: `verdict ${product.verdict.level}` }, verdictText(product.verdict, product.price_per)) : null,
    tagLinks(tags.filter((tag) => summary.tags.includes(tag.id))),
    el("h2", {}, t("Så har priset ändrats", "How the price has changed")),
    historySection(daily(product.history.lowest)),
    el("h2", {}, t("Butiker", "Stores")),
    product.described ? el("p", { class: "quiet" }, t("Vi visar den billigaste varan som passar beskrivningen i varje butik.", "We show the cheapest product that fits the description in each store.")) : null,
    product.offers.length
      ? el("ul", { class: "offers" }, product.offers.map(offerRow))
      : el("p", {}, t("Ingen av våra butiker har varan just nu.", "None of our stores have the product right now.")),
    el("p", { class: "quiet" }, t("Medlemspriser och mängdrabatter räknas inte in i lägsta pris.", "Member prices and multibuy offers do not count towards the lowest price.")),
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
  // The other language opens the same page. Just after a release, a browser can still have an older page without the link.
  if (otherLanguage) otherLanguage.hash = location.hash;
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
    content = [el("p", { role: "alert" }, t("Det gick inte att hämta priserna. Försök igen om en stund.", "The prices could not be loaded. Try again in a while."))];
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
    meta.tags ??= [];
    if (ENGLISH) {
      meta = { ...meta, tags: inEnglish.tags(meta.tags), stores: inEnglish.stores(meta.stores) };
      products = inEnglish.products(products);
    }
    listed = products.filter((product) => !product.covered_by);
    tags = usedTags(meta.tags, listed);
  } catch (error) {
    console.error(error);
    view.replaceChildren(el("p", { role: "alert" }, t("Det gick inte att hämta priserna. Försök igen om en stund.", "The prices could not be loaded. Try again in a while.")));
    return;
  }
  document.querySelector("#sample-notice").hidden = !meta.sample;
  document.querySelector("#updated").textContent = `${t("Priserna är från", "The prices are from")} ${longDate(meta.latest_day)}.`;

  input.addEventListener("input", showSearch);
  document.querySelector("#search").addEventListener("submit", (event) => {
    event.preventDefault();
    showSearch();
  });
  addEventListener("hashchange", () => render({ focus: true }));
  await render();
}

start();
