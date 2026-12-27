import assert from "node:assert/strict";
import { createPublicKey } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { check, isBarcode } from "../site/oppen-prislapp/check.js";

const read = (name) => readFileSync(new URL(`../site/oppen-prislapp/${name}`, import.meta.url), "utf8");
const ADDITIONS = readdirSync(new URL("../site/oppen-prislapp/utokningar/", import.meta.url));
const pages = ["index.html", ...ADDITIONS.map((name) => `utokningar/${name}`)].map(read).join("");
const example = (id) => pages.match(new RegExp(`<code id="${id}">([^]*?)</code>`))[1];
const storeFile = (change) => JSON.stringify({ ...JSON.parse(example("example-store")), ...change });
const prices = (change) => {
  const file = JSON.parse(example("example-prices"));
  change(file.dataFeedElement[0], file);
  return JSON.stringify(file);
};
const oneError = (text, expected) => {
  const { errors } = check(text);
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.match(errors[0], expected);
};

test("the examples on the page follow the standard", () => {
  assert.deepEqual(check(example("example-store")), { kind: "store", errors: [], advice: [] });
  assert.deepEqual(check(example("example-base")), { kind: "prices", errors: [], advice: [] });
  assert.deepEqual(check(example("example-prices")), { kind: "prices", errors: [], advice: [] });
});

test("the file of a store must link to the standard and say where the prices are", () => {
  oneError(storeFile({ standard: undefined }), /"standard"/);
  oneError(storeFile({ prices: [] }), /prices/);
  oneError(storeFile({ prices: [{ format: "csv", url: "https://a.example/p" }] }), /format/);
  oneError(storeFile({ prices: [null] }), /rad 1/);
  oneError(storeFile({ covers: "part" }), /note/);
  oneError(storeFile({ prices: [{ format: "google-local-inventory", url: "https://a.example/p" }] }), /google-products/);
});

test("signing is optional, and needs a public key and a price file", () => {
  const signed = example("example-signed");
  const change = (edit) => { const file = JSON.parse(signed); edit(file); return JSON.stringify(file); };
  assert.deepEqual(check(signed), { kind: "store", errors: [], advice: [] });
  const [key] = JSON.parse(signed).signing_keys;
  assert.equal(createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }).asymmetricKeyType, "ed25519");
  oneError(change((file) => { delete file.signing_keys; }), /signing_keys/);
  oneError(change((file) => { file.signing_keys = ["MC4CAQAwBQYDK2VwBCIEIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"]; }), /privata/);
  oneError(change((file) => { file.prices[0].format = "google-products"; }), /bara "price-file"/);
  oneError(change((file) => { file.prices[0].signature = "priser.json.sig"; }), /https/);
  assert.equal(check(change((file) => { delete file.prices[0].signature; })).advice.length, 1);
});

const openPrice = (change) => ({ "@type": "UnitPriceSpecification", price: 20, priceCurrency: "SEK", ...change });
const MEMBER = { name: "Medlem", hasTierRequirement: "Gratis" };
const withPrice = (change) => prices((p) => p.offers[0].priceSpecification.push(openPrice(change)));

test("every offer has a price that is open to everyone, and it is clear which one applies", () => {
  oneError(prices((p) => p.offers[0].priceSpecification.shift()), /saknas ett pris som gäller alla/);
  oneError(withPrice({}), /finns det 2/);
  assert.deepEqual(check(withPrice({ price: 29.9, priceType: "https://schema.org/StrikethroughPrice" })).errors, []);
  assert.deepEqual(check(withPrice({ price: 29.9, priceType: "https://schema.org/RegularPrice" })).errors, []);
  oneError(withPrice({ priceType: "https://schema.org/ListPrice" }), /RegularPrice/);
});

test("coming campaigns can be published ahead, but not collide", () => {
  const two = (from) => prices((p) => p.offers[0].priceSpecification.push(
    openPrice({ validFrom: "2027-01-04", validThrough: "2027-01-10" }), openPrice({ price: 18, validFrom: from, validThrough: "2027-01-17" })));
  assert.deepEqual(check(two("2027-01-11")).errors, []);
  oneError(two("2027-01-10"), /krockar/);
  assert.deepEqual(check(withPrice({ validFrom: "2027-01-04", validThrough: "2027-01-04" })).errors, []);
  const onlyLater = prices((p) => Object.assign(p.offers[0].priceSpecification[0], { validFrom: "2027-02-01" }));
  assert.match(check(onlyLater).advice[0], /inget pris gäller/);
});

