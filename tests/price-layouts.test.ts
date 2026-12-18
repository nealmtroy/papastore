import assert from "node:assert/strict";
import test from "node:test";
import { buildPricePages, defaultPriceLayout, priceLayoutInfo, priceLayouts, priceSectionHeight, priceTable } from "../lib/price-layouts.ts";

test("marketplace games open with the reference layout and other games still have all layout options", () => {
  assert.equal(defaultPriceLayout("mobile-legends"), "arena-single");
  assert.equal(defaultPriceLayout("magic-chess-go-go"), "arena-grid");
  assert.equal(defaultPriceLayout("fc-mobile"), "arena-sections");
  assert.equal(defaultPriceLayout("other-game"), "classic");
  assert.equal(priceLayoutInfo("editorial").height, 1350);
  assert.equal(priceLayoutInfo("neon-grid").height, 1350);
  assert.equal(priceLayoutInfo("story-blue").height, 1920);
});

test("grouped layouts separate currencies from passes and first recharge rows", () => {
  const rows = [
    { name: "Weekly Diamond Pass", amount: 27000 }, { name: "86 Diamond", amount: 21000 },
    { name: "100 FC Points", amount: 19000 }, { name: "99 Silver", amount: 21000 },
    { name: "500+500 Diamonds (First Recharge)", amount: 160000 },
  ];
  const section = buildPricePages(rows, "arena-grid").flat();
  assert.deepEqual(section.map((entry) => [entry.group, entry.rows.map((row) => row.name)]), [
    ["points", ["100 FC Points"]], ["silver", ["99 Silver"]], ["diamonds", ["86 Diamond"]],
    ["passes", ["Weekly Diamond Pass", "500+500 Diamonds (First Recharge)"]],
  ]);
  for (const layout of ["editorial", "neon-grid", "story-blue"] as const) {
    assert.deepEqual(buildPricePages(rows, layout).flat().map(({ group }) => group), ["passes", "points", "silver", "diamonds"]);
  }
});

test("every grouped layout paginates without repeating or losing rows or exceeding its artwork area", () => {
  const rows = Array.from({ length: 83 }, (_, index) => ({
    name: [index + " Diamonds", index + " Silver", index + " FC Points", index + " Weekly Pass"][index % 4],
    amount: index * 1000 + 10,
  }));
  for (const { id } of priceLayouts) {
    if (id === "classic") continue;
    const table = priceTable(id);
    const pages = buildPricePages(rows, id);
    const actual = pages.flat(2).flatMap((section) => section.rows);
    assert.deepEqual(actual.map((row) => row.amount).sort((a, b) => a - b), rows.map((row) => row.amount));
    for (const page of pages) {
      const height = page.reduce((sum, section) => sum + priceSectionHeight(id, section.rows.length), 0) +
        table.gap * (page.length - 1);
      assert.ok(height <= table.bottom - table.top);
    }
  }
});
