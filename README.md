# Prissignalen: presentation

The last of three systems, and the only one visitors see: a search box, and one page per product with its price over time. It only knows the Products API from `prissignalen-processing`.

Plain HTML, CSS and JavaScript. There is nothing to install or build, no ads and no tracking.

## Run it

Start the Offers API and the Products API first (see the other two repositories), then:

```
npm start
```

The site is then at http://127.0.0.1:8000. The address of the Products API is in `site/config.js`.

Run the tests with `npm test`. Needs Node 22 or newer.

## Publishing

Every change on `main` is tested and then published to https://fredrik-bit57.github.io/prissignalen-presentation/ by `.github/workflows/publish.yml`.

## Kept on purpose

- When the data is made up, a notice at the top says so.
- The order of stores depends only on price.
- Links go straight to the store, without tracking.
- A day without a price is a gap in the graph, never a guess.
