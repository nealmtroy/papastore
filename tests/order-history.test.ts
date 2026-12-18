import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../lib/models.ts";
import { matchesOrderFilter, orderStatus, scanOrderHistory } from "../lib/order-history.ts";

const sample: Order = {
  invoice: "", reference: null, status: "SUCCESS", game: "Mobile Legends", variant: "86 Diamonds",
  target: "1234", zone: null, nickname: null, quantity: 1, modal: "19850.00", partial: false,
  delivered: 1, failed: 0, createdAt: "2026-12-17T08:00:00Z", paidAt: null, completedAt: null,
};

test("status pembatalan Warung24jam dipisahkan dari order yang gagal", () => {
  assert.equal(orderStatus("FAILED", "CANCELED", ""), "CANCELLED");
  assert.equal(orderStatus("FAILED", "", "Transaksi dibatalkan atas permintaan pembeli"), "CANCELLED");
  assert.equal(orderStatus("FAILED", "PAID", "Top-up gagal"), "FAILED");
  assert.equal(matchesOrderFilter({ status: "FAILED", partial: false }, "cancelled"), false);
  assert.equal(matchesOrderFilter({ status: "SUCCESS", partial: true }, "success"), false);
  assert.equal(matchesOrderFilter({ status: "SUCCESS", partial: true }, "partial"), true);
});

test("filter berhasil sebagian melanjutkan pencarian lintas halaman dan menjaga urutan order", async () => {
  const orders = Array.from({ length: 430 }, (_, index) =>
    ({ ...sample, invoice: String(index), partial: index >= 315 && index % 2 === 1 }));
  const load = async (page: number, limit: number) =>
    ({ items: orders.slice((page - 1) * limit, page * limit), hasMore: page * limit < orders.length });
  const seen: Order[] = [];
  let cursor: number | null = 0;
  while (cursor !== null) {
    const result = await scanOrderHistory(load, "partial", cursor);
    assert.ok(result.nextCursor === null || result.nextCursor > cursor);
    assert.ok(result.items.length <= 20);
    seen.push(...result.items);
    cursor = result.nextCursor;
  }
  assert.deepEqual(seen, orders.filter((order) => order.partial));
});
