# Prissignalen: presentation

The last of three systems, and the only one visitors see: a search box, categories to browse by (called tags in the code and the API), and one page per product with its price over time. It only knows the Products API from `prissignalen-api`.

Plain HTML, CSS and JavaScript. There is nothing to install or build, no ads and no tracking of visitors. Opened pages are counted, see [Visits](#visits).

## Run it

Start the Offers API and the Products API first (see the other two repositories), then:

```
npm start
```

The site is then at http://127.0.0.1:8000. The address of the Products API is in `site/config.js`.

Run the tests with `npm test`. Needs Node 22 or newer.

## Publishing

Every change on `main` is tested and then published to https://prissignalen.se/ by `.github/workflows/publish.yml`.

## Kept on purpose

- When the data is made up, a notice at the top says so.
- The order of stores depends only on price. Delivery is not shown or counted.
- Links go straight to the store, without tracking.
- A day without a price is a gap in the graph, never a guess.

## Visits

Opened pages are counted with [GoatCounter](https://www.goatcounter.com/), at https://prissignalen.goatcounter.com. `site/visits.js` sends the address and name of the page and nothing else: no cookies, no referrer, no screen size and never what someone searched for. It only runs on prissignalen.se.

In GoatCounter, everything under Settings → Data collection is turned off, sessions too, so each opened page counts as one. `besok.html` and `en/visits.html` promise this to visitors. Change them before anything there is turned on.

A new page needs `<script type="module" src="…/count-page.js"></script>`; `tests/visits.test.js` checks that.

## English

The site is in Swedish, with an English version under `site/en/`. The code is shared: each text in it is written in both languages, as `t("Pris", "Price")`, and the page's `lang` decides which one is shown.

- Names of categories, food descriptions and places come from the API in Swedish. Their English names are in `site/english.js`. A name that is missing there is shown in Swedish, so add one when a category or a description is new. Exact products keep the name their store uses.
- The other pages are separate files, so change both when a text changes: `site/oppen-prislapp/` and `site/en/oppen-prislapp/`. `tests/english.test.js` checks that the examples, table rows and forms are the same.
- The file of a store always links to the Swedish page about how it works. `site/en/oppen-prislapp/how-it-works-0.5.html` is a translation and says so.

## Öppen prislapp

`site/oppen-prislapp/` is the developer page for an open, common standard that lets all stores share their prices in the same way, with a page about how it works and a file checker. The price file (`price-file`) is the standard's own format; Google's files and product pages are shortcuts. Stores that support it are listed in `stores.json` there, in alphabetical order, once their file has been checked: `{ "name": "…", "url": "https://…", "since": "2026-12-25" }`. Add `"signed": true` when the signature of its price file has been checked too. What taking part means is in `sa-fungerar-det-0.5.html`. The substance of a published version is never changed; a new one gets a new file.

### Base and additions

The page itself is the base: `oppen-prislapp.json` and a price file with product, price and dates. Keep it short and stable. Everything else is a numbered, optional addition with a page of its own in `utokningar/`, and in English in `en/oppen-prislapp/additions/`. The table on the page says whether an addition is a draft and whether Prissignalen uses it.

- Anyone can suggest an addition as an issue here. It is a draft until at least one store and one service use it. After that it is not changed in a way that gives older files another meaning. A number is never used again.
- A field that puts a condition on a price goes in the price itself, or in the row under `prices` when it is about the whole file. Services skip a price or a row with a field they do not know, so a new addition cannot make their prices wrong.
- For a new one: write both pages, add a row to both tables, add its fields to `check.js`, and to `PRICE_FIELDS` or `ROW_FIELDS` in `prissignalen-collection` when our reader uses it.

### Categories

`site/oppen-prislapp/kategorier.json` is a list of suggested categories, shown on `kategorier.html` and `en/oppen-prislapp/categories.html`. It is not a part of the standard: addition 8 only says how a store states a category, and a store's own names are just as valid. The file checker gives a tip about them, never an error. The list grows without a new addition or version. A code is never removed and never gets a new meaning. For a new one, also add it to `check.js`, the tables on both of those pages, both `ai.md`, `site/english.js` and `processor/tags.toml` in `prissignalen-api`. `tests/standard.test.js` checks everything but the last.

### Trying before joining

A store can publish the same file as `oppen-prislapp-test.json`. Nobody reads it unless the store asks. `prissignalen-collection` has the command `try-store`, which reports what it finds and saves nothing.

`demo/build.js` writes a made-up store to `site/demobutik/`, with its test file at the top of the site. It is not in the repository: publishing makes it, also every morning, because a price file that is older than seven days is not used. Run `npm run demo` to see it on your own computer. It never gets a real `oppen-prislapp.json`, so its prices cannot be taken for real ones.

### Tools for stores

`site/oppen-prislapp/verktyg/` is the page with tools, and the tools themselves:

- `oppen-prislapp.js`, `OppenPrislapp.php` and `oppen_prislapp.py` build the two files of the standard. They take the same fields, and `tests/tools.test.js` checks that they give the same files. The tests need PHP and Python 3 as well as Node.
- `page.oppen-prislapp.liquid` is a page template for Shopify.
- `ai.md` is the text a store gives its AI assistant. Its table of fields describes the libraries, so change them together.

The WooCommerce plugin is in `woocommerce/`. `woocommerce/build.sh` packs it with the PHP library and `kategorier.json`, and publishing does that too, so the zip file is not in the repository. For a new version, change the number in `oppen-prislapp.php` and `readme.txt`.

The plugin is licensed under GPL 2 or later, as WordPress asks for. The libraries and the Shopify template are under the MIT license.
