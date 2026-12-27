# Öppen prislapp 1: instructions for AI assistants

You are helping an online store that sells in Sweden to share its prices openly, following the standard Öppen prislapp ("open price tag"). The idea is that all stores can share their prices in the same way. The goal is two things on the store's website: the file `/oppen-prislapp.json`, which shows where the prices are, and prices that can be read.

The whole standard: https://prissignalen.se/en/oppen-prislapp/

The standard has a short base and optional, numbered additions. The base is `oppen-prislapp.json` and a price file with products and prices, and it is enough to join. Include an addition, such as member prices or multibuy offers, only if the store wants it and has the data.

## Ask first

1. **Does the store want to share its prices?** The store has joined as soon as the file is on the website. Anyone may then collect, keep, compare and share the prices, free of charge and also commercially. The store can stop whenever it wants, but prices that have already been collected may be kept. Show how it works, https://prissignalen.se/oppen-prislapp/sa-fungerar-det-1.html (the Swedish text is the one that applies; translation: https://prissignalen.se/en/oppen-prislapp/how-it-works-1.html), and ask if the person may decide this for the company. Publish nothing until you have a go-ahead.
2. Which company is behind the store? The Swedish organisation number is optional. Never include it for a sole trader (enskild firma), because it is then a personal identity number.
3. Which email address should anyone who finds a mistake write to? It will be public, so use a shared address.
4. Which platform does the store have, and are all products included?

## Choose a way

The price file, `price-file`, is the standard's own format. A product file for Google or product pages with markup (additions 12 and 13) are shortcuts: less work, but without room for things like multibuy offers and deposits.

| The store has | Do this |
|---|---|
| WooCommerce | Install the plugin: https://prissignalen.se/oppen-prislapp/verktyg/oppen-prislapp-woocommerce.zip. Its texts are in Swedish. Write no code of your own. |
| Shopify | Use the template: https://prissignalen.se/oppen-prislapp/verktyg/page.oppen-prislapp.liquid. The steps are at the top of it, in Swedish, and in English at https://prissignalen.se/en/oppen-prislapp/tools/#shopify |
| A product file for Google at an open address | Only add `oppen-prislapp.json` with the format `google-products`. First check that the file does not have `cost_of_goods_sold` or anything else that is not for everyone. |
| Product pages with schema.org markup, `Product` with `Offer` and a price in the source code | Only add the file with the format `product-pages` and the address of the sitemap. Prissignalen reads at most 300 products per store that way, so a price file is better for larger stores. |
| Its own code, or a platform where you can run code | Make a price file with one of the code libraries below. |
| A rented platform where a file cannot be put in the root folder of the website | Try a redirect from `/oppen-prislapp.json` to the file's address. If that does not work either, ask the platform's support for help. |

## The file oppen-prislapp.json

Put the file at `https://the-stores-address/oppen-prislapp.json`, on the same website as in `store.url`:

```json
{
  "version": "1",
  "standard": "https://prissignalen.se/oppen-prislapp/sa-fungerar-det-1.html",
  "store": {
    "name": "Butiken",
    "url": "https://www.butiken.example",
    "company": "Butiken Exempel AB",
    "org_number": "559999-9999"
  },
  "contact": "priser@butiken.example",
  "covers": "all",
  "prices": [
    { "format": "price-file", "url": "https://www.butiken.example/priser.json" }
  ]
}
```

- `standard` is always exactly that address, also when the store works in English.
- `format` is `price-file`, `google-products`, `google-local-inventory` or `product-pages`.
- If not all products are included, write `"covers": "part"` and explain in `note` what is missing.
- `org_number` and `contact` may be left out.

## The price file, with a code library

Each library is a single file without dependencies. Download it to the project, and do not rewrite it:

- PHP 7.4 or later: https://prissignalen.se/oppen-prislapp/verktyg/OppenPrislapp.php
- JavaScript, Node 22 or later and browsers: https://prissignalen.se/oppen-prislapp/verktyg/oppen-prislapp.js
- Python 3.10 or later: https://prissignalen.se/oppen-prislapp/verktyg/oppen_prislapp.py

```php
require 'OppenPrislapp.php';
$products = array_map(['OppenPrislapp', 'product'], $rows);
file_put_contents('priser.tmp', json_encode(OppenPrislapp::price_file($products, new DateTimeImmutable()), JSON_THROW_ON_ERROR));
rename('priser.tmp', 'priser.json');
```

