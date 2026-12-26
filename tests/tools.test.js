import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { check } from "../site/oppen-prislapp/check.js";
import * as js from "../site/oppen-prislapp/verktyg/oppen-prislapp.js";

const tools = fileURLToPath(new URL("../site/oppen-prislapp/verktyg/", import.meta.url));

const STORE = { name: "Butiken", url: "https://www.butiken.example", company: "Butiken Exempel AB", org_number: "559999-9999", contact: "priser@butiken.example" };
const ROWS = [
  { format: "price-file", url: "https://www.butiken.example/priser.json" },
  { format: "price-file", url: "https://www.butiken.example/017.json", shop: { code: "017", name: "Butiken Lund", company: "Lunds Exempelhandel AB", org_number: "559999-9999" } },
  { format: "price-file", url: "https://www.butiken.example/malmo.json", area: "Malmö", categories: ["mejeri", "brod"] },
];
const SHOP = ROWS[1];
const WRONG_ROWS = [
  [], [{ format: "price-file", url: "http://a.example" }], [{ ...SHOP, format: "google-products" }], [{ ...SHOP, area: "Malmö" }], [{ ...ROWS[2], area: " " }],
  [{ ...SHOP, shop: { code: 17, name: "Lund" } }], [{ ...SHOP, shop: { code: "017" } }], [SHOP, { ...SHOP, shop: { ...SHOP.shop, name: "Butiken Malmö" } }], [{ ...ROWS[0], categories: [] }], [{ ...ROWS[0], categories: "mat" }], [{ ...SHOP, shop: { ...SHOP.shop, org_number: "850101-1234" } }],
];
const simple = { sku: 1, name: "Penna", url: "https://www.butiken.example/1", price: 10 };
const PRODUCTS = [
  simple,
  {
    sku: "10482", name: "Mellanmjölk 1,5 l", url: "https://www.butiken.example/2", price: 24.9, gtin: "7312345678909", mpn: 77, brand: "Exempelmejeriet", in_stock: true,
    pack: { amount: 1.5, unit: "LTR" },
    campaign: { price: "19.90", from: "2026-12-28", through: "2027-01-03", lowest_30_days: 22 },
    member: { price: 21.9, name: "Medlem", requirement: "Gratis", through: "2027-01-03T12:00:00+01:00" },
    multibuy: { count: 2, price: 45 },
  },
  { ...simple, sku: "3", price: 14, regular_price: 20, deposit: 2, in_stock: false, condition: "used", pack: { amount: 500, unit: "GRM", per_unit: "KGM" } },
  // Prices with VAT added often end in half an öre, and databases have empty texts.
  { ...simple, sku: "4", price: 12.525, gtin: "", mpn: "", brand: null, campaign: { price: "1.005", from: "2026-12-28", through: "" } },
  { sku: "5", name: "Ost", url: "https://www.butiken.example/5", price: 129, price_for: { unit: "KGM" }, campaign: { price: 99, from: "2026-12-28", lowest_30_days: 119 }, member: { price: 89, name: "Medlem", requirement: "Gratis" } },
  { ...simple, sku: "6", price: 14.9, price_for: { amount: 100, unit: "GRM" }, deposit: 1, categories: ["godis", "Plockgodis"], google_category: 4748 },
  { ...simple, sku: "7", google_category: 418 },
];
const WRONG = [
  { ...simple, sku: " " }, { ...simple, name: undefined }, { ...simple, url: "http://a.example" }, { ...simple, price: "24,90" }, { ...simple, price: 0 },
  { ...simple, price: null }, { ...simple, price: true }, { ...simple, gtin: "7312345678900" }, { ...simple, condition: "new" }, { ...simple, campaign: { price: 5 } },
  { ...simple, campaign: { price: 5, from: "28/12" } }, { ...simple, campaign: { price: 5, from: "2026-12-28T10:00:00" } }, { ...simple, multibuy: { count: 1, price: 5 } },
  { ...simple, member: { price: 5, name: "Medlem" } }, { ...simple, pack: { amount: 1 } },
  { ...simple, in_stock: "0" }, { ...simple, pack: { amount: "500", unit: "GRM" } }, { ...simple, pack: { amount: 500, unit: "g" } },
  { ...simple, pack: { amount: 500, unit: "GRM", per_unit: "LTR" } }, { ...simple, regular_price: 5 }, { ...simple, campaign: { price: 10, from: "2026-12-28" } },
  { ...simple, campaign: { price: 5, from: "2026-02-31" } }, { ...simple, campaign: { price: 5, from: "2026-12-31", through: "2026-12-01" } },
  { ...simple, categories: "mat" }, { ...simple, categories: [""] }, { ...simple, google_category: "418" },
  { ...simple, price_for: {} }, { ...simple, price_for: { unit: "C62" } }, { ...simple, price_for: { amount: "1", unit: "KGM" } },
  { ...simple, price_for: { unit: "KGM" }, pack: { amount: 1, unit: "KGM" } }, { ...simple, price_for: { unit: "KGM" }, multibuy: { count: 2, price: 15 } },
];
const WRONG_STORES = [{ ...STORE, company: "" }, { ...STORE, url: "http://a.example" }, { ...STORE, org_number: "5599999999" }, { ...STORE, org_number: "850101-1234" }];

