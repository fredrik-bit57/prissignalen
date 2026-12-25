// Checks the two kinds of files in the standard. Returns { kind, errors, advice }, all texts in Swedish.
export const VERSION = "0.1";
export const TERMS = `https://prissignalen.se/oppen-prislapp/villkor-${VERSION}.html`;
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

function checkPermission(file) {
  const errors = [];
  const advice = [];
  if (file.version !== VERSION) errors.push(`"version" ska vara "${VERSION}".`);
  if (!isObject(file.store) || !isText(file.store.name)) errors.push(`"store" ska ha butikens namn i "name".`);
  if (!isObject(file.store) || !isHttps(file.store.url)) errors.push(`"store" ska ha butikens adress i "url", och den ska börja med https://.`);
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
  const formats = list(file.prices).map((source) => source?.format);
  if (formats.includes("google-local-inventory") && !formats.includes("google-products")) {
    errors.push(`"google-local-inventory" har inga varunamn. Lägg till "google-products" också.`);
  }
  return { kind: "permission", errors, advice };
}

function checkPrice(spec, where, errors, units) {
  if (!isNumber(spec.price)) {
    errors.push(`${where}: "price" ska vara ett tal större än noll, med punkt som decimaltecken.`);
  }
  if (spec.priceCurrency !== "SEK") errors.push(`${where}: "priceCurrency" ska vara "SEK".`);
  for (const field of ["validFrom", "validThrough"]) {
    if (spec[field] !== undefined && !isDate(spec[field])) errors.push(`${where}: "${field}" ska vara ett datum, eller en tid med tidszon.`);
  }
  if (isDate(spec.validFrom) && isDate(spec.validThrough) && Date.parse(spec.validFrom) > Date.parse(spec.validThrough)) {
    errors.push(`${where}: priset slutar gälla innan det börjar.`);
  }
  const quantity = spec.referenceQuantity;
  if (quantity === undefined) {
    if (spec.eligibleQuantity !== undefined) errors.push(`${where}: ett pris med "eligibleQuantity" ska ha "referenceQuantity", som säger hur många varor "price" gäller för.`);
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
    const offers = list(product.offers);
    if (!offers.length) errors.push(`${where}: "offers" saknas.`);
    offers.forEach((offer, j) => {
      const here = offers.length > 1 ? `${where}, erbjudande ${j + 1}` : where;
      if (!isType(offer, "Offer")) return errors.push(`${here}: "@type" ska vara "Offer".`);
      if (!isHttps(offer.url)) errors.push(`${here}: "url" till varans sida ska finnas och börja med https://.`);
      const specs = list(offer.priceSpecification);
      if (!specs.length) return errors.push(`${here}: "priceSpecification" saknas.`);
      for (const spec of specs) {
        if (!isObject(spec)) errors.push(`${here}: varje pris i "priceSpecification" ska vara ett objekt.`);
        else checkPrice(spec, here, errors, units);
      }
      const open = specs.filter((spec) => isObject(spec) && !spec.priceType && !spec.validForMemberTier && !spec.eligibleQuantity);
      if (open.length !== 1) {
        errors.push(`${here}: det ska finnas exakt ett pris som gäller alla, för en vara. Nu finns det ${open.length}.`);
      }
      const types = specs.filter((spec) => spec?.priceType).map((spec) => lastPart(spec.priceType));
      if (types.some((type) => type !== "StrikethroughPrice")) errors.push(`${here}: "priceType" används bara för ordinarie pris, som "https://schema.org/StrikethroughPrice".`);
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