test("a limit per customer is not a multibuy", () => {
  const limit = (eligibleQuantity) => withPrice({ validFrom: "2027-01-04", validThrough: "2027-01-10", eligibleQuantity });
  assert.deepEqual(check(limit({ maxValue: 2, unitCode: "C62" })).errors, []);
  oneError(limit({ minValue: 3, unitCode: "C62" }), /hur många varor/);
  oneError(limit({}), /minValue/);
});

test("deposit, loose weight and condition are checked", () => {
  const extra = (value) => prices((p) => { p.additionalProperty = value; });
  oneError(extra({ propertyID: "pant", value: "två", unitText: "SEK" }), /pant/);
  assert.deepEqual(check(prices((p) => {
    p.offers[0].priceSpecification = [openPrice({ unitCode: "KGM" })];
  })).errors, []);
  oneError(withPrice({ unitCode: "KGM", validForMemberTier: MEMBER }), /samma "unitCode"/);
  oneError(prices((p) => { p.offers[0].priceSpecification = [openPrice({ unitCode: "GRM" })]; }), /KGM/);
  oneError(prices((p) => { p.offers[0].itemCondition = "begagnad"; }), /UsedCondition/);
  assert.deepEqual(check(prices((p) => { p.offers[0].itemCondition = "https://schema.org/UsedCondition"; })).errors, []);
});

test("shops and delivery areas can have their own files", () => {
  const shops = JSON.parse(`{${example("example-shops")}}`).prices;
  assert.deepEqual(check(storeFile({ prices: shops })), { kind: "store", errors: [], advice: [] });
  oneError(storeFile({ prices: [{ ...shops[1], area: "Lund" }] }), /inte båda/);
  oneError(storeFile({ prices: [{ ...shops[1], shop: { code: "017" } }] }), /"name"/);
  oneError(storeFile({ prices: [shops[0], shops[0]] }), /flera rader/);
  oneError(storeFile({ prices: [shops[1], { ...shops[1], url: "https://a.example/2", shop: { ...shops[1].shop, name: "Butiken Malmö" } }] }), /017/);
  assert.deepEqual(check(storeFile({ prices: [shops[1], { ...shops[1], url: "https://a.example/2" }] })).errors, []);
  oneError(storeFile({ prices: [{ ...shops[1], format: "product-pages" }] }), /bara för "price-file"/);
});

test("a shop in a chain can have its own company", () => {
  const shop = { code: "017", name: "Butiken Lund" };
  const row = (change) => storeFile({ prices: [{ format: "price-file", url: "https://a.example/017.json", shop: { ...shop, ...change } }] });
  assert.deepEqual(check(row({})).errors, []);
  assert.deepEqual(check(row({ company: "Lunds Exempelhandel AB", org_number: "559999-9999" })).errors, []);
  oneError(row({ company: "" }), /company/);
  oneError(row({ org_number: "559999" }), /rad 1.*org_number/);
});

test("the company behind the store is named", () => {
  const { store } = JSON.parse(example("example-store"));
  oneError(storeFile({ store: { ...store, company: undefined } }), /company/);
  oneError(storeFile({ store: { ...store, org_number: "5599999999" } }), /org_number/);
  oneError(storeFile({ store: { ...store, org_number: "850101-1234" } }), /personnummer/);
  assert.deepEqual(check(storeFile({ store: { ...store, org_number: undefined } })).errors, []);
});

test("prices, dates and barcodes are checked", () => {
  oneError(prices((p) => { p.offers[0].priceSpecification[0].price = "24,90"; }), /decimaltecken/);
  oneError(prices((p) => { p.offers[0].priceSpecification[0].price = 0; }), /större än noll/);
  oneError(prices((p) => { p.offers[0].priceSpecification[1].validThrough = "2026-12-01"; }), /slutar gälla innan/);
  oneError(prices((p, file) => { file.dateModified = "2026-12-28T06:00:00"; }), /tidszon/);
  oneError(prices((p) => { p.gtin = "7312345678900"; }), /streckkod/);
  assert.equal(isBarcode("4006381333931"), true);
});

test("the standard must be the published page", () => {
  oneError(storeFile({ standard: "https://a.example/villkor" }), /sa-fungerar-det-1\.html/);
  oneError(prices((p, file) => { file.license = "https://a.example/villkor"; }), /sa-fungerar-det-1\.html/);
  assert.ok(read("sa-fungerar-det-1.html").includes("Vem som helst får hämta, spara, jämföra och dela priserna"));
});

