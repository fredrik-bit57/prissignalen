import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { files } from "../demo/build.js";

const sent = [];
globalThis.location = { hostname: "prissignalen.se" };
globalThis.fetch = async (address, options) => void sent.push({ address: new URL(address), options });
const { countedPath, countVisit } = await import("../site/visits.js");

test("each page has an address of its own, without what was searched for", () => {
  assert.equal(countedPath("/"), "/");
  assert.equal(countedPath("/en/index.html"), "/en/");
  assert.equal(countedPath("/", "vara", "123"), "/vara/123");
  assert.equal(countedPath("/en/", "kategori", "mjolk"), "/en/kategori/mjolk");
  assert.equal(countedPath("/", "sok", "hemligt"), "/sok");
});

test("only the page's address and name are sent, once for each page", () => {
  countVisit("/", "Prissignalen");
  countVisit("/", "Prissignalen");
  countVisit("/sok", "Sökning");
  assert.deepEqual(sent.map(({ address }) => address.searchParams.get("p")), ["/", "/sok"]);
  assert.deepEqual([...sent[0].address.searchParams.keys()], ["p", "t", "rnd"]);
  assert.equal(sent[0].options.referrerPolicy, "no-referrer");
  assert.equal(sent[0].options.credentials, "omit");
});

test("nothing is counted outside the real site", () => {
  const before = sent.length;
  location.hostname = "127.0.0.1";
  countVisit("/annan", "");
  location.hostname = "prissignalen.se";
  assert.equal(sent.length, before);
});

test("every page is counted", () => {
  const site = new URL("../site/", import.meta.url);
  const pages = readdirSync(site, { recursive: true }).filter((name) => name.endsWith(".html"));
  for (const name of pages) {
    assert.match(readFileSync(new URL(name, site), "utf8"), /<script type="module" src="[./]*(app|count-page)\.js">/, name);
  }
  for (const [name, text] of Object.entries(files(new Date()))) if (name.endsWith(".html")) assert.match(text, /count-page\.js/, name);
});
