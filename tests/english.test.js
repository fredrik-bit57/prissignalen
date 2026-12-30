import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { check } from "../site/oppen-prislapp/check.js";

// The language is read when the files are loaded, so this has to come first. Node runs each test file on its own.
globalThis.document = { documentElement: { lang: "en" } };
const { kr, longDate, offerNotes, search, verdictText } = await import("../site/format.js");
const { inEnglish } = await import("../site/english.js");

const plain = (text) => text.replace(/\s/g, " ");
const file = (path) => new URL(`../site/${path}`, import.meta.url);
const read = (path) => readFileSync(file(path), "utf8");
// Each Swedish page and its English version.
const PAIRS = [
  ["index.html", "en/index.html"],
  ["om/index.html", "en/about/index.html"],
  ["oppen-prislapp/index.html", "en/oppen-prislapp/index.html"],
  ["oppen-prislapp/verktyg/index.html", "en/oppen-prislapp/tools/index.html"],
  ["oppen-prislapp/verktyg/ai.md", "en/oppen-prislapp/tools/ai.md"],
  ["oppen-prislapp/kategorier.html", "en/oppen-prislapp/categories.html"],
  // The additions have the same number in both languages.
  ...readdirSync(file("oppen-prislapp/utokningar/")).map((name) => [
    `oppen-prislapp/utokningar/${name}`,
    `en/oppen-prislapp/additions/${readdirSync(file("en/oppen-prislapp/additions/")).find((other) => parseInt(other, 10) === parseInt(name, 10))}`,
  ]),
];

test("prices, dates and notes are in English", () => {
  assert.equal(plain(kr(149050)), "1,490.50 kr");
  assert.equal(longDate("2026-12-26"), "26 December 2026");
  const offer = { unit_price: { ore: 1063, per: "l" }, deposit_ore: 200, max_per_customer: 2, member_price_ore: 1100, multibuy_quantity: 3, multibuy_total_ore: 3000 };
  assert.deepEqual(offerNotes(offer).map(plain), ["Unit price 10.63 kr/litre", "Plus 2 kr deposit", "At most 2 per customer", "Member price 11 kr", "3 for 30 kr"]);
  assert.match(verdictText({ level: "lower", usual_ore: 10000, days: 90 }), /^Lower than usual\. Usual price/);
});

test("names are translated by id, and can be searched for in both languages", () => {
  const products = inEnglish.products([{ id: "agg-12-pack", name: "Ägg, 12-pack", brand: null, tags: ["agg"] }, { id: "1", name: "Lättdryck", brand: null, tags: ["mjolk"] }]);
  const tags = inEnglish.tags([{ id: "agg", name: "Ägg" }, { id: "mjolk", name: "Mjölk" }, { id: "ny", name: "Ny" }]);
  assert.deepEqual(products.map((product) => product.name), ["Eggs, 12-pack", "Lättdryck"]);
  assert.deepEqual(tags.map((tag) => tag.name), ["Eggs", "Milk", "Ny"]);
  for (const [query, id] of [["eggs", "agg-12-pack"], ["ägg", "agg-12-pack"], ["milk", "1"], ["mjölk", "1"]]) {
    assert.deepEqual(search(products, query, tags).map((product) => product.id), [id], query);
  }
});

test("the examples, fields and form are the same in both languages", () => {
  const same = (pattern) => {
    for (const [swedish, english] of PAIRS) {
      assert.deepEqual(read(english).match(pattern), read(swedish).match(pattern), `${english} ${pattern}`);
    }
  };
  same(/<pre>[^]*?<\/pre>/g);
  same(/```(json|php|js|python)\n[^]*?```/g);
  same(/<tr>/g);
  same(/^\| `.*?` \|/gm);
  same(/<(input|select|option|textarea|button|form)\b[^>]*?(id|name|value|data-example)="[^"]*"/g);
});

test("every link and file on the English pages is there", () => {
  for (const page of [...PAIRS.map(([, english]) => english), "en/oppen-prislapp/how-it-works-1.html"].filter((name) => name.endsWith(".html"))) {
    const text = read(page);
    assert.match(text, /<html lang="en">/);
    for (const [, address] of text.matchAll(/(?:href|src)=["']([^"'#]+)/g)) {
      // The plugin is packed, and the made-up store is written, when the site is published.
      if (/^(https?|mailto|data):/.test(address) || address.endsWith(".zip") || address.endsWith("/demobutik/")) continue;
      assert.ok(existsSync(new URL(address.endsWith("/") ? `${address}index.html` : address, file(page))), `${page}: ${address}`);
    }
  }
});

test("the file checker answers in English when asked, and in Swedish otherwise", () => {
  const wrong = '{"@type":"DataFeed","dataFeedElement":[{"@type":"Product","name":"Pen","offers":[{"@type":"Offer"}]}]}';
  for (const text of ["", "[]", "{}", '{"prices":[{}],"covers":"part"}', wrong]) {
    const { errors, advice } = check(text, "en");
    assert.ok(errors.length);
    for (const line of [...errors, ...advice]) assert.doesNotMatch(line, /[åäö]|\b(ska|finns|och)\b/, line);
    assert.equal(check(text).errors.length, errors.length);
  }
  assert.match(check("{}").errors[0], /ska vara/);
});