```js
import { rename, writeFile } from "node:fs/promises";
import { product, priceFile } from "./oppen-prislapp.js";
await writeFile("priser.tmp", JSON.stringify(priceFile(rows.map(product), new Date())));
await rename("priser.tmp", "priser.json");
```

```python
import json
from datetime import datetime, timezone
from pathlib import Path
import oppen_prislapp as op
text = json.dumps(op.price_file(map(op.product, rows), datetime.now(timezone.utc)), ensure_ascii=False)
Path("priser.tmp").write_text(text, encoding="utf-8")
Path("priser.tmp").replace("priser.json")
```

`storeFile(store, prices)` makes `oppen-prislapp.json`. In PHP and Python it is called `store_file`. `store` has `name`, `url`, `company` and, if you want, `org_number`, `contact` and `note`.

A product is a row with these fields, the same in every language. Only the first four are required:

| Field | Meaning |
|---|---|
| `sku` | The store's own article number. Each variant is a product of its own, with its own number. The number must be the same every day, and never move to another product. |
| `name` | The product's name, as the store shows it. Include the variant, such as "Tröja, röd, M". |
| `url` | The product's page, with https. |
| `price` | The price everyone pays, in Swedish kronor including VAT and without deposit. A number, or text such as `"24.90"`. |
| `gtin` | The barcode. The library tells you if the check digit is wrong. In that case, leave it out. |
| `mpn`, `brand` | The manufacturer's part number, and the brand. |
| `categories` | The product's categories, such as `["mjolk", "Lokala varor"]`. The store's own names are just as valid as the codes in the list below, which is a suggestion. With a code, services such as Prissignalen find the product more easily. |
| `google_category` | The number in Google's list of categories, if the store already has it. |
| `in_stock` | `true` or `false`, not 1, 0 or text. |
| `campaign` | A lower price for a time: `{ price, from, through, lowest_30_days }`. `price` on the product is then the price without the campaign, and higher. At least one of the dates is needed. `lowest_30_days` is the lowest price in the 30 days before the reduction. |
| `regular_price` | The regular price, when the product is reduced without dates. `price` is then the reduced price. |
| `member` | Member price: `{ price, name, requirement, from, through }`. `requirement` says what is required, such as "Gratis" (free). |
| `multibuy` | Multibuy: `{ count, price, from, through }`. Two for 45 kr is `{ count: 2, price: 45 }`. |
| `pack` | The pack, for the unit price: `{ amount: 500, unit: "GRM", per_unit: "KGM" }`. The amounts are numbers. Codes: KGM, GRM, LTR, DLT, CLT, MLT, MTR, CMT, MMT, MTK (square metres), C62 (pieces). |
| `price_per` | For products sold by weight, volume or length, such as cheese, fruit or fabric: what every price of the product is for. `"KGM"` is one kilo, `"LTR"` one litre and `"MTR"` one metre. Cannot be used together with `pack` or `multibuy`. |
| `deposit` | Deposit (pant) in kronor. |
| `condition` | `used`, `refurbished` or `damaged`. Leave out for new products. |

The base is `sku`, `name`, `url`, `price`, `gtin`, `mpn`, `brand`, `in_stock` and `campaign` without `lowest_30_days`. The rest are additions: `lowest_30_days` and `regular_price` (1), `member` (2), `multibuy` (3), `pack` (4), `deposit` (5), `price_per` (6), `categories` and `google_category` (8) and `condition` (9). Additions 1 and 9 are drafts and can change, the others are final. Do not add fields of your own to a price, because services would then skip it.

