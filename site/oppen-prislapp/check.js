// Checks the two kinds of files in the standard. Returns { kind, errors, advice }, all texts in Swedish.
export const VERSION = "0.4";
export const TERMS = `https://prissignalen.se/oppen-prislapp/manifest-${VERSION}.html`;
export const FORMATS = ["product-pages", "price-file", "google-products", "google-local-inventory"];

const list = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isType = (value, name) => isObject(value) && list(value["@type"]).some((type) => String(type).split("/").pop() === name);
const lastPart = (value) => String(value).split("/").pop();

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
  if (owner?.org_number !== undefined && !/^\d{6}-\d{4}$/.test(owner.org_number)) errors.push(`${where}"org_number" ska skrivas som 556000-0000.`);
}

function checkPlace(source, where, errors) {
  const { shop, area } = source;
  if (shop === undefined && area === undefined) return;
  if (source.format !== "price-file") errors.push(`${where}: "shop" och "area" används bara för "price-file".`);
  if (shop !== undefined && area !== undefined) errors.push(`${where}: välj "shop" eller "area", inte båda.`);
  if (shop !== undefined && !(isObject(shop) && isText(shop.code) && isText(shop.name))) errors.push(`${where}: "shop" ska ha butikens "code" och "name".`);
  if (shop?.company !== undefined && !isText(shop.company)) errors.push(`${where}: "company" ska vara namnet på företaget som driver butiken.`);
  checkOrgNumber(shop, `${where}: `, errors);
  if (area !== undefined && !isText(area)) errors.push(`${where}: "area" ska vara namnet på området.`);
}

function repeats(values) {
  const known = values.filter((value) => value !== undefined);
  return [...new Set(known.filter((value, i) => known.indexOf(value) !== i))];
}

function checkPermission(file) {
  const errors = [];
  const advice = [];
  if (file.version !== VERSION) errors.push(`"version" ska vara "${VERSION}".`);
  if (!isObject(file.store) || !isText(file.store.name)) errors.push(`"store" ska ha butikens namn i "name".`);
  if (!isObject(file.store) || !isHttps(file.store.url)) errors.push(`"store" ska ha butikens adress i "url", och den ska börja med https://.`);
  if (!isText(file.store?.company)) errors.push(`"store" ska ha företaget som säger ja i "company".`);
  checkOrgNumber(file.store, "", errors);
  if (file.terms !== TERMS) errors.push(`"terms" ska vara ${TERMS}. Utan den ger filen inget tillstånd.`);
  if (!["all", "part"].includes(file.covers)) errors.push(`"covers" ska vara "all" eller "part".`);
  if (file.covers === "part" && !isText(file.note)) errors.push(`Skriv i "note" vad som saknas, när "covers" är "part".`);
  if (!isText(file.contact)) advice.push(`Lägg till "contact", så att den som hittar ett fel kan höra av sig.`);
  if (!Array.isArray(file.prices) || !file.prices.length) errors.push(`"prices" ska vara en lista som säger var priserna finns.`);
  else file.prices.forEach((source, i) => {
    const where = `"prices", rad ${i + 1}`;
    if (!isObject(source)) return errors.push(`${where}: ska ha "format" och "url".`);
    if (!FORMATS.includes(source.format)) errors.push(`${where}: "format" ska vara något av ${FORMATS.join(", ")}.`);
    if (!isHttps(source.url)) errors.push(`${where}: "url" ska börja med https://.`);
    checkPlace(source, where, errors);
    if (source.signature === undefined) return;
    if (!isHttps(source.signature)) errors.push(`${where}: "signature" ska vara adressen till signaturen och börja med https://.`);
    if (source.format !== "price-file") errors.push(`${where}: bara "price-file" kan signeras.`);
    if (file.signing_keys === undefined) errors.push(`${where}: "signature" kräver att nyckeln finns i "signing_keys".`);
  });
  if (file.signing_keys !== undefined) {
    const keys = file.signing_keys;
    if (!Array.isArray(keys) || !keys.length || !keys.every(isPublicKey)) {
      errors.push(`"signing_keys" ska vara en lista med publika Ed25519-nycklar, raden mellan BEGIN och END i publik.pem. Lägg aldrig ut den privata nyckeln.`);
    }
    if (!list(file.prices).some((source) => source?.signature !== undefined)) advice.push(`"signing_keys" finns, men ingen prisfil har "signature".`);
  }
  const sources = list(file.prices).filter(isObject);
  for (const url of repeats(sources.map((source) => source.url))) errors.push(`"prices": ${url} finns på flera rader.`);
  for (const code of repeats(sources.map((source) => source.shop?.code))) errors.push(`"prices": butiken ${code} finns på flera rader.`);
  const formats = sources.map((source) => source.format);
  if (formats.includes("google-local-inventory") && !formats.includes("google-products")) {
    errors.push(`"google-local-inventory" har inga varunamn. Lägg till "google-products" också.`);
  }
  return { kind: "permission", errors, advice };
}

