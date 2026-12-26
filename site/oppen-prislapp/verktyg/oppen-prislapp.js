// Öppen prislapp 0.5: builds the two files of the standard. Works in Node and in browsers, no dependencies.
// https://prissignalen.se/oppen-prislapp/
// SPDX-License-Identifier: MIT

export const VERSION = "0.5";
export const STANDARD = "https://prissignalen.se/oppen-prislapp/sa-fungerar-det-0.5.html";
const GOOGLE_CATEGORIES = "https://www.google.com/basepages/producttype/taxonomy-with-ids.sv-SE.txt";
const UNITS = { GRM: "mass", KGM: "mass", MLT: "volume", CLT: "volume", DLT: "volume", LTR: "volume", MMT: "length", CMT: "length", MTR: "length", MTK: "area", C62: "pieces" };
const CONDITIONS = { used: "UsedCondition", refurbished: "RefurbishedCondition", damaged: "DamagedCondition" };

const demand = (holds, problem) => { if (!holds) throw new Error(problem); };
const isFilled = (value) => typeof value === "string" && value.trim() !== "";
const isBlank = (value) => value == null || value === "";
const isTexts = (value) => Array.isArray(value) && value.length > 0 && value.every(isFilled);
const isHttps = (value) => typeof value === "string" && /^https:\/\/./.test(value);

export function isBarcode(value) {
  const digits = String(value);
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return false;
  const sum = [...digits].reverse().slice(1).reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

function checkOrgNumber(number, where) {
  demand(!number || /^\d{6}-\d{4}$/.test(number), `${where}: org_number is written 556000-0000`);
  // The month of a personal number is 01 to 12. A company has at least 20 there.
  demand(!number || Number(number.slice(2, 4)) >= 20, `${where}: org_number is a personal number, leave it out`);
}

// oppen-prislapp.json. Publishing it lets anyone use the prices, as STANDARD describes.
// store: name, url, company, and if wanted org_number, contact and note (what is missing from the prices).
// prices: rows with format and url. A price file for one shop also has shop: { code, name } and if wanted address,
// company and org_number. One for home delivery to an area has area, a name. A file with only some of the products can
// have categories, a list of official codes.
export function storeFile(store, prices) {
  for (const key of ["name", "url", "company"]) demand(isFilled(store[key]), `store: ${key} is missing`);
  demand(isHttps(store.url), "store: url must start with https://");
  checkOrgNumber(store.org_number, "store");
  demand(prices.length, "prices: at least one row is needed");
  const shops = new Map();
  for (const { format, url, shop, area, categories } of prices) {
    demand(isFilled(format) && isHttps(url), "prices: each row needs format and an https url");
    demand(categories == null || isTexts(categories), "prices: categories is a list of codes");
    if (shop == null && area == null) continue;
    demand(format === "price-file", "prices: only a price-file can have shop or area");
    demand(shop == null || area == null, "prices: a row has shop or area, not both");
    demand(area == null || isFilled(area), "prices: area is the name of the area");
    if (shop == null) continue;
    demand(isFilled(shop.code) && isFilled(shop.name), "prices: shop needs code and name, as text");
    demand((shops.get(shop.code) ?? shop.name) === shop.name, `prices: the shop ${shop.code} has two names`);
    shops.set(shop.code, shop.name);
    checkOrgNumber(shop.org_number, "prices");
  }
  const { name, url, company, org_number, contact, note } = store;
  return {
    version: VERSION,
    standard: STANDARD,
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
  demand(p.categories == null || isTexts(p.categories), `${sku}: categories is a list of texts`);
  demand(p.google_category == null || Number.isInteger(p.google_category), `${sku}: google_category is the number in Google's list`);
  const categories = [...(p.categories ?? [])];
  if (p.google_category != null) categories.push({ "@type": "CategoryCode", codeValue: String(p.google_category), inCodeSet: GOOGLE_CATEGORIES });
  const extras = [];
  if (p.deposit != null) extras.push({ "@type": "PropertyValue", propertyID: "pant", value: amount(p.deposit, `${sku}: deposit`), unitText: "SEK" });
  if (p.price_for != null) extras.push({ "@type": "PropertyValue", propertyID: "losvikt", value: true });
  return {
    "@type": "Product",
    sku,
    name: p.name,
    ...(p.gtin != null && { gtin: String(p.gtin) }),
    ...(p.mpn != null && { mpn: String(p.mpn) }),
    ...(p.brand != null && { brand: { "@type": "Brand", name: p.brand } }),
    ...(categories.length > 0 && { category: categories }),
    ...(extras.length > 0 && { additionalProperty: extras }),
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
    license: STANDARD,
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
  if (p.price_for != null) {
    // Sold by weight: every price is for the same quantity, and not for one item.
    const { amount: size = 1, unit } = p.price_for;
    demand(p.pack == null && p.multibuy == null, `${sku}: price_for cannot be used together with pack or multibuy`);
    demand(typeof size === "number" && size > 0, `${sku}: the amount in price_for is a number above zero`);
    demand(["mass", "volume"].includes(UNITS[unit]), `${sku}: the unit in price_for is a weight or a volume, such as KGM`);
    for (const one of all) one.referenceQuantity = quantity(size, unit);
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
