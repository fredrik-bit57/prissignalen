import assert from "node:assert/strict";
import { test } from "node:test";
import { axisTicks, kr, lastDays, offerNotes, search, shippingText, unbroken, usedTags, verdictText } from "../site/format.js";

const plain = (text) => text.replace(/\s/g, " ");

test("prices are written the Swedish way", () => {
  assert.equal(plain(kr(149000)), "1 490 kr");
  assert.equal(plain(kr(1250)), "12,50 kr");
});

test("search ignores case, accents and word order", () => {
  const products = [{ id: "1", name: "Ägg Exempel 12-pack", brand: null }, { id: "2", name: "Smör", brand: "X" }];
  assert.deepEqual(search(products, "12 AGG").map((p) => p.id), ["1"]);
  assert.deepEqual(search(products, "  "), []);
  assert.deepEqual(search(products, "kaffe"), []);
});

test("search also finds products by their tags", () => {
  const tags = [{ id: "mjolk", name: "Mjölk" }, { id: "tv", name: "TV" }];
  const products = [{ id: "1", name: "Lättdryck", brand: null, tags: ["mjolk"] }, { id: "2", name: "Smör", brand: null, tags: [] }];
  assert.deepEqual(search(products, "mjölk", tags).map((p) => p.id), ["1"]);
  assert.deepEqual(search(products, "tv", tags), []);
});

test("tags without products are not shown, and the order is kept", () => {
  const tags = [{ id: "mat" }, { id: "fisk" }, { id: "tv" }];
  assert.deepEqual(usedTags(tags, [{ tags: ["tv"] }, { tags: ["mat"] }]).map((t) => t.id), ["mat", "tv"]);
});

test("missing days become a gap", () => {
  const days = ["2026-10-24", "2026-10-25", "2026-10-26", "2026-10-28"].map((date) => ({ date }));
  assert.deepEqual(unbroken(days).map((run) => run.length), [3, 1]);
});

test("the range counts calendar days", () => {
  const days = ["2026-10-01", "2026-10-20", "2026-10-30"].map((date) => ({ date }));
  assert.equal(lastDays(days, 11).length, 2);
  assert.equal(lastDays(days, 0).length, 3);
});

test("the price axis surrounds the prices, also when they never change", () => {
  for (const [low, high] of [[1000, 1000], [1250, 1600], [899000, 1099000], [50, 50]]) {
    const ticks = axisTicks(low, high);
    assert.ok(ticks[0] <= low && ticks.at(-1) >= high && ticks.length >= 2 && ticks.length <= 9, `${low} ${high}: ${ticks}`);
  }
});

test("conditional prices are named", () => {
  const offer = {
    shipping_ore: 0, unit_price: { ore: 3250, per: "kg" },
    member_price_ore: 1100, multibuy_quantity: 3, multibuy_total_ore: 3000,
  };
  assert.deepEqual(offerNotes(offer, { kind: "shop" }).map(plain), ["Pris i butik", "Jämförpris 32,50 kr/kg", "Medlemspris 11 kr", "3 för 30 kr"]);
});

test("deposit and a limit are told, and older answers without them still work", () => {
  const offer = { shipping_ore: 0, member_price_ore: null, multibuy_quantity: null };
  assert.deepEqual(offerNotes({ ...offer, deposit_ore: 200, max_per_customer: 2 }).map(plain), ["Fri frakt", "Pant 2 kr tillkommer", "Högst 2 per kund"]);
  assert.deepEqual(offerNotes(offer), ["Fri frakt"]);
});

test("home delivery is not called a shop price", () => {
  const area = { kind: "delivery_area" };
  assert.equal(shippingText({ shipping_ore: null }, area), "Vi vet inte vad frakten kostar");
  assert.equal(plain(shippingText({ shipping_ore: 5900 }, undefined)), "Varav frakt 59 kr");
});

test("unknown prices get no verdict", () => {
  assert.match(verdictText({ level: "unknown", usual_ore: null, days: 3 }), /tillräckligt länge/);
  assert.match(verdictText({ level: "lower", usual_ore: 10000, days: 90 }), /^Lägre än vanligt/);
});

test("a description names the product each price is for", () => {
  const offer = {
    product_name: "Coop Mellanmjölk", shipping_ore: null, unit_price: { ore: 1063, per: "l" },
    member_price_ore: null, multibuy_quantity: null, multibuy_total_ore: null,
  };
  assert.deepEqual(offerNotes(offer, { kind: "shop" }).map(plain), ["Coop Mellanmjölk", "Pris i butik", "Jämförpris 10,63 kr/liter"]);
});