test("quantities can be used to work out a price", () => {
  const spec = (i, edit) => prices((p) => edit(p.offers[0].priceSpecification[i]));
  oneError(spec(2, (s) => { delete s.referenceQuantity; }), /hur många varor/);
  oneError(spec(0, (s) => { s.referenceQuantity.valueReference.unitCode = "KGM"; }), /mäter olika saker/);
  oneError(spec(0, (s) => { s.referenceQuantity.valueReference = {}; }), /valueReference/);
  assert.match(check(spec(2, (s) => { s.referenceQuantity.unitCode = "st"; })).advice[0], /unitCode": st/);
  assert.deepEqual(check(spec(0, (s) => { s.referenceQuantity = { value: 500, unitCode: "MLT", valueReference: { value: 1, unitCode: "LTR" } }; })).errors, []);
});

test("a field or format that is not in the standard gives advice, because services skip the price or the row", () => {
  const priced = check(withPrice({ price: 15, validForMemberTier: MEMBER, studentOnly: true }));
  assert.deepEqual(priced.errors, []);
  assert.match(priced.advice[0], /studentOnly.*hoppar över priset/);
  const row = { format: "price-file", url: "https://a.example/p" };
  const { errors, advice } = check(storeFile({ prices: [row, { format: "parquet", url: "https://a.example/q" }, { ...row, url: "https://a.example/r", customers: "companies" }] }));
  assert.deepEqual(errors, []);
  assert.match(advice[0], /rad 2.*hoppar över raden/);
  assert.match(advice[1], /rad 3: customers.*hoppar över raden/);
});

test("a file where services would skip everything does not follow the standard", () => {
  oneError(storeFile({ prices: [{ format: "price-file", url: "https://a.example/p", customers: "companies" }] }), /customers/);
  oneError(prices((p) => { p.offers[0].priceSpecification = [openPrice({ studentOnly: true })]; }), /saknas ett pris som gäller alla/);
});

test("what the price is for is never unclear", () => {
  const only = (change) => prices((p) => { p.offers[0].priceSpecification = [openPrice(change)]; });
  // A fee for delivery is also a price in schema.org.
  oneError(only({ "@type": "DeliveryChargeSpecification" }), /UnitPriceSpecification/);
  oneError(only({ unitCode: "C62" }), /Utelämna/);
  oneError(only({ unitCode: "KGM", eligibleQuantity: { maxValue: 2 } }), /"unitCode" kan inte ha/);
  oneError(only({ valueAddedTaxIncluded: false }), /moms/);
  assert.deepEqual(check(only({ valueAddedTaxIncluded: true })).errors, []);
  oneError(withPrice({ eligibleQuantity: { minValue: 2 }, referenceQuantity: { value: 2, unitCode: "KGM" } }), /i styck/);
  oneError(withPrice({ validForMemberTier: { name: "Medlem" } }), /hasTierRequirement/);
  oneError(prices((p) => p.offers.push(p.offers[0])), /ett enda erbjudande/);
});

test("the pages name the same known fields and final additions in both languages", async () => {
  const source = read("check.js");
  const inPrice = source.match(/PRICE_FIELDS = \[([^\]]+)\]/)[1].match(/[@\w]+/g);
  for (const [page, folder, start, final] of [["index.html", "utokningar", "De kända fälten i grundstandarden", "Färdig"], ["../en/oppen-prislapp/index.html", "additions", "The known fields in the base", "Final"]]) {
    const text = read(page);
    const named = text.slice(text.indexOf(start)).split("</p>").slice(0, 2).join("");
    // The other fields belong to an addition, so those who do not use it skip the price.
    for (const field of inPrice.filter((name) => !["eligibleQuantity", "validForMemberTier", "priceType", "unitCode"].includes(name))) assert.ok(named.includes(`<code>${field}</code>`), `${page} ${field}`);
    for (const [, address, status] of text.matchAll(new RegExp(`href="(${folder}/[^"]+)">.*?<td data-label="(?:Läge|Status)">(\\S+)</td>`, "g"))) {
      const own = read(page.replace("index.html", address));
      assert.equal(own.includes('class="notice"'), status !== final, address);
    }
  }
});