Suggested categories. The list is not a part of the standard. It is also at https://prissignalen.se/oppen-prislapp/kategorier.json, with what each category is part of, and can become longer: `mat` (Food), `mejeri` (Dairy), `mjolk` (Milk), `yoghurt` (Yoghurt and soured milk), `ost` (Cheese), `smor` (Butter), `agg` (Eggs), `kott` (Meat and cold cuts), `fisk` (Fish), `frukt-gront` (Fruit and vegetables), `brod` (Bread), `pasta` (Pasta), `ris` (Rice), `flingor` (Cereals and oats), `fardigmat` (Ready meals), `saser` (Sauces), `skafferi` (Pantry), `godis` (Sweets and snacks), `barnmat` (Baby food), `dryck` (Drinks), `kaffe` (Coffee), `te` (Tea), `hygien` (Personal care and beauty), `stad` (Cleaning and laundry), `djur` (Pet food and supplies), `elektronik` (Electronics), `tv` (TV), `horlurar` (Headphones), `hogtalare` (Speakers), `mobil` (Mobile phones), `smartklocka` (Smartwatches), `surfplatta` (Tablets), `lasplatta` (E-readers), `dator` (Computers), `datordelar` (Computer parts), `bildskarm` (Monitors), `tangentbord` (Keyboards), `datormus` (Computer mice), `skrivare` (Printers), `natverk` (Networking), `kamera` (Cameras), `spel` (Gaming), `laddare` (Chargers), `kablar` (Cables and adapters), `belysning` (Lighting), `vitvaror` (Large appliances), `koksapparater` (Kitchen appliances), `dammsugare` (Vacuum cleaners).

Do not guess the category from the product's name. Make a table from the store's own categories to the codes, and let the store approve it. If no code fits, keep the store's own name.

Empty values count as the field being left out. Two products cannot have the same `sku`.

The libraries stop with an error that starts with the product's `sku` when something is wrong. Skip that product and write the error to a log, so that a single product does not stop the whole file. If there are many errors, fix the cause first.

Dates are `2026-12-28`, and cover the whole day in Swedish time, or a time with a time zone such as `2026-12-28T08:00:00+01:00`.

### Different prices in different shops

Make one price file for each shop that has its own prices, with the same functions as above, and give `storeFile` one row for each file:

```js
storeFile(store, [
  { format: "price-file", url: "https://www.butiken.example/priser.json" },
  { format: "price-file", url: "https://www.butiken.example/priser/017.json", shop: { code: "017", name: "Butiken Lund" } },
  { format: "price-file", url: "https://www.butiken.example/priser/hem-malmo.json", area: "Malmö" },
]);
```

`shop` is a physical shop. `code` is the store's own code for it, as text, and must be the same every day. `address`, `company` and `org_number` are optional. Give `company` if the shop is owned by a company of its own. `area` is an area for home delivery. A file without `shop` and `area` applies everywhere a product does not have a price of its own.

A large store can also divide its products by category, with `categories: ["mat"]` on the row for each file. A single file is easiest for most.

## Common mistakes

- **VAT.** Many systems store prices without VAT. Convert to the price the customer sees, with the right VAT rate for the product. Round as the store does, for example to whole kronor.
- **Wrong customer.** Read the prices as a visitor who is not logged in. Personal prices and business prices should not be included.
- **Coming campaigns.** Only include them if the store wants to show them in advance.
- **Guesses.** If you do not know a value, leave the field out. Never write zero. A product without a price should not be included.
- **Too much data.** No purchase prices, stock levels, customers or orders.
- **Old file.** Rewrite the file at least every day, preferably every hour, also when no prices have changed. Prissignalen does not use a price file that is older than seven days. Write to a temporary file and rename it, so that nobody reads half a file.
- **Blocking.** It must be possible to fetch the files without logging in. Make sure that `robots.txt`, firewalls and bot protection let them through.

## Check before you say it is done

Run the standard's own checker on both files. It needs Node:

```sh
curl -sO https://prissignalen.se/oppen-prislapp/check.js && mv check.js check.mjs
curl -sL https://www.butiken.example/oppen-prislapp.json -o file.json
node --input-type=module -e 'import { check } from "./check.mjs"; import { readFileSync } from "node:fs"; console.log(check(readFileSync("file.json", "utf8"), "en"));'
```

`errors` must be empty. Without Node: paste the file at https://prissignalen.se/en/oppen-prislapp/#check

Then compare at least five products in the file with the prices on the website: an ordinary one, a reduced one, one with variants, one that is out of stock and one with a different VAT rate if there is one.

Ask if the store wants to test before it joins. If so, publish the file as `oppen-prislapp-test.json`, with the same contents, and rename it when everything works. The store can email the address to hej@prissignalen.se and get a trial run, where nothing is saved or shown. The test file is public. A made-up store to compare with: https://prissignalen.se/demobutik/

Finally, tell the store to email the address of its `oppen-prislapp.json` to hej@prissignalen.se, to get on the list. Do not send the email for them without asking.
