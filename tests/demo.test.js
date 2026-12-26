import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { files } from "../demo/build.js";
import { check, isBarcode } from "../site/oppen-prislapp/check.js";

const made = files(new Date("2026-12-28T05:00:00Z"));

test("the made-up store follows the standard", () => {
  assert.deepEqual(check(made["oppen-prislapp-test.json"]), { kind: "store", errors: [], advice: [] });
  for (const name of ["priser.json", "priser-butik.json"]) {
    const { kind, errors } = check(made[`demobutik/${name}`]);
    assert.deepEqual({ kind, errors }, { kind: "prices", errors: [] });
    for (const { gtin } of JSON.parse(made[`demobutik/${name}`]).dataFeedElement) assert.ok(gtin === undefined || (isBarcode(gtin) && gtin.startsWith("952")));
  }
});

test("the made-up store cannot be taken for a real one", () => {
  assert.ok(!("oppen-prislapp.json" in made));
  assert.ok(!existsSync(new URL("../site/oppen-prislapp.json", import.meta.url)));
  for (const [path, text] of Object.entries(made)) {
    if (path.endsWith(".html")) assert.ok(text.includes("Påhittad butik") && text.includes("noindex"), path);
  }
});

test("every address in the made-up store leads to a file", () => {
  for (const [path, text] of Object.entries(made)) {
    for (const [, address] of text.matchAll(/https:\/\/prissignalen\.se\/(demobutik\/[^"<\s]+)/g)) assert.ok(address in made, `${path}: ${address}`);
  }
});