// A price that needs more than one item. "Max 2 per customer" has only maxValue, and is still a price for one.
const isMultibuy = (spec) => isObject(spec.eligibleQuantity) && Number(spec.eligibleQuantity.minValue ?? spec.eligibleQuantity.value) > 1;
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
  const open = specs.filter((spec) => isObject(spec) && !spec.priceType && !spec.validForMemberTier && !isMultibuy(spec));
  if (!open.length) return errors.push(`${where}: det saknas ett pris som gäller alla, för en vara.`);
  const undated = open.filter((spec) => !isDated(spec));
  if (undated.length > 1) errors.push(`${where}: bara ett pris som gäller alla får sakna datum. Nu finns det ${undated.length}.`);
  const dated = open.filter(isDated);
  if (!dated.every((spec) => [spec.validFrom, spec.validThrough].every((value) => value === undefined || isDate(value)))) return;
  if (overlaps(dated)) errors.push(`${where}: två priser som gäller alla har datum som krockar.`);
  const applies = (spec) => period(spec)[0] <= now && now <= period(spec)[1];
  if (!undated.length && !Number.isNaN(now) && !dated.some(applies)) advice.push(`${where}: inget pris gäller vid tiden i "dateModified".`);
}

function checkExtras(product, where, errors) {
  for (const extra of list(product.additionalProperty)) {
    if (extra?.propertyID === "pant" && !(isNumber(extra.value) && extra.unitText === "SEK")) {
      errors.push(`${where}: "pant" ska ha ett belopp större än noll i "value", och "unitText" ska vara "SEK".`);
    }
    if (extra?.propertyID === "losvikt" && extra.value !== true) errors.push(`${where}: "losvikt" ska ha "value": true, annars lämnas den bort.`);
  }
}

const CONDITIONS = ["NewCondition", "UsedCondition", "RefurbishedCondition", "DamagedCondition"];
const PRICE_TYPES = ["StrikethroughPrice", "RegularPrice"];

function checkPrice(spec, where, errors, units) {
  if (!isNumber(spec.price)) {
    errors.push(`${where}: "price" ska vara ett tal större än noll, med punkt som decimaltecken.`);
  }
  if (spec.priceCurrency !== "SEK") errors.push(`${where}: "priceCurrency" ska vara "SEK".`);
  for (const field of ["validFrom", "validThrough"]) {
    if (spec[field] !== undefined && !isDate(spec[field])) errors.push(`${where}: "${field}" ska vara ett datum, eller en tid med tidszon.`);
  }
  if (isDate(spec.validFrom) && isDate(spec.validThrough) && period(spec)[0] > period(spec)[1]) {
    errors.push(`${where}: priset slutar gälla innan det börjar.`);
  }
  const limit = spec.eligibleQuantity;
  if (limit !== undefined) {
    const parts = isObject(limit) ? ["value", "minValue", "maxValue"].filter((name) => limit[name] !== undefined) : [];
    if (!parts.length || !parts.every((name) => isNumber(limit[name]))) errors.push(`${where}: "eligibleQuantity" ska ha ett antal i "minValue" eller "maxValue".`);
  }
  const quantity = spec.referenceQuantity;
  if (quantity === undefined) {
    if (isMultibuy(spec)) errors.push(`${where}: ett pris som kräver flera varor ska ha "referenceQuantity", som säger hur många varor "price" gäller för.`);
    return;
  }
  if (!isQuantity(quantity)) return errors.push(`${where}: "referenceQuantity" ska ha "value" och "unitCode".`);
  units.add(quantity.unitCode);
  const per = quantity.valueReference;
  if (per === undefined) return;
  if (!isQuantity(per)) return errors.push(`${where}: "valueReference" ska ha "value" och "unitCode".`);
  units.add(per.unitCode);
  if (family(quantity.unitCode) !== family(per.unitCode)) {
    errors.push(`${where}: jämförpriset går inte att räkna ut, för ${quantity.unitCode} och ${per.unitCode} mäter olika saker.`);
  }
}

