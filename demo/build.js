// Writes the files of Demobutiken, a made-up store that shows what a store with Öppen prislapp looks like.
// It only has a test file, so no service that follows the standard takes its prices for real ones.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { priceFile, product, storeFile } from "../site/oppen-prislapp/verktyg/oppen-prislapp.js";

const SITE = "https://prissignalen.se";
const HOME = `${SITE}/demobutik`;

const day = (now, days) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
const kr = (value) => `${Number(value).toFixed(2).replace(".", ",").replace(",00", "")} kr`;
const escape = (text) => String(text).replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

// Barcodes that start with 952 are set aside for examples, so no real product has them.
const products = (now) => [
  { sku: "d1", categories: ["mjolk"], page: "mjolk", name: "Demomjölk 1 l", brand: "Demomejeriet", gtin: "9520000000011", price: 15.9, in_stock: true, pack: { amount: 1, unit: "LTR" }, member: { price: 13.9, name: "Medlem", requirement: "Gratis" }, multibuy: { count: 2, price: 28 } },
  { sku: "d2", categories: ["dryck"], page: "lask", name: "Demoläsk 33 cl", brand: "Demobryggeriet", gtin: "9520000000028", price: 12.9, deposit: 1, in_stock: true, pack: { amount: 33, unit: "CLT", per_unit: "LTR" } },
  { sku: "d3", categories: ["kaffe"], page: "kaffe", name: "Demokaffe 450 g", brand: "Demorosteriet", gtin: "9520000000035", price: 64.9, in_stock: false, pack: { amount: 450, unit: "GRM", per_unit: "KGM" } },
  { sku: "d4", categories: ["horlurar"], page: "horlurar", name: "Demohörlurar", brand: "Demoljud", gtin: "9520000000042", mpn: "DL-100", price: 899, in_stock: true, campaign: { price: 699, from: day(now, -3), through: day(now, 14), lowest_30_days: 849 } },
  { sku: "d5", categories: ["belysning"], page: "lampa", name: "Demolampa", brand: "Demoljus", mpn: "DLJ-7", price: 249, in_stock: true },
  { sku: "d6", categories: ["ost"], page: "ost", name: "Demoost, lösvikt", brand: "Demomejeriet", price: 129, in_stock: true, price_per: "KGM", campaign: { price: 109, from: day(now, -3), through: day(now, 14), lowest_30_days: 119 } },
].map((fields) => ({ ...fields, url: `${HOME}/${fields.page}.html` }));

const today = (p) => p.campaign?.price ?? p.price;
const shown = (p) => `${kr(today(p))}${p.price_per ? "/kg" : ""}`;

// The way most stores already mark up their pages. The price file has room for more.
const markup = (p) => ({
  "@context": "https://schema.org",
  "@type": "Product",
  sku: p.sku,
  name: p.name,
  brand: { "@type": "Brand", name: p.brand },
  ...(p.gtin && { gtin: p.gtin }),
  ...(p.mpn && { mpn: p.mpn }),
  offers: { "@type": "Offer", url: p.url, price: today(p).toFixed(2), priceCurrency: "SEK", availability: `https://schema.org/${p.in_stock ? "InStock" : "OutOfStock"}` },
});

const page = (title, main, head = "") => `<!doctype html>
<html lang="sv">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <meta name="robots" content="noindex" />
    <link rel="stylesheet" href="../style.css" />
    <link rel="stylesheet" href="../oppen-prislapp/page.css" />
    <script type="module" src="../count-page.js"></script>${head}
  </head>
  <body>
    <p class="notice">Påhittad butik. Varorna finns inte och går inte att köpa. <span lang="en">A made-up store. Nothing here is for sale.</span></p>
    <header class="top"><a class="brand" href="../">Prissignalen</a><a href="../oppen-prislapp/">Öppen prislapp</a></header>
    <main>
${main}
    </main>
  </body>
</html>
`;

const productPage = (p) => page(`${p.name}, Demobutiken`, `      <p><a href="./">Demobutiken</a></p>
      <h1>${escape(p.name)}</h1>
      <p class="lead">${shown(p)}</p>
      <p>${p.in_stock ? "I lager" : "Slut i lager"}. Varan är påhittad.</p>`, p.price_per ? "" : `
    <script type="application/ld+json">${JSON.stringify(markup(p)).replace(/</g, "\\u003c")}</script>`);

