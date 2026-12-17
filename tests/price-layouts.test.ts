import assert from "node:assert/strict";
import test from "node:test";
import { arenaSectionHeight, arenaTable, buildPricePages, defaultPriceLayout, priceLayouts } from "../lib/price-layouts.ts";

test("marketplace games open with the reference layout and other games still have all layout options", () => {
  assert.equal(defaultPriceLayout("mobile-legends"), "arena-single");
  assert.equal(defaultPriceLayout("magic-chess-go-go"), "arena-grid");
  assert.equal(defaultPriceLayout("fc-mobile"), "arena-sections");
  assert.equal(defaultPriceLayout("other-game"), "classic");
  assert.equal(priceLayouts.length, 4);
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
});

test("every arena layout paginates without repeating or losing rows or exceeding its artwork area", () => {
  const rows = Array.from({ length: 83 }, (_, index) => ({
    name: [index + " Diamonds", index + " Silver", index + " FC Points", index + " Weekly Pass"][index % 4],
    amount: index * 1000 + 10,
  }));
  for (const { id } of priceLayouts) {
    if (id === "classic") continue;
    const pages = buildPricePages(rows, id);
    const actual = pages.flat(2).flatMap((section) => section.rows);
    assert.deepEqual(actual.map((row) => row.amount).sort((a, b) => a - b), rows.map((row) => row.amount));
    for (const page of pages) {
      const height = page.reduce((sum, section) => sum + arenaSectionHeight(id, section.rows.length), 0) +
        arenaTable.gap * (page.length - 1);
      assert.ok(height <= arenaTable.bottom - arenaTable.top);
    }
  }
});
