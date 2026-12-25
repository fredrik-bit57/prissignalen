import assert from "node:assert/strict";
import { createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check, isBarcode } from "../site/oppen-prislapp/check.js";

const read = (name) => readFileSync(new URL(`../site/oppen-prislapp/${name}`, import.meta.url), "utf8");
const example = (id) => read("index.html").match(new RegExp(`<code id="${id}">([^]*?)</code>`))[1];
const permission = (change) => JSON.stringify({ ...JSON.parse(example("example-permission")), ...change });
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
  assert.deepEqual(check(example("example-permission")), { kind: "permission", errors: [], advice: [] });
  assert.deepEqual(check(example("example-prices")), { kind: "prices", errors: [], advice: [] });
});

test("a permission file must link to the terms and say where the prices are", () => {
  oneError(permission({ terms: undefined }), /terms/);
  oneError(permission({ prices: [] }), /prices/);
  oneError(permission({ prices: [{ format: "csv", url: "https://a.example/p" }] }), /format/);
  oneError(permission({ prices: [null] }), /rad 1/);
  oneError(permission({ covers: "part" }), /note/);
  oneError(permission({ prices: [{ format: "google-local-inventory", url: "https://a.example/p" }] }), /google-products/);
});

test("signing is optional, and needs a public key and a price file", () => {
  const signed = example("example-signed");
  const change = (edit) => { const file = JSON.parse(signed); edit(file); return JSON.stringify(file); };
  assert.deepEqual(check(signed), { kind: "permission", errors: [], advice: [] });
  const [key] = JSON.parse(signed).signing_keys;
  assert.equal(createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }).asymmetricKeyType, "ed25519");
  oneError(change((file) => { delete file.signing_keys; }), /signing_keys/);
  oneError(change((file) => { file.signing_keys = ["MC4CAQAwBQYDK2VwBCIEIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"]; }), /privata/);
  oneError(change((file) => { file.prices[0].format = "google-products"; }), /bara "price-file"/);
  oneError(change((file) => { file.prices[0].signature = "priser.json.sig"; }), /https/);
  assert.equal(check(change((file) => { delete file.prices[0].signature; })).advice.length, 1);
});

test("every offer has exactly one price that is open to everyone", () => {
  oneError(prices((p) => p.offers[0].priceSpecification.shift()), /exakt ett pris.*finns det 0/);
  oneError(prices((p) => p.offers[0].priceSpecification.push({ price: 20, priceCurrency: "SEK" })), /finns det 2/);
  assert.deepEqual(check(prices((p) => p.offers[0].priceSpecification.push(
    { price: 29.9, priceCurrency: "SEK", priceType: "https://schema.org/StrikethroughPrice" }))).errors, []);
});

test("prices, dates and barcodes are checked", () => {
  oneError(prices((p) => { p.offers[0].priceSpecification[0].price = "24,90"; }), /decimaltecken/);
  oneError(prices((p) => { p.offers[0].priceSpecification[0].price = 0; }), /större än noll/);
  oneError(prices((p) => { p.offers[0].priceSpecification[1].validThrough = "2026-12-01"; }), /slutar gälla innan/);
  oneError(prices((p, file) => { file.dateModified = "2026-12-28T06:00:00"; }), /tidszon/);
  oneError(prices((p) => { p.gtin = "7312345678900"; }), /streckkod/);
  assert.equal(isBarcode("4006381333931"), true);
});

test("the terms must be the published ones", () => {
  oneError(permission({ terms: "https://a.example/villkor" }), /villkor-0\.1/);
  oneError(prices((p, file) => { file.license = "https://a.example/villkor"; }), /villkor-0\.1/);
  assert.ok(read("villkor-0.1.html").includes("<h1>Villkor 0.1</h1>"));
});

test("quantities can be used to work out a price", () => {
  const spec = (i, edit) => prices((p) => edit(p.offers[0].priceSpecification[i]));
  oneError(spec(2, (s) => { delete s.referenceQuantity; }), /hur många varor/);
  oneError(spec(0, (s) => { s.referenceQuantity.valueReference.unitCode = "KGM"; }), /mäter olika saker/);
  oneError(spec(0, (s) => { s.referenceQuantity.valueReference = {}; }), /valueReference/);
  assert.match(check(spec(2, (s) => { s.referenceQuantity.unitCode = "st"; })).advice[0], /unitCode": st/);
  assert.deepEqual(check(spec(0, (s) => { s.referenceQuantity = { value: 500, unitCode: "MLT", valueReference: { value: 1, unitCode: "LTR" } }; })).errors, []);
});

test("impossible dates, odd numbers, repeated products and a missing context are found", () => {
  oneError(prices((p) => { p.offers[0].priceSpecification[1].validFrom = "2026-02-31"; }), /validFrom/);
  for (const price of ["0x10", "1e3", " ", null, true]) oneError(prices((p) => { p.offers[0].priceSpecification[0].price = price; }), /större än noll/);
  oneError(prices((p, file) => { delete file["@context"]; }), /@context/);
  assert.match(check(prices((p, file) => file.dataFeedElement.push(p))).advice[0], /10482/);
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
