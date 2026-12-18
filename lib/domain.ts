import type { Intent, Order, Pricing } from "./models.ts";

export const emptyPricing: Pricing = { mode: "fixed", amount: 0, overrides: {} };

const rupiah = new Intl.NumberFormat("id-ID");
const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});

function roundedDivision(value: bigint, denominator: bigint) {
  return (value + denominator / 2n) / denominator;
}

export function minorUnits(value: string): bigint {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) throw new Error("Invalid price");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function sellPrice(cost: string, pricing: Pricing, id: string): number {
  if (Object.hasOwn(pricing.overrides, id)) return pricing.overrides[id];
  const costInMinor = minorUnits(cost);
  if (pricing.mode === "fixed") {
    return Number(roundedDivision(costInMinor, 100n)) + pricing.amount;
  }
  const multiplier = 10_000n + BigInt(Math.round(pricing.amount * 100));
  return Number(roundedDivision(costInMinor * multiplier, 1_000_000n));
}

export function formatRp(value: number | string) {
  return "Rp" + rupiah.format(Number(value));
}

export function formatWib(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : wib.format(date) + " WIB";
}

export function quoteTotal(unitPrice: string, quantity: number) {
  const minor = minorUnits(unitPrice) * BigInt(quantity);
  return String(minor / 100n) + "." + String(minor % 100n).padStart(2, "0");
}

export function getReceiptData(order: Order, retailTotal: number | null = null) {
  if (order.status !== "SUCCESS") throw new Error("Receipt tersedia setelah order sukses.");
  if (retailTotal !== null && (!Number.isSafeInteger(retailTotal) || retailTotal < 0 || retailTotal > 999_999_999_999)) {
    throw new Error("Isi total pelanggan dalam rupiah.");
  }
  if (order.partial && (order.delivered === null || order.failed === null)) {
    throw new Error("Rincian pengiriman sebagian belum tersedia.");
  }

  return {
    invoice: order.invoice, game: order.game, variant: order.variant,
    target: order.target, zone: order.zone, nickname: order.nickname,
    quantity: order.quantity, partial: order.partial, delivered: order.delivered,
    failed: order.failed, completedAt: order.completedAt ?? order.paidAt ?? order.createdAt,
    retailTotal,
  };
}

export function blocksDuplicate(intent: Intent) {
  return intent.state === "ready" || intent.state === "sending" || intent.state === "unknown";
}

export function pagesOf<T>(items: T[], pageSize: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += pageSize) {
    pages.push(items.slice(index, index + pageSize));
  }
  return pages;
}

export function safeName(value: string) {
  return value.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "papastore";
}