const home = (all) => page("Demobutiken", `      <h1>Demobutiken</h1>
      <p class="lead">Så här kan en butik som följer Öppen prislapp se ut. Kopiera gärna filerna och byt till era egna uppgifter.</p>
      <p lang="en">This is what a store that follows Öppen prislapp can look like. You are welcome to copy the files and fill in your own details.</p>
      <h2>Filerna <span lang="en">(files)</span></h2>
      <ul>
        <li><a href="../oppen-prislapp-test.json">oppen-prislapp-test.json</a>: visar var priserna finns. En butik som har anslutit sig har samma fil med namnet <code>oppen-prislapp.json</code>. <span lang="en">Shows where the prices are.</span></li>
        <li><a href="priser.json">priser.json</a>: en egen prisfil. <span lang="en">A price file.</span></li>
        <li><a href="priser-butik.json">priser-butik.json</a>: priser i en viss butik. <span lang="en">Prices in one shop.</span></li>
        <li><a href="google.xml">google.xml</a>: en produktfil till Google. <span lang="en">A product file for Google.</span></li>
        <li><a href="sitemap.xml">sitemap.xml</a>: sidkartan med produktsidorna. <span lang="en">The sitemap with the product pages.</span></li>
      </ul>
      <p>Demobutiken visar alla sätt att lämna priser. En riktig butik behöver bara ett av dem. <span lang="en">A real store only needs one of these ways.</span></p>
      <h2>Varorna <span lang="en">(products)</span></h2>
      <ul>
${all.map((p) => `        <li><a href="${p.page}.html">${escape(p.name)}</a>, ${shown(p)}</li>`).join("\n")}
      </ul>`);

const google = (all) => {
  const tag = (name, value) => (value === undefined ? "" : `\n      <g:${name}>${escape(value)}</g:${name}>`);
  const units = { LTR: "l", CLT: "cl", GRM: "g", KGM: "kg" };
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Demobutiken (påhittad)</title>
    <link>${HOME}/</link>
    <description>Påhittade varor</description>${all.map((p) => `
    <item>${tag("id", p.sku)}${tag("title", p.name)}${tag("link", p.url)}${tag("price", `${p.price.toFixed(2)} SEK`)}${p.campaign ? tag("sale_price", `${p.campaign.price.toFixed(2)} SEK`) + tag("sale_price_effective_date", `${p.campaign.from}T00:00+0100/${p.campaign.through}T23:59+0100`) : ""}${tag("availability", p.in_stock ? "in_stock" : "out_of_stock")}${tag("condition", "new")}${tag("brand", p.brand)}${tag("gtin", p.gtin)}${tag("mpn", p.mpn)}${p.pack ? tag("unit_pricing_measure", `${p.pack.amount} ${units[p.pack.unit]}`) + tag("unit_pricing_base_measure", `1 ${units[p.pack.per_unit ?? p.pack.unit]}`) : ""}
    </item>`).join("")}
  </channel>
</rss>
`;
};

const sitemap = (all) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${all.map((p) => `  <url><loc>${p.url}</loc></url>`).join("\n")}
</urlset>
`;

/** Every file of the store, by its path on the site. */
export function files(now) {
  const all = products(now);
  // Google's file and the markup most stores use have no way to say that a price is for a kilo.
  const byTheItem = all.filter((p) => !p.price_per);
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  const inShop = all.slice(0, 3).map((p) => product({ ...p, price: p.price + 1 }));
  return {
    "oppen-prislapp-test.json": json(storeFile({ name: "Demobutiken (påhittad)", url: SITE, company: "Prissignalen", contact: "hej@prissignalen.se" }, [
      { format: "price-file", url: `${HOME}/priser.json` },
      { format: "price-file", url: `${HOME}/priser-butik.json`, shop: { code: "demo-1", name: "Demobutiken på torget" } },
      { format: "google-products", url: `${HOME}/google.xml` },
      { format: "product-pages", url: `${HOME}/sitemap.xml` },
    ])),
    "demobutik/index.html": home(all),
    "demobutik/priser.json": json(priceFile(all.map(product), now)),
    "demobutik/priser-butik.json": json(priceFile(inShop, now)),
    "demobutik/google.xml": google(byTheItem),
    "demobutik/sitemap.xml": sitemap(byTheItem),
    ...Object.fromEntries(all.map((p) => [`demobutik/${p.page}.html`, productPage(p)])),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = new URL("../site/", import.meta.url);
  mkdirSync(new URL("demobutik/", site), { recursive: true });
  for (const [path, text] of Object.entries(files(new Date()))) writeFileSync(new URL(path, site), text);
}