function checkPriceFile(file) {
  const errors = [];
  const advice = [];
  if (!/^https?:\/\/schema\.org\/?$/.test(file["@context"])) errors.push(`"@context" ska vara "https://schema.org".`);
  if (file.license !== TERMS) errors.push(`"license" ska vara ${TERMS}.`);
  if (!isDate(file.dateModified) || !file.dateModified.includes("T")) errors.push(`"dateModified" ska vara tiden då priserna gällde, med tidszon.`);
  const products = list(file.dataFeedElement);
  if (!products.length) errors.push(`"dataFeedElement" ska vara en lista med varor.`);
  let withoutBarcode = 0;
  const units = new Set();
  const skus = new Set();
  const repeated = new Set();
  products.forEach((product, i) => {
    const where = isText(product?.name) ? `"${product.name}"` : `Vara ${i + 1}`;
    if (!isType(product, "Product")) return errors.push(`${where}: "@type" ska vara "Product".`);
    if (!isText(product.name)) errors.push(`${where}: "name" saknas.`);
    if (!isText(product.sku)) errors.push(`${where}: "sku", ert eget artikelnummer, saknas.`);
    else if (skus.has(product.sku)) repeated.add(product.sku);
    else skus.add(product.sku);
    if (product.gtin === undefined) withoutBarcode += 1;
    else if (!isBarcode(product.gtin)) errors.push(`${where}: "gtin" är inte en giltig streckkod.`);
    checkExtras(product, where, errors);
    const loose = list(product.additionalProperty).some((extra) => extra?.propertyID === "losvikt");
    const offers = list(product.offers);
    if (!offers.length) errors.push(`${where}: "offers" saknas.`);
    offers.forEach((offer, j) => {
      const here = offers.length > 1 ? `${where}, erbjudande ${j + 1}` : where;
      if (!isType(offer, "Offer")) return errors.push(`${here}: "@type" ska vara "Offer".`);
      if (!isHttps(offer.url)) errors.push(`${here}: "url" till varans sida ska finnas och börja med https://.`);
      if (offer.itemCondition !== undefined && !CONDITIONS.includes(lastPart(offer.itemCondition))) {
        errors.push(`${here}: "itemCondition" ska vara https://schema.org/ följt av något av ${CONDITIONS.join(", ")}.`);
      }
      const specs = list(offer.priceSpecification);
      if (!specs.length) return errors.push(`${here}: "priceSpecification" saknas.`);
      for (const spec of specs) {
        if (!isObject(spec)) errors.push(`${here}: varje pris i "priceSpecification" ska vara ett objekt.`);
        else checkPrice(spec, here, errors, units);
      }
      checkOpenPrices(specs, Date.parse(file.dateModified), here, errors, advice);
      if (loose && specs.some((spec) => isObject(spec) && spec.referenceQuantity === undefined)) {
        errors.push(`${here}: lösvikt ska ha mängden som priset gäller i "referenceQuantity", till exempel 1 KGM.`);
      }
      const types = specs.filter((spec) => spec?.priceType).map((spec) => lastPart(spec.priceType));
      if (types.some((type) => !PRICE_TYPES.includes(type))) errors.push(`${here}: "priceType" ska vara "https://schema.org/StrikethroughPrice" för tidigare pris eller "https://schema.org/RegularPrice" för ordinarie pris.`);
    });
  });
  const unknown = [...units].filter((unit) => !UNITS.includes(unit));
  if (unknown.length) advice.push(`Kontrollera "unitCode": ${unknown.join(", ")}. Vanliga koder är KGM, GRM, LTR, MLT, MTR och C62 (styck).`);
  if (repeated.size) advice.push(`Samma "sku" finns på flera varor: ${[...repeated].slice(0, 5).join(", ")}.`);
  if (withoutBarcode) advice.push(`${withoutBarcode} av ${products.length} varor saknar "gtin". Med streckkod går varan att jämföra säkert.`);
  return { kind: "prices", errors, advice };
}

export function check(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return { kind: null, errors: ["Texten är inte giltig JSON. Leta efter ett kommatecken eller citattecken som saknas eller är för mycket."], advice: [] };
  }
  if (isType(file, "DataFeed")) return checkPriceFile(file);
  if (isObject(file)) return checkPermission(file);
  return { kind: null, errors: ["Filen ska börja med { och sluta med }."], advice: [] };
}