test("each addition has a number, a page in both languages and a row in the table", () => {
  const inEnglish = readdirSync(new URL("../site/en/oppen-prislapp/additions/", import.meta.url));
  const numbers = (names) => names.map((name) => parseInt(name, 10)).sort((a, b) => a - b);
  for (const [page, folder, names] of [["index.html", "utokningar", ADDITIONS], ["../en/oppen-prislapp/index.html", "additions", inEnglish]]) {
    const rows = [...read(page).matchAll(/<tr><th>(\d+)<\/th><td data-label="[^"]*"><a[^>]* href="([^"]+)">/g)];
    assert.deepEqual(rows.map(([, number]) => Number(number)), numbers(names));
    for (const [, number, address] of rows) {
      assert.ok(address.startsWith(`${folder}/${number}-`), address);
      assert.ok(names.includes(address.slice(folder.length + 1)), address);
    }
  }
});

test("impossible dates, odd numbers, repeated products and a missing context are found", () => {
  oneError(prices((p) => { p.offers[0].priceSpecification[1].validFrom = "2026-02-31"; }), /validFrom/);
  for (const price of ["0x10", "1e3", " ", null, true]) oneError(prices((p) => { p.offers[0].priceSpecification[0].price = price; }), /större än noll/);
  oneError(prices((p, file) => { delete file["@context"]; }), /@context/);
  oneError(prices((p, file) => file.dataFeedElement.push(p)), /10482/);
});

test("odd input gives an error instead of a crash", () => {
  for (const text of ["", "{", "[]", "null", "3", "{}", '{"@type":"DataFeed","dataFeedElement":[null,{"@type":"Product","offers":[null,{"@type":"Offer","priceSpecification":[null]}]}]}']) {
    assert.ok(check(text).errors.length, text);
  }
});

test("listed stores have a name, an address and a date, in alphabetical order", () => {
  const { stores } = JSON.parse(read("stores.json"));
  for (const store of stores) assert.ok(store.name && store.url.startsWith("https://") && /^\d{4}-\d{2}-\d{2}$/.test(store.since));
  assert.deepEqual(stores.map((s) => s.name), stores.map((s) => s.name).sort((a, b) => a.localeCompare(b, "sv")));
});

test("a price has whole öre, so that a rounding mistake is noticed", () => {
  const priced = (price) => prices((p) => { p.offers[0].priceSpecification[0].price = price; });
  for (const price of [24.9, "24.90", 24, "24.900"]) assert.deepEqual(check(priced(price)).errors, [], String(price));
  oneError(priced(24.899999), /två decimaler/);
});

test("the suggested categories are the same everywhere", async () => {
  const { categories } = JSON.parse(read("kategorier.json"));
  const { CATEGORIES } = await import("../site/oppen-prislapp/check.js");
  const { TAGS } = await import("../site/english.js");
  const codes = categories.map(({ code }) => code);
  assert.deepEqual(CATEGORIES, codes);
  assert.equal(new Set(codes).size, codes.length);
  for (const { code, sv, en, parent } of categories) {
    assert.match(code, /^[a-z-]+$/);
    assert.equal(TAGS[code], en);
    assert.ok(parent === undefined || codes.includes(parent), code);
    for (const page of ["kategorier.html", "../en/oppen-prislapp/categories.html"]) {
      assert.ok(read(page).includes(`<code>${code}</code></th><td data-label="${page === "kategorier.html" ? "Svenska" : "Swedish"}" lang="sv">${sv}</td>`), `${page} ${code}`);
    }
    for (const page of ["verktyg/ai.md", "../en/oppen-prislapp/tools/ai.md"]) assert.ok(read(page).includes(`\`${code}\` (`), `${page} ${code}`);
  }
});

test("a product can have suggested categories, its own and Google's, and so can a file", () => {
  const google = { "@type": "CategoryCode", codeValue: "418", inCodeSet: "https://www.google.com/x" };
  const { errors, advice } = check(prices((p) => { p.category = ["mjolk", "Lokala varor", google]; }));
  assert.deepEqual(errors, []);
  assert.match(advice.join(), /Lokala varor/);
  oneError(prices((p) => { p.category = 418; }), /category/);
  const row = { format: "price-file", url: "https://a.example/p" };
  assert.deepEqual(check(storeFile({ prices: [{ ...row, categories: ["mat"] }] })).errors, []);
  const ownNames = check(storeFile({ prices: [{ ...row, categories: ["Lokala varor"] }] }));
  assert.deepEqual(ownNames.errors, []);
  assert.match(ownNames.advice.join(), /Tips: Lokala varor/);
  oneError(storeFile({ prices: [{ ...row, categories: [418] }] }), /lista/);
  oneError(storeFile({ prices: [{ ...row, categories: "mat" }] }), /lista/);
});
