// Öppen prislapp 0.4: builds the two files of the standard. Works in Node and in browsers, no dependencies.
// https://prissignalen.se/oppen-prislapp/
// SPDX-License-Identifier: MIT

export const VERSION = "0.4";
export const TERMS = "https://prissignalen.se/oppen-prislapp/manifest-0.4.html";
const UNITS = { GRM: "mass", KGM: "mass", MLT: "volume", CLT: "volume", DLT: "volume", LTR: "volume", MMT: "length", CMT: "length", MTR: "length", MTK: "area", C62: "pieces" };
const CONDITIONS = { used: "UsedCondition", refurbished: "RefurbishedCondition", damaged: "DamagedCondition" };

const demand = (holds, problem) => { if (!holds) throw new Error(problem); };
const isFilled = (value) => typeof value === "string" && value.trim() !== "";
const isBlank = (value) => value == null || value === "";
const isHttps = (value) => typeof value === "string" && /^https:\/\/./.test(value);

export function isBarcode(value) {
  const digits = String(value);
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return false;
  const sum = [...digits].reverse().slice(1).reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

// oppen-prislapp.json. Publishing it is the store's yes to TERMS, so someone who may decide that has to say it first.
// store: name, url, company, and if wanted org_number, contact and note (what is missing from the prices).
// prices: rows with format and url, and for a shop or an area also shop or area.
export function permission(store, prices) {
  for (const key of ["name", "url", "company"]) demand(isFilled(store[key]), `store: ${key} is missing`);
  demand(isHttps(store.url), "store: url must start with https://");
  demand(!store.org_number || /^\d{6}-\d{4}$/.test(store.org_number), "store: org_number is written 556000-0000");
  // The month of a personal number is 01 to 12. A company has at least 20 there.
  demand(!store.org_number || Number(store.org_number.slice(2, 4)) >= 20, "store: org_number is a personal number, leave it out");
  demand(prices.length, "prices: at least one row is needed");
  for (const row of prices) demand(isFilled(row.format) && isHttps(row.url), "prices: each row needs format and an https url");
  const { name, url, company, org_number, contact, note } = store;
  return {
    version: VERSION,
    terms: TERMS,
    store: { name, url, company, ...(org_number && { org_number }) },
    ...(isFilled(contact) && { contact }),
    covers: isFilled(note) ? "part" : "all",
    ...(isFilled(note) && { note }),
    prices,
  };
}

// One product in the price file. The fields are described at https://prissignalen.se/oppen-prislapp/verktyg/ai.md
export function product(fields) {
  // Databases often give an empty text for what is not known, and that is the same as leaving it out.
  const p = Object.fromEntries(Object.entries(fields).filter(([, value]) => !isBlank(value)));
  const sku = String(p.sku ?? "").trim();
  demand(sku, "sku is missing");
  demand(isFilled(p.name), `${sku}: name is missing`);
  demand(isHttps(p.url), `${sku}: url must start with https://`);
  demand(p.gtin == null || isBarcode(p.gtin), `${sku}: gtin is not a valid barcode`);
  demand(p.in_stock == null || typeof p.in_stock === "boolean", `${sku}: in_stock is true or false`);
  demand(p.condition == null || CONDITIONS[p.condition], `${sku}: condition is used, refurbished or damaged`);
  return {
    "@type": "Product",
    sku,
    name: p.name,
    ...(p.gtin != null && { gtin: String(p.gtin) }),
    ...(p.mpn != null && { mpn: String(p.mpn) }),
    ...(p.brand != null && { brand: { "@type": "Brand", name: p.brand } }),
    ...(p.deposit != null && {
      additionalProperty: [{ "@type": "PropertyValue", propertyID: "pant", value: amount(p.deposit, `${sku}: deposit`), unitText: "SEK" }],
    }),
    offers: [{
      "@type": "Offer",
      url: p.url,
      ...(p.in_stock != null && { availability: `https://schema.org/${p.in_stock ? "InStock" : "OutOfStock"}` }),
      ...(p.condition != null && { itemCondition: `https://schema.org/${CONDITIONS[p.condition]}` }),
      priceSpecification: prices(p, sku),
    }],
  };
}

// products: from product(). modified: a Date, when the prices were right.
export function priceFile(products, modified) {
  demand(products.length, "there are no products");
  const skus = new Set();
  for (const { sku } of products) {
    demand(!skus.has(sku), `${sku}: two products have this sku`);
    skus.add(sku);
  }
  return {
    "@context": "https://schema.org",
    "@type": "DataFeed",
    license: TERMS,
    dateModified: modified.toISOString().replace(/\.\d+Z$/, "+00:00"),
    dataFeedElement: products,
  };
}

function prices(p, sku) {
  const all = [price(p.price, `${sku}: price`)];
  if (p.pack != null) {
    const { amount: size, unit, per_amount = 1, per_unit = unit } = p.pack;
    for (const number of [size, per_amount]) demand(typeof number === "number" && number > 0, `${sku}: the amounts in pack are numbers above zero`);
    demand(UNITS[unit] && UNITS[unit] === UNITS[per_unit], `${sku}: the units in pack are ${Object.keys(UNITS).join(", ")}, and both measure the same thing`);
    all[0].referenceQuantity = { ...quantity(size, unit), valueReference: quantity(per_amount, per_unit) };
  }
  if (p.campaign != null) {
    const when = dates(p.campaign, `${sku}: campaign`);
    demand(Object.keys(when).length, `${sku}: a campaign needs from or through. Without dates, give the lower price as price`);
    const campaign = price(p.campaign.price, `${sku}: campaign`);
    demand(Number(campaign.price) < Number(all[0].price), `${sku}: the price in campaign must be lower than price`);
    all.push({ ...campaign, ...when });
    if (!isBlank(p.campaign.lowest_30_days)) {
      all.push({ ...price(p.campaign.lowest_30_days, `${sku}: lowest_30_days`), priceType: "https://schema.org/StrikethroughPrice", ...when });
    }
  }
  if (p.regular_price != null) {
    const regular = price(p.regular_price, `${sku}: regular_price`);
    demand(Number(regular.price) >= Number(all[0].price), `${sku}: regular_price must not be lower than price`);
    all.push({ ...regular, priceType: "https://schema.org/RegularPrice" });
  }
  if (p.member != null) {
    demand(isFilled(p.member.name) && isFilled(p.member.requirement), `${sku}: member needs name and requirement`);
    all.push({
      ...price(p.member.price, `${sku}: member`),
      validForMemberTier: { "@type": "MemberProgramTier", name: p.member.name, hasTierRequirement: p.member.requirement },
      ...dates(p.member, `${sku}: member`),
    });
  }
  if (p.multibuy != null) {
    const { count } = p.multibuy;
    demand(Number.isInteger(count) && count > 1, `${sku}: multibuy needs a count of at least 2`);
    all.push({
      ...price(p.multibuy.price, `${sku}: multibuy`),
      eligibleQuantity: { "@type": "QuantitativeValue", minValue: count, unitCode: "C62" },
      referenceQuantity: quantity(count, "C62"),
      ...dates(p.multibuy, `${sku}: multibuy`),
    });
  }
  return all;
}

const price = (value, where) => ({ "@type": "UnitPriceSpecification", price: amount(value, where), priceCurrency: "SEK" });
const quantity = (value, unitCode) => ({ "@type": "QuantitativeValue", value, unitCode });

// Kronor as text with two decimals, because text cannot turn 24.90 into 24.899999.
function amount(value, where) {
  demand(["number", "string"].includes(typeof value) && /^\d+(\.\d+)?$/.test(value), `${where} is not a number such as 24.90`);
  // Rounded from the decimals as they are written. toFixed alone makes 1.005 into 1.00.
  const text = Number(`${Math.round(Number(`${value}e2`))}e-2`).toFixed(2);
  demand(Number(text) > 0, `${where} must be more than zero`);
  return text;
}

// JavaScript turns 31 February into 3 March, so the day is compared with what was written.
function isDay(value) {
  const day = String(value).slice(0, 10);
  return !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
}

function dates(given, where) {
  const found = {};
  for (const [key, name] of [["from", "validFrom"], ["through", "validThrough"]]) {
    if (isBlank(given[key])) continue;
    demand(isDay(given[key]) && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2}))?$/.test(given[key]), `${where}: ${key} is a date, or a time with a time zone`);
    found[name] = given[key];
  }
  demand(!(found.validFrom?.slice(0, 10) > found.validThrough?.slice(0, 10)), `${where}: through is before from`);
  return found;
}
