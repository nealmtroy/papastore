import assert from "node:assert/strict";
import test from "node:test";
import type { Variant } from "../lib/models.ts";
import { availableRegions, normalizeRegion, variantRegion, variantsForRegion } from "../lib/regions.ts";

function sku(id: string, extraMeta?: unknown, available = true): Variant {
  return { id, name: id, price: "1000", available, min: 1, max: 10, position: 0, region: variantRegion(extraMeta) };
}

const variants = [
  sku("indonesia", { region: " ID ", region_label: "Indonesia", supported_regions: ["id"] }),
  sku("cross-region", { region: "MY", supported_regions: [" MY ", "id", "ID"] }),
  sku("excluded", { region: "ID", supported_regions: ["ID"], excluded_regions: [" id "] }),
  sku("global", { region: "GLOBAL", supported_regions: ["GLOBAL"], excluded_regions: ["id"] }),
  sku("philippines", { region: "PH", supported_regions: ["PH"] }),
  sku("unscoped"),
  sku("sold-out", { region: "ID" }, false),
];

test("indonesian accounts match region and support lists, with exclusions taking precedence", () => {
  assert.equal(normalizeRegion("indonesia"), "ID");
  assert.equal(normalizeRegion("xx"), null);
  assert.deepEqual(variantsForRegion(variants, "ID").map((item) => item.id), ["indonesia", "cross-region"]);
  assert.deepEqual(variantsForRegion(variants, "PH").map((item) => item.id), ["philippines"]);
  assert.deepEqual(variantsForRegion(variants, "TH"), []);
});

test("global-only catalogues reject excluded countries and keep unrestricted products usable", () => {
  const global = [sku("global", { region: "GLOBAL", supported_regions: ["GLOBAL"] }),
    sku("blocked", { region: "GLOBAL", excluded_regions: ["ID"] })];
  assert.deepEqual(variantsForRegion(global, "ID").map((item) => item.id), ["global"]);
  assert.deepEqual(variantsForRegion(global, "GLOBAL").map((item) => item.id), ["global", "blocked"]);
  assert.deepEqual(variantsForRegion([sku("unscoped")], "ID").map((item) => item.id), ["unscoped"]);
});

test("unknown country does not expose regional variants without a selection", () => {
  assert.deepEqual(variantsForRegion(variants, null).map((item) => item.id), ["unscoped"]);
  assert.deepEqual(availableRegions(variants).map(([code]) => code), ["ID", "GLOBAL", "MY", "PH"]);
});
