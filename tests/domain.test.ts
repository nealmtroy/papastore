import assert from "node:assert/strict";
import test from "node:test";
import { formatWib, getReceiptData, pagesOf, quoteTotal, sellPrice } from "../lib/domain.ts";
import type { Order } from "../lib/models.ts";

test("harga manual mengalahkan markup, pembulatan dilakukan setelah markup", () => {
  assert.equal(sellPrice("19850.00", { mode: "fixed", amount: 2500, overrides: {} }, "86"), 22350);
  assert.equal(sellPrice("19850.00", { mode: "percent", amount: 12.5, overrides: {} }, "86"), 22331);
  assert.equal(sellPrice("101.49", { mode: "percent", amount: 1, overrides: {} }, "86"), 103);
  assert.equal(sellPrice("19850.00", { mode: "percent", amount: 12.5, overrides: { "86": 24000 } }, "86"), 24000);
  assert.equal(quoteTotal("19850.17", 3), "59550.51");
});

test("semua varian masuk ke halaman poster dalam urutan aslinya", () => {
  const items = Array.from({ length: 37 }, (_, index) => index);
  const pages = pagesOf(items, 14);
  assert.deepEqual(pages.map((page) => page.length), [14, 14, 9]);
  assert.deepEqual(pages.flat(), items);
  assert.deepEqual(pagesOf([], 14), []);
});

const order: Order = {
  invoice: "W24J-DEMO-42", reference: null, status: "SUCCESS", game: "Mobile Legends",
  variant: "86 Diamonds", target: "0001234", zone: "0012", nickname: null, quantity: 2,
  modal: "19850.00", partial: true, delivered: 1, failed: 1,
  createdAt: "2026-12-17T08:00:00Z", paidAt: "2026-12-17T08:01:00Z", completedAt: "2026-12-17T08:02:00Z",
};

test("receipt parsial memakai jumlah asli dan hanya total pelanggan", () => {
  const receipt = getReceiptData(order, 25000);
  assert.equal(receipt.target, "0001234");
  assert.equal(receipt.zone, "0012");
  assert.equal(receipt.nickname, null);
  assert.equal(receipt.delivered, 1);
  assert.equal(receipt.failed, 1);
  assert.equal(receipt.retailTotal, 25000);
  assert.equal(Object.hasOwn(receipt, "modal"), false);
  assert.match(formatWib(receipt.completedAt), /15[.:]02 WIB/);
  assert.throws(() => getReceiptData({ ...order, status: "PROCESSING" }, 25000));
  assert.throws(() => getReceiptData({ ...order, delivered: null }, 25000));
});

test("receipt menerima total kosong dan Rp0, serta menolak total yang tidak valid", () => {
  const receipt = getReceiptData(order);
  assert.equal(receipt.retailTotal, null);
  assert.equal(Object.hasOwn(receipt, "modal"), false);
  assert.equal(getReceiptData(order, 0).retailTotal, 0);
  assert.throws(() => getReceiptData(order, -1));
  assert.throws(() => getReceiptData(order, 12.5));
});