const PHP = `require $argv[1] . 'OppenPrislapp.php';
$in = json_decode(stream_get_contents(STDIN), true);
$try = function ($make) { try { $make(); return 'accepted'; } catch (InvalidArgumentException $e) { return $e->getMessage(); } };
echo json_encode([
  'store' => OppenPrislapp::store_file($in['store'], $in['rows']),
  'part' => OppenPrislapp::store_file($in['store'] + ['note' => 'Möbler saknas.'], $in['rows']),
  'prices' => OppenPrislapp::price_file(array_map(['OppenPrislapp', 'product'], $in['products']), new DateTimeImmutable('2026-12-28T06:00:00+00:00')),
  'twice' => $try(fn() => OppenPrislapp::price_file(array_fill(0, 2, OppenPrislapp::product($in['products'][0])), new DateTimeImmutable())),
  'wrong' => array_map(fn($p) => $try(fn() => OppenPrislapp::product($p)), $in['wrong']),
  'wrong_rows' => array_map(fn($rows) => $try(fn() => OppenPrislapp::store_file($in['store'], $rows)), $in['wrong_rows']),
  'wrong_stores' => array_map(fn($s) => $try(fn() => OppenPrislapp::store_file($s, $in['rows'])), $in['wrong_stores']),
]);`;

const PYTHON = `import json, sys
from datetime import datetime
sys.path.insert(0, sys.argv[1])
sys.dont_write_bytecode = True
import oppen_prislapp as op
given = json.load(sys.stdin)
def attempt(make, *args):
    try:
        make(*args)
    except ValueError as error:
        return str(error)
    return "accepted"
print(json.dumps({
    "store": op.store_file(given["store"], given["rows"]),
    "part": op.store_file(given["store"] | {"note": "Möbler saknas."}, given["rows"]),
    "prices": op.price_file(map(op.product, given["products"]), datetime.fromisoformat("2026-12-28T06:00:00+00:00")),
    "twice": attempt(op.price_file, [op.product(given["products"][0])] * 2, datetime.fromisoformat("2026-12-28T06:00:00+00:00")),
    "wrong": [attempt(op.product, p) for p in given["wrong"]],
    "wrong_rows": [attempt(op.store_file, given["store"], rows) for rows in given["wrong_rows"]],
    "wrong_stores": [attempt(op.store_file, s, given["rows"]) for s in given["wrong_stores"]],
}))`;

const attempt = (make) => { try { make(); return "accepted"; } catch (error) { return error.message; } };
const expected = {
  store: js.storeFile(STORE, ROWS),
  part: js.storeFile({ ...STORE, note: "Möbler saknas." }, ROWS),
  prices: js.priceFile(PRODUCTS.map(js.product), new Date("2026-12-28T06:00:00Z")),
  twice: attempt(() => js.priceFile([js.product(simple), js.product(simple)], new Date())),
  wrong: WRONG.map((p) => attempt(() => js.product(p))),
  wrong_rows: WRONG_ROWS.map((rows) => attempt(() => js.storeFile(STORE, rows))),
  wrong_stores: WRONG_STORES.map((store) => attempt(() => js.storeFile(store, ROWS))),
};

test("the files from the JavaScript library follow the standard", () => {
  for (const name of ["store", "part", "prices"]) assert.deepEqual(check(JSON.stringify(expected[name])).errors, [], name);
});

test("mistakes are refused, with the product they are about", () => {
  assert.match(expected.twice, /^1: /);
  for (const message of expected.wrong) assert.notEqual(message, "accepted");
  for (const message of expected.wrong.slice(1)) assert.match(message, /^1: /);
  for (const message of expected.wrong_rows) assert.match(message, /^prices: /);
  for (const message of expected.wrong_stores) assert.match(message, /^store: /);
});

for (const [language, command, args] of [["PHP", "php", ["-r", PHP]], ["Python", "python3", ["-c", PYTHON]]]) {
  test(`the ${language} library makes the same files and finds the same mistakes`, () => {
    const input = JSON.stringify({ store: STORE, rows: ROWS, products: PRODUCTS, wrong: WRONG, wrong_rows: WRONG_ROWS, wrong_stores: WRONG_STORES });
    const { stdout, stderr, status } = spawnSync(command, [...args, ...(command === "php" ? ["--"] : []), tools], { input, encoding: "utf8" });
    assert.equal(status, 0, stderr + stdout);
    assert.deepEqual(JSON.parse(stdout), expected);
  });
}

test("the instruction for AI assistants has a correct example, and names every field", () => {
  const text = readFileSync(`${tools}ai.md`, "utf8");
  assert.deepEqual(check(text.match(/```json\n([^]*?)```/)[1]), { kind: "store", errors: [], advice: [] });
  for (const field of new Set(PRODUCTS.flatMap(Object.keys))) assert.ok(text.includes(`\`${field}\``), field);
});
