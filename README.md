# Prissignalen: presentation

The last of three systems, and the only one visitors see: a search box, categories to browse by (called tags in the code and the API), and one page per product with its price over time. It only knows the Products API from `prissignalen-api`.

Plain HTML, CSS and JavaScript. There is nothing to install or build, no ads and no tracking.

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

## Öppen prislapp

`site/oppen-prislapp/` is the developer page for an open standard that lets stores share their prices, with its terms and a file checker. Stores that support it are listed in `stores.json` there, in alphabetical order, once their file has been checked: `{ "name": "…", "url": "https://…", "since": "2026-12-25" }`. Add `"signed": true` when the signature of its price file has been checked too. The terms are a manifesto. A published version is never changed; a new one gets a new file.

### Tools for stores

`site/oppen-prislapp/verktyg/` is the page with tools, and the tools themselves:

- `oppen-prislapp.js`, `OppenPrislapp.php` and `oppen_prislapp.py` build the two files of the standard. They take the same fields, and `tests/tools.test.js` checks that they give the same files. The tests need PHP and Python 3 as well as Node.
- `page.oppen-prislapp.liquid` is a page template for Shopify.
- `ai.md` is the text a store gives its AI assistant. Its table of fields describes the libraries, so change them together.

The WooCommerce plugin is in `woocommerce/`. `woocommerce/build.sh` packs it with the PHP library, and publishing does that too, so the zip file is not in the repository. For a new version, change the number in `oppen-prislapp.php` and `readme.txt`.

The plugin is licensed under GPL 2 or later, as WordPress asks for. The libraries and the Shopify template are under the MIT license.
