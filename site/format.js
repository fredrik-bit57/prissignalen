const whole = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("sv-SE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function kr(ore) {
  return `${ore % 100 === 0 ? whole.format(ore / 100) : exact.format(ore / 100)} kr`;
}

// Dates are plain days, so they are read and shown in UTC to never shift by one.
const short = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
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

export function search(products, query, tags = []) {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return products.filter((product) => {
    const tagNames = tags.filter((tag) => product.tags.includes(tag.id)).map((tag) => tag.name);
    const text = simplify([product.name, product.brand ?? "", product.id, ...tagNames].join(" "));
    return words.every((word) => text.includes(word));
  });
}

export function verdictText({ level, usual_ore, days }) {
  if (level === "unknown") return "Vi har inte följt priset tillräckligt länge för att säga om det är bra.";
  const usual = `Vanligt pris de senaste ${days} dagarna: ${kr(usual_ore)}.`;
  return { lower: "Lägre än vanligt. ", usual: "Ungefär som vanligt. ", higher: "Högre än vanligt. " }[level] + usual;
}

export function shippingText(offer, branch) {
  if (branch && branch.kind !== "delivery_area") return "Pris i butik";
  if (offer.shipping_ore === null) return "Vi vet inte vad frakten kostar";
  if (offer.shipping_ore === 0) return "Fri frakt";
  return `Varav frakt ${kr(offer.shipping_ore)}`;
}

export const unitPrice = ({ ore, per }) => `${kr(ore)}/${per === "l" ? "liter" : per}`;

export function offerNotes(offer, branch) {
  const notes = [shippingText(offer, branch)];
  // Only for a description, such as "Mellanmjölk, 1,5 liter", where the product can differ between stores.
  if (offer.product_name) notes.unshift(offer.product_name);
  if (offer.unit_price) notes.push(`Jämförpris ${unitPrice(offer.unit_price)}`);
  // Older answers do not have these two.
  if (offer.deposit_ore) notes.push(`Pant ${kr(offer.deposit_ore)} tillkommer`);
  if (offer.max_per_customer) notes.push(`Högst ${offer.max_per_customer} per kund`);
  if (offer.member_price_ore !== null) notes.push(`Medlemspris ${kr(offer.member_price_ore)}`);
  if (offer.multibuy_quantity !== null) notes.push(`${offer.multibuy_quantity} för ${kr(offer.multibuy_total_ore)}`);
  return notes;
}

const DAY = 86_400_000;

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
