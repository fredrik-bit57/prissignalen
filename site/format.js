import { t } from "./text.js";

const LOCALE = t("sv-SE", "en-GB");
const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function kr(ore) {
  return `${ore % 100 === 0 ? whole.format(ore / 100) : exact.format(ore / 100)} kr`;
}

export const count = (number) => whole.format(number);

// Dates are plain days, so they are read and shown in UTC to never shift by one.
const short = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const shortDate = (day) => short.format(new Date(day));
export const longDate = (day) => long.format(new Date(day));

// Lets "agg" find "Ägg", for people without Swedish letters on the keyboard.
export function simplify(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/** The predefined tags that at least one product has. */
export function usedTags(tags, products) {
  const used = new Set(products.flatMap((product) => product.tags));
  return tags.filter((tag) => used.has(tag.id));
}

// What a product can be found by. Kept after the first search, because there can be 50,000 products and one search for each letter typed.
const searchTexts = new WeakMap();

function searchText(product, tags) {
  let text = searchTexts.get(product);
  if (text === undefined) {
    // On the English pages, the Swedish names can be searched for too.
    const named = [product, ...tags.filter((tag) => product.tags.includes(tag.id))];
    const names = named.flatMap((item) => [item.name, item.swedish_name ?? ""]);
    text = simplify([...names, product.brand ?? ""].join(" "));
    searchTexts.set(product, text);
  }
  return text;
}

export function search(products, query, tags = []) {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found = products.filter((product) => {
    const text = searchText(product, tags);
    // The id is a barcode or a part number. A short word is in many of them by chance.
    return words.every((word) => text.includes(word) || (word.length >= 6 && product.id.includes(word)));
  });
  // First those with the words in the name, and not only as a part of another word: "ris" is not first of all "Prisma".
  const starts = (product) => {
    const name = ` ${simplify([product.name, product.brand ?? ""].join(" "))}`;
    return words.every((word) => name.includes(` ${word}`));
  };
  return [...found.filter(starts), ...found.filter((product) => !starts(product))];
}

export function verdictText({ level, usual_ore, days }, per) {
  if (level === "unknown") {
    return t("Vi har inte följt priset tillräckligt länge för att säga om det är bra.", "We have not followed the price long enough to say if it is good.");
  }
  const usual = t(`Vanligt pris de senaste ${days} dagarna: ${price(usual_ore, per)}.`, `Usual price over the last ${days} days: ${price(usual_ore, per)}.`);
  const compared = {
    lower: t("Lägre än vanligt.", "Lower than usual."),
    usual: t("Ungefär som vanligt.", "About the same as usual."),
    higher: t("Högre än vanligt.", "Higher than usual."),
  };
  return `${compared[level]} ${usual}`;
}

const LARGER = { g: "kg", ml: "l" };
const SIZE_UNITS = { st: t("st", "items") };

/** Many foods are only called "Mellanmjölk", so this tells them apart. Leaves out what the name already says. */
export function brandAndSize({ name, brand, pack }) {
  const known = simplify(name);
  const size = pack && (pack.amount >= 1000 && LARGER[pack.unit]
    ? `${(pack.amount / 1000).toLocaleString(LOCALE)} ${LARGER[pack.unit]}`
    : `${whole.format(pack.amount)} ${SIZE_UNITS[pack.unit] ?? pack.unit}`);
  return [brand, size].filter((part) => part && !known.includes(simplify(part))).join(", ");
}

const UNITS = { l: t("liter", "litre"), m: t("meter", "metre"), st: t("st", "item") };
export const unitPrice = ({ ore, per }) => `${kr(ore)}/${UNITS[per] ?? per}`;
/** What is sold by weight has its price for a kilo. Everything else has it for one. */
export const price = (ore, per) => (per ? unitPrice({ ore, per }) : kr(ore));

export function offerNotes(offer) {
  const notes = [];
  // Only for a description, such as "Mellanmjölk, 1,5 liter", where the product can differ between stores.
  if (offer.product_name) notes.push(offer.product_name);
  if (offer.unit_price) notes.push(t("Jämförpris", "Unit price") + ` ${unitPrice(offer.unit_price)}`);
  // Older answers do not have these two.
  if (offer.deposit_ore) notes.push(t(`Pant ${kr(offer.deposit_ore)} tillkommer`, `Plus ${kr(offer.deposit_ore)} deposit`));
  if (offer.max_per_customer) notes.push(t(`Högst ${offer.max_per_customer} per kund`, `At most ${offer.max_per_customer} per customer`));
  if (offer.member_price_ore !== null) notes.push(t("Medlemspris", "Member price") + ` ${price(offer.member_price_ore, offer.price_per)}`);
  if (offer.multibuy_quantity !== null) notes.push(`${offer.multibuy_quantity} ${t("för", "for")} ${kr(offer.multibuy_total_ore)}`);
  return notes;
}

const DAY = 86_400_000;

/** The API gives periods when nothing changed. The graph and the table want one entry for each day. */
export function daily(periods) {
  return periods.flatMap(({ from, to, ...same }) => {
    const days = [];
    for (let day = Date.parse(from); day <= Date.parse(to); day += DAY) days.push({ date: new Date(day).toISOString().slice(0, 10), ...same });
    return days;
  });
}

export function lastDays(days, count) {
  if (!count || !days.length) return days;
  const first = Date.parse(days.at(-1).date) - (count - 1) * DAY;
  return days.filter((day) => Date.parse(day.date) >= first);
}

/** Split at missing days, so the graph shows a gap instead of inventing a price. */
export function unbroken(days) {
  const runs = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run && Date.parse(day.date) - Date.parse(run.at(-1).date) === DAY) run.push(day);
    else runs.push([day]);
  }
  return runs;
}

/** Round steps in kronor for the price axis, given the lowest and highest price in öre. */
export function axisTicks(low, high) {
  const span = Math.max(high - low, high * 0.1, 100);
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(100, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough));
  const first = Math.max(0, Math.floor((low - span * 0.1) / step) * step);
  const ticks = [first];
  while (ticks.at(-1) < high + span * 0.1) ticks.push(ticks.at(-1) + step);
  return ticks;
}
