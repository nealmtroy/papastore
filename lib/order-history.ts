import type { Order } from "./models.ts";

export const orderFilters = [
  { id: "all", label: "Semua" },
  { id: "success", label: "Berhasil" },
  { id: "cancelled", label: "Dibatalkan" },
  { id: "partial", label: "Berhasil sebagian" },
] as const;

export type OrderFilter = (typeof orderFilters)[number]["id"];

export function orderFilter(value: string | null): OrderFilter | undefined {
  return value === null ? "all" : orderFilters.find(({ id }) => id === value)?.id;
}

export function orderStatus(status: string, paymentStatus: string, failureReason: string) {
  if (status === "CANCELED" || (status === "FAILED" && (
    ["CANCELED", "CANCELLED"].includes(paymentStatus) || /^Transaksi dibatalkan\b/i.test(failureReason)
  ))) return "CANCELLED";
  return status;
}

export function matchesOrderFilter(order: Pick<Order, "status" | "partial">, filter: OrderFilter) {
  if (filter === "all") return true;
  if (filter === "cancelled") return order.status === "CANCELLED";
  return order.status === "SUCCESS" && order.partial === (filter === "partial");
}

type HistoryBatch = { items: Order[]; hasMore: boolean };

export async function scanOrderHistory(
  load: (page: number, limit: number) => Promise<HistoryBatch>,
  filter: Exclude<OrderFilter, "all">,
  cursor: number,
) {
  const batchSize = 100;
  const matches: Order[] = [];
  for (let batch = 0; batch < 3; batch += 1) {
    const offset = cursor % batchSize;
    const { items, hasMore } = await load(Math.floor(cursor / batchSize) + 1, batchSize);
    for (const order of items.slice(offset)) {
      if (matchesOrderFilter(order, filter)) {
        if (matches.length === 20) return { items: matches, nextCursor: cursor };
        matches.push(order);
      }
      cursor += 1;
    }
    if (!hasMore || items.length < batchSize) return { items: matches, nextCursor: null };
  }
  return { items: matches, nextCursor: cursor };
}
