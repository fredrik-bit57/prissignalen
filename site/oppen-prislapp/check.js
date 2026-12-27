// Checks the two kinds of files in the standard. check(text) returns { kind, errors, advice } with texts in Swedish,
// and check(text, "en") in English.
export const VERSION = "1";
export const STANDARD = `https://prissignalen.se/oppen-prislapp/sa-fungerar-det-${VERSION}.html`;
export const FORMATS = ["price-file", "google-products", "google-local-inventory", "product-pages"];
// The fields that the base and the additions have in a row under "prices" and in a price. Services skip a row or a
// price with any other field, because it can be a condition they do not know about. The same list is in the standard.
const ROW_FIELDS = ["format", "url", "shop", "area", "signature", "categories"];
const PRICE_FIELDS = [
  "@type", "@id", "price", "priceCurrency", "validFrom", "validThrough", "valueAddedTaxIncluded", "referenceQuantity",
  "eligibleQuantity", "validForMemberTier", "priceType", "unitCode",
];
// What a price can be for: a kilo, a litre or a metre. Without unitCode it is for one item.
const PRICE_PER = ["KGM", "LTR", "MTR"];

// The suggested categories. A store can use others, and then only gets a tip. Their names are in kategorier.json, and tests/standard.test.js checks that the two agree.
export const CATEGORIES = `
  mat mejeri mjolk yoghurt ost smor agg kott fisk frukt-gront brod pasta ris flingor fardigmat saser skafferi
  godis barnmat dryck kaffe te hygien stad djur elektronik tv horlurar hogtalare mobil smartklocka surfplatta
  lasplatta dator datordelar bildskarm tangentbord datormus skrivare natverk kamera spel laddare kablar
  belysning vitvaror koksapparater dammsugare
`.trim().split(/\s+/);

let english = false;
const say = (inSwedish, inEnglish) => (english ? inEnglish : inSwedish);

const list = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isType = (value, name) => isObject(value) && list(value["@type"]).some((type) => String(type).split("/").pop() === name);
const lastPart = (value) => String(value).split("/").pop();
const unknownFields = (value, known) => Object.keys(value).filter((name) => !known.includes(name));

function isHttps(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

// A time without a time zone could mean two different days, so times need one. A date alone is fine.
function isDate(value) {
  if (!isText(value) || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/.test(value)) return false;
  const day = value.slice(0, 10);
  // JavaScript turns 31 February into 3 March, so the day is compared with what was written.
  return !Number.isNaN(Date.parse(value)) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
}

const isNumber = (value) => (typeof value === "number" || (typeof value === "string" && /^\d+(\.\d+)?$/.test(value))) && Number(value) > 0;
// A price in whole öre. The reader refuses 24.899999, which is what a rounding mistake looks like.
const isPrice = (value) => isNumber(value) && /^\d+(\.\d{1,2}0*)?$/.test(String(value));
const isQuantity = (value) => isObject(value) && isNumber(value.value) && isText(value.unitCode);
const UNITS = ["C62", "GRM", "KGM", "MLT", "CLT", "DLT", "LTR", "MMT", "CMT", "MTR", "MTK"];
const FAMILY = { GRM: "mass", KGM: "mass", MLT: "volume", CLT: "volume", DLT: "volume", LTR: "volume", MMT: "length", CMT: "length", MTR: "length" };
const family = (unit) => FAMILY[unit] ?? unit;

export function isBarcode(value) {
  const digits = String(value);
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return false;
  const sum = [...digits].reverse().slice(1).reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

// An Ed25519 public key as openssl writes it always starts the same way. A private key does not.
const isPublicKey = (value) => isText(value) && /^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/.test(value);

function checkOrgNumber(owner, where, errors) {
  if (owner?.org_number !== undefined && !/^\d{6}-\d{4}$/.test(owner.org_number)) errors.push(say(`${where}"org_number" ska skrivas som 556000-0000.`, `${where}"org_number" is written 556000-0000.`));
  // The month of a personal number is 01 to 12. A company has at least 20 there.
  else if (owner?.org_number !== undefined && Number(owner.org_number.slice(2, 4)) < 20) {
    errors.push(say(`${where}"org_number" är ett personnummer. Ta bort det ur filen.`, `${where}"org_number" is a personal number. Remove it from the file.`));
  }
}

function checkPlace(source, where, errors) {
  const { shop, area } = source;
  if (shop === undefined && area === undefined) return;
  if (source.format !== "price-file") errors.push(say(`${where}: "shop" och "area" används bara för "price-file".`, `${where}: "shop" and "area" are only used for "price-file".`));
  if (shop !== undefined && area !== undefined) errors.push(say(`${where}: välj "shop" eller "area", inte båda.`, `${where}: choose "shop" or "area", not both.`));
  if (shop !== undefined && !(isObject(shop) && isText(shop.code) && isText(shop.name))) errors.push(say(`${where}: "shop" ska ha butikens "code" och "name".`, `${where}: "shop" needs the shop's "code" and "name".`));
  if (shop?.company !== undefined && !isText(shop.company)) errors.push(say(`${where}: "company" ska vara namnet på företaget som driver butiken.`, `${where}: "company" must be the name of the company that runs the shop.`));
  checkOrgNumber(shop, `${where}: `, errors);
  if (area !== undefined && !isText(area)) errors.push(say(`${where}: "area" ska vara namnet på området.`, `${where}: "area" must be the name of the area.`));
}

function repeats(values) {
  const known = values.filter((value) => value !== undefined);
  return [...new Set(known.filter((value, i) => known.indexOf(value) !== i))];
}

// Not a mistake. A code from the list only makes it easier for services to know what the product is.
function ownCategories(names) {
  const some = [...names].slice(0, 5).join(", ");
  return say(`Tips: ${some} finns inte bland de föreslagna kategorierna. Det går bra, men med en av de föreslagna koderna hittar fler tjänster varan.`, `Tip: ${some} is not among the suggested categories. That is fine, but with one of the suggested codes more services can find the product.`);
}

function checkStoreFile(file) {
  const errors = [];
  const advice = [];
  const own = new Set();
  if (file.version !== VERSION) errors.push(say(`"version" ska vara "${VERSION}".`, `"version" must be "${VERSION}".`));
  if (!isObject(file.store) || !isText(file.store.name)) errors.push(say(`"store" ska ha butikens namn i "name".`, `"store" needs the store's name in "name".`));
  if (!isObject(file.store) || !isHttps(file.store.url)) errors.push(say(`"store" ska ha butikens adress i "url", och den ska börja med https://.`, `"store" needs the store's address in "url", and it must start with https://.`));
  if (!isText(file.store?.company)) errors.push(say(`"store" ska ha företaget bakom butiken i "company".`, `"store" needs the company behind the store in "company".`));
  checkOrgNumber(file.store, "", errors);
  if (file.standard !== STANDARD) errors.push(say(`"standard" ska vara ${STANDARD}, så att alla ser vad de får göra med priserna.`, `"standard" must be ${STANDARD}, so that everyone sees what they may do with the prices.`));
  if (!["all", "part"].includes(file.covers)) errors.push(say(`"covers" ska vara "all" eller "part".`, `"covers" must be "all" or "part".`));
  if (file.covers === "part" && !isText(file.note)) errors.push(say(`Skriv i "note" vad som saknas, när "covers" är "part".`, `When "covers" is "part", say in "note" what is missing.`));
  if (!isText(file.contact)) advice.push(say(`Lägg till "contact", så att den som hittar ett fel kan höra av sig.`, `Add "contact", so that anyone who finds a mistake can get in touch.`));
  if (!Array.isArray(file.prices) || !file.prices.length) errors.push(say(`"prices" ska vara en lista som säger var priserna finns.`, `"prices" must be a list that says where the prices are.`));
  // A row that services skip is only a mistake when there is no other row for them to read.
  const isKnown = (source) => isObject(source) && FORMATS.includes(source.format) && !unknownFields(source, ROW_FIELDS).length;
  const skipped = list(file.prices).some(isKnown) ? advice : errors;
  if (Array.isArray(file.prices)) file.prices.forEach((source, i) => {
    const where = say(`"prices", rad ${i + 1}`, `"prices", row ${i + 1}`);
    if (!isObject(source)) return errors.push(say(`${where}: ska ha "format" och "url".`, `${where}: needs "format" and "url".`));
    if (!FORMATS.includes(source.format)) {
      const problem = say(`${where}: "format" är inte något av ${FORMATS.join(", ")}. Tjänster som inte känner till formatet hoppar över raden.`, `${where}: "format" is not one of ${FORMATS.join(", ")}. Services that do not know the format skip the row.`);
      (isText(source.format) ? skipped : errors).push(problem);
    }
    const others = unknownFields(source, ROW_FIELDS);
    if (others.length) skipped.push(say(`${where}: ${others.join(", ")} finns inte i standarden. Tjänster som inte känner till fältet hoppar över raden.`, `${where}: ${others.join(", ")} is not in the standard. Services that do not know the field skip the row.`));
    if (!isHttps(source.url)) errors.push(say(`${where}: "url" ska börja med https://.`, `${where}: "url" must start with https://.`));
    checkPlace(source, where, errors);
    if (source.categories !== undefined) {
      if (!Array.isArray(source.categories) || !source.categories.length || !source.categories.every(isText)) errors.push(say(`${where}: "categories" ska vara en lista med texter.`, `${where}: "categories" must be a list of texts.`));
      else for (const name of source.categories) if (!CATEGORIES.includes(name)) own.add(name);
    }
    if (source.signature === undefined) return;
    if (!isHttps(source.signature)) errors.push(say(`${where}: "signature" ska vara adressen till signaturen och börja med https://.`, `${where}: "signature" must be the address of the signature and start with https://.`));
    if (source.format !== "price-file") errors.push(say(`${where}: bara "price-file" kan signeras.`, `${where}: only "price-file" can be signed.`));
    if (file.signing_keys === undefined) errors.push(say(`${where}: "signature" kräver att nyckeln finns i "signing_keys".`, `${where}: "signature" needs the key to be in "signing_keys".`));
  });
  if (file.signing_keys !== undefined) {
    const keys = file.signing_keys;
    if (!Array.isArray(keys) || !keys.length || !keys.every(isPublicKey)) {
      errors.push(say(`"signing_keys" ska vara en lista med publika Ed25519-nycklar, raden mellan BEGIN och END i publik.pem. Lägg aldrig ut den privata nyckeln.`, `"signing_keys" must be a list of public Ed25519 keys, the line between BEGIN and END in publik.pem. Never publish the private key.`));
    }
    if (!list(file.prices).some((source) => source?.signature !== undefined)) advice.push(say(`"signing_keys" finns, men ingen prisfil har "signature".`, `"signing_keys" is there, but no price file has a "signature".`));
  }
  const sources = list(file.prices).filter(isObject);
  for (const url of repeats(sources.map((source) => source.url))) errors.push(say(`"prices": ${url} finns på flera rader.`, `"prices": ${url} is on more than one row.`));
  // A shop can have several files, one for each category, but only one name.
  const names = new Set(sources.filter((source) => isText(source.shop?.code) && isText(source.shop.name)).map((source) => JSON.stringify([source.shop.code, source.shop.name])));
  for (const code of repeats([...names].map((pair) => JSON.parse(pair)[0]))) errors.push(say(`"prices": butiken ${code} har olika namn på olika rader.`, `"prices": the shop ${code} has different names on different rows.`));
  const formats = sources.map((source) => source.format);
  if (formats.includes("google-local-inventory") && !formats.includes("google-products")) {
    errors.push(say(`"google-local-inventory" har inga varunamn. Lägg till "google-products" också.`, `"google-local-inventory" has no product names. Add "google-products" too.`));
  }
  if (own.size) advice.push(ownCategories(own));
  return { kind: "store", errors, advice };
}

// A price that needs more than one item. "Max 2 per customer" has only maxValue, and is still a price for one.
const isMultibuy = (spec) => isObject(spec.eligibleQuantity) && Number(spec.eligibleQuantity.minValue) > 1;
const isDated = (spec) => spec.validFrom !== undefined || spec.validThrough !== undefined;

// The first and last moment of a price. A date alone means the whole day in Sweden, read here as winter time.
function period(spec) {
  const at = (value, clock) => Date.parse(value.includes("T") ? value : `${value}T${clock}+01:00`);
  return [
    spec.validFrom === undefined ? -Infinity : at(spec.validFrom, "00:00:00"),
    spec.validThrough === undefined ? Infinity : at(spec.validThrough, "23:59:59"),
  ];
}

// One hour is let through, because summer time is not worked out above.
function overlaps(specs) {
  const periods = specs.map(period).sort((a, b) => a[0] - b[0]);
  return periods.some(([from], i) => i > 0 && periods[i - 1][1] - from > 3600000);
}

function checkOpenPrices(specs, now, where, errors, advice) {
  // Services skip a price with a field they do not know, so it is not one that everyone can count on.
  const open = specs.filter((spec) => isObject(spec) && !unknownFields(spec, PRICE_FIELDS).length && !spec.priceType && !spec.validForMemberTier && !isMultibuy(spec));
  if (!open.length) return errors.push(say(`${where}: det saknas ett pris som gäller alla, för en vara.`, `${where}: there is no price that is open to everyone, for a single item.`));
  const undated = open.filter((spec) => !isDated(spec));
  if (undated.length > 1) errors.push(say(`${where}: bara ett pris som gäller alla får sakna datum. Nu finns det ${undated.length}.`, `${where}: only one price that is open to everyone may be without dates. Now there are ${undated.length}.`));
  const dated = open.filter(isDated);
  if (!dated.every((spec) => [spec.validFrom, spec.validThrough].every((value) => value === undefined || isDate(value)))) return;
  if (overlaps(dated)) errors.push(say(`${where}: två priser som gäller alla har datum som krockar.`, `${where}: two prices that are open to everyone have dates that overlap.`));
  const applies = (spec) => period(spec)[0] <= now && now <= period(spec)[1];
  if (!undated.length && !Number.isNaN(now) && !dated.some(applies)) advice.push(say(`${where}: inget pris gäller vid tiden i "dateModified".`, `${where}: no price applies at the time in "dateModified".`));
}

function checkExtras(product, where, errors) {
  for (const extra of list(product.additionalProperty)) {
    if (extra?.propertyID === "pant" && !(isPrice(extra.value) && extra.unitText === "SEK")) {
      errors.push(say(`${where}: "pant" ska ha ett belopp större än noll i "value", och "unitText" ska vara "SEK".`, `${where}: "pant" (deposit) needs an amount greater than zero in "value", and "unitText" must be "SEK".`));
    }
  }
}

const CONDITIONS = ["NewCondition", "UsedCondition", "RefurbishedCondition", "DamagedCondition"];
const PRICE_TYPES = ["StrikethroughPrice", "RegularPrice"];

function checkPrice(spec, where, errors, units, others) {
  for (const name of unknownFields(spec, PRICE_FIELDS)) others.add(name);
  // Fees are also a kind of price in schema.org, with a type of their own.
  if (!isType(spec, "UnitPriceSpecification")) errors.push(say(`${where}: "@type" för ett pris ska vara "UnitPriceSpecification".`, `${where}: "@type" of a price must be "UnitPriceSpecification".`));
  if (spec.unitCode !== undefined && !PRICE_PER.includes(spec.unitCode)) {
    errors.push(say(`${where}: "unitCode" i ett pris ska vara KGM (kilo), LTR (liter) eller MTR (meter). Utelämna fältet när priset gäller ett styck.`, `${where}: "unitCode" in a price must be KGM (kilo), LTR (litre) or MTR (metre). Leave the field out when the price is for one item.`));
  }
  if (spec.valueAddedTaxIncluded !== undefined && spec.valueAddedTaxIncluded !== true) errors.push(say(`${where}: priset ska vara med moms, så "valueAddedTaxIncluded" kan bara vara true.`, `${where}: the price must include VAT, so "valueAddedTaxIncluded" can only be true.`));
  const tier = spec.validForMemberTier;
  if (tier !== undefined && !(isObject(tier) && isText(tier.name) && isText(tier.hasTierRequirement))) {
    errors.push(say(`${where}: "validForMemberTier" ska ha nivåns namn i "name" och vad som krävs i "hasTierRequirement".`, `${where}: "validForMemberTier" needs the name of the level in "name" and what is required in "hasTierRequirement".`));
  }
  if (PRICE_PER.includes(spec.unitCode) && (spec.eligibleQuantity !== undefined || spec.referenceQuantity !== undefined)) {
    errors.push(say(`${where}: ett pris med "unitCode" kan inte ha "eligibleQuantity" eller "referenceQuantity".`, `${where}: a price with "unitCode" cannot have "eligibleQuantity" or "referenceQuantity".`));
  }
  if (!isPrice(spec.price)) {
    errors.push(say(`${where}: "price" ska vara ett tal större än noll, med punkt som decimaltecken och högst två decimaler.`, `${where}: "price" must be a number greater than zero, with a point as the decimal separator and at most two decimals.`));
  }
  if (spec.priceCurrency !== "SEK") errors.push(say(`${where}: "priceCurrency" ska vara "SEK".`, `${where}: "priceCurrency" must be "SEK".`));
  for (const field of ["validFrom", "validThrough"]) {
    if (spec[field] !== undefined && !isDate(spec[field])) errors.push(say(`${where}: "${field}" ska vara ett datum, eller en tid med tidszon.`, `${where}: "${field}" must be a date, or a time with a time zone.`));
  }
  if (isDate(spec.validFrom) && isDate(spec.validThrough) && period(spec)[0] > period(spec)[1]) {
    errors.push(say(`${where}: priset slutar gälla innan det börjar.`, `${where}: the price ends before it starts.`));
  }
  const limit = spec.eligibleQuantity;
  if (limit !== undefined) {
    const parts = isObject(limit) ? ["minValue", "maxValue"].filter((name) => limit[name] !== undefined) : [];
    if (!parts.length || !parts.every((name) => isNumber(limit[name]))) errors.push(say(`${where}: "eligibleQuantity" ska ha ett antal i "minValue" eller "maxValue".`, `${where}: "eligibleQuantity" needs a number in "minValue" or "maxValue".`));
    else if (![limit, isMultibuy(spec) ? spec.referenceQuantity : undefined].every((given) => (given?.unitCode ?? "C62") === "C62")) errors.push(say(`${where}: antalen i "eligibleQuantity" och "referenceQuantity" ska vara i styck, med "unitCode" "C62".`, `${where}: the numbers in "eligibleQuantity" and "referenceQuantity" must be in pieces, with "unitCode" "C62".`));
  }
  const quantity = spec.referenceQuantity;
  if (quantity === undefined) {
    if (isMultibuy(spec)) errors.push(say(`${where}: ett pris som kräver flera varor ska ha "referenceQuantity", som säger hur många varor "price" gäller för.`, `${where}: a price that requires several items needs "referenceQuantity", which says how many items "price" is for.`));
    return;
  }
  if (!isQuantity(quantity)) return errors.push(say(`${where}: "referenceQuantity" ska ha "value" och "unitCode".`, `${where}: "referenceQuantity" needs "value" and "unitCode".`));
  units.add(quantity.unitCode);
  const per = quantity.valueReference;
  if (per === undefined) return;
  if (!isQuantity(per)) return errors.push(say(`${where}: "valueReference" ska ha "value" och "unitCode".`, `${where}: "valueReference" needs "value" and "unitCode".`));
  units.add(per.unitCode);
  if (family(quantity.unitCode) !== family(per.unitCode)) {
    errors.push(say(`${where}: jämförpriset går inte att räkna ut, för ${quantity.unitCode} och ${per.unitCode} mäter olika saker.`, `${where}: the unit price cannot be worked out, because ${quantity.unitCode} and ${per.unitCode} measure different things.`));
  }
}

function checkPriceFile(file) {
  const errors = [];
  const advice = [];
  if (!/^https?:\/\/schema\.org\/?$/.test(file["@context"])) errors.push(say(`"@context" ska vara "https://schema.org".`, `"@context" must be "https://schema.org".`));
  if (file.license !== STANDARD) errors.push(say(`"license" ska vara ${STANDARD}.`, `"license" must be ${STANDARD}.`));
  if (!isDate(file.dateModified) || !file.dateModified.includes("T")) errors.push(say(`"dateModified" ska vara tiden då priserna gällde, med tidszon.`, `"dateModified" must be the time when the prices were right, with a time zone.`));
  const products = list(file.dataFeedElement);
  if (!products.length) errors.push(say(`"dataFeedElement" ska vara en lista med varor.`, `"dataFeedElement" must be a list of products.`));
  let withoutBarcode = 0;
  const units = new Set();
  const others = new Set();
  const own = new Set();
  const skus = new Set();
  const repeated = new Set();
  products.forEach((product, i) => {
    const where = isText(product?.name) ? `"${product.name}"` : say(`Vara ${i + 1}`, `Product ${i + 1}`);
    if (!isType(product, "Product")) return errors.push(say(`${where}: "@type" ska vara "Product".`, `${where}: "@type" must be "Product".`));
    if (!isText(product.name)) errors.push(say(`${where}: "name" saknas.`, `${where}: "name" is missing.`));
    if (!isText(product.sku)) errors.push(say(`${where}: "sku", ert eget artikelnummer, saknas.`, `${where}: "sku", your own article number, is missing.`));
    else if (skus.has(product.sku)) repeated.add(product.sku);
    else skus.add(product.sku);
    const loose = list(product.offers).some((offer) => list(offer?.priceSpecification).some((spec) => ["KGM", "LTR", "MTR"].includes(spec?.unitCode)));
    // What is weighed in the shop has no barcode that is the same everywhere.
    if (product.gtin === undefined) withoutBarcode += loose ? 0 : 1;
    else if (!isBarcode(product.gtin)) errors.push(say(`${where}: "gtin" är inte en giltig streckkod.`, `${where}: "gtin" is not a valid barcode.`));
    checkExtras(product, where, errors);
    for (const category of list(product.category)) {
      if (isText(category)) { if (!CATEGORIES.includes(category)) own.add(category); }
      else if (!isObject(category) || !isText(String(category.codeValue ?? "")) || !isHttps(category.inCodeSet)) {
        errors.push(say(`${where}: "category" ska vara en text, eller en "CategoryCode" med "codeValue" och "inCodeSet".`, `${where}: "category" must be a text, or a "CategoryCode" with "codeValue" and "inCodeSet".`));
      }
    }
    const offers = list(product.offers);
    if (!offers.length) errors.push(say(`${where}: "offers" saknas.`, `${where}: "offers" is missing.`));
    if (offers.length > 1) errors.push(say(`${where}: en vara ska ha ett enda erbjudande i "offers". Varianter och begagnade varor är egna varor.`, `${where}: a product must have a single offer in "offers". Variants and used products are products of their own.`));
    offers.forEach((offer, j) => {
      const here = offers.length > 1 ? say(`${where}, erbjudande ${j + 1}`, `${where}, offer ${j + 1}`) : where;
      if (!isType(offer, "Offer")) return errors.push(say(`${here}: "@type" ska vara "Offer".`, `${here}: "@type" must be "Offer".`));
      if (!isHttps(offer.url)) errors.push(say(`${here}: "url" till varans sida ska finnas och börja med https://.`, `${here}: "url" to the product's page is required and must start with https://.`));
      if (offer.itemCondition !== undefined && !CONDITIONS.includes(lastPart(offer.itemCondition))) {
        errors.push(say(`${here}: "itemCondition" ska vara https://schema.org/ följt av något av ${CONDITIONS.join(", ")}.`, `${here}: "itemCondition" must be https://schema.org/ followed by one of ${CONDITIONS.join(", ")}.`));
      }
      const specs = list(offer.priceSpecification);
      if (!specs.length) return errors.push(say(`${here}: "priceSpecification" saknas.`, `${here}: "priceSpecification" is missing.`));
      for (const spec of specs) {
        if (!isObject(spec)) errors.push(say(`${here}: varje pris i "priceSpecification" ska vara ett objekt.`, `${here}: each price in "priceSpecification" must be an object.`));
        else checkPrice(spec, here, errors, units, others);
      }
      checkOpenPrices(specs, Date.parse(file.dateModified), here, errors, advice);
      if (new Set(specs.filter(isObject).map((spec) => spec.unitCode ?? "C62")).size > 1) {
        errors.push(say(`${here}: alla priser ska ha samma "unitCode".`, `${here}: all prices must have the same "unitCode".`));
      }
      const types = specs.filter((spec) => spec?.priceType).map((spec) => lastPart(spec.priceType));
      if (types.some((type) => !PRICE_TYPES.includes(type))) errors.push(say(`${here}: "priceType" ska vara "https://schema.org/StrikethroughPrice" för tidigare pris eller "https://schema.org/RegularPrice" för ordinarie pris.`, `${here}: "priceType" must be "https://schema.org/StrikethroughPrice" for an earlier price or "https://schema.org/RegularPrice" for a regular price.`));
    });
  });
  const unknown = [...units].filter((unit) => !UNITS.includes(unit));
  if (unknown.length) advice.push(say(`Kontrollera "unitCode": ${unknown.join(", ")}. Vanliga koder är KGM, GRM, LTR, MLT, MTR och C62 (styck).`, `Check "unitCode": ${unknown.join(", ")}. Common codes are KGM, GRM, LTR, MLT, MTR and C62 (pieces).`));
  if (others.size) advice.push(say(`${[...others].slice(0, 5).join(", ")} i ett pris finns inte i standarden. Tjänster som inte känner till fältet hoppar över priset.`, `${[...others].slice(0, 5).join(", ")} in a price is not in the standard. Services that do not know the field skip the price.`));
  if (own.size) advice.push(ownCategories(own));
  if (repeated.size) errors.push(say(`Samma "sku" finns på flera varor: ${[...repeated].slice(0, 5).join(", ")}.`, `Several products have the same "sku": ${[...repeated].slice(0, 5).join(", ")}.`));
  if (withoutBarcode) advice.push(say(`${withoutBarcode} av ${products.length} varor saknar "gtin". Med streckkod går varan att jämföra säkert.`, `${withoutBarcode} of ${products.length} products have no "gtin". With a barcode, the product can be compared reliably.`));
  return { kind: "prices", errors, advice };
}

export function check(text, language = "sv") {
  english = language === "en";
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return { kind: null, errors: [say("Texten är inte giltig JSON. Leta efter ett kommatecken eller citattecken som saknas eller är för mycket.", `The text is not valid JSON. Look for a missing or extra comma or quotation mark.`)], advice: [] };
  }
  if (isType(file, "DataFeed")) return checkPriceFile(file);
  if (isObject(file)) return checkStoreFile(file);
  return { kind: null, errors: [say("Filen ska börja med { och sluta med }.", `The file must start with { and end with }.`)], advice: [] };
}
