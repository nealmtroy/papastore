import "server-only";
import { AppError } from "../errors";

type DemoOrder = Record<string, unknown>;
type DemoState = { orders: Map<string, DemoOrder>; balance: number; unknown: Set<string> };
const globalDemo = globalThis as typeof globalThis & { papastoreDemo?: DemoState };
const state = globalDemo.papastoreDemo ??= { orders: new Map(), balance: 2_500_000, unknown: new Set() };

const gameData = [
  { slug: "mobile-legends", name: "Mobile Legends: Bang Bang", has_zone_id: true, items: [
    ["Weekly Diamond Pass", 27_500], ["86 Diamonds", 19_850], ["172 Diamonds", 39_650],
    ["257 Diamonds", 59_000], ["344 Diamonds", 78_900], ["514 Diamonds", 116_800],
    ["706 Diamonds", 157_100], ["878 Diamonds", 195_900], ["1.050 Diamonds", 235_700],
    ["1.412 Diamonds", 310_000], ["2.195 Diamonds", 490_000], ["2.904 Diamonds", 635_000],
    ["3.688 Diamonds", 800_000], ["5.539 Diamonds", 1_150_000],
    ["7.159 Diamonds", 1_450_000], ["9.288 Diamonds", 1_900_000],
  ] as [string, number][] },
  { slug: "fc-mobile", name: "EA SPORTS FC Mobile", has_zone_id: false,
    items: [
      ["499 Silver", 49_750], ["999 Silver", 98_500], ["1.999 Silver", 196_800], ["39 Silver", 5_700],
      ["99 Silver", 13_900], ["4.999 Silver", 474_500], ["9.999 Silver", 958_000],
      ["40 FC Points", 5_900], ["100 FC Points", 13_950], ["520 FC Points", 50_100], ["1.070 FC Points", 99_000],
      ["2.200 FC Points", 197_000], ["5.750 FC Points", 474_900], ["12.000 FC Points", 959_900],
    ] as [string, number][] },
  { slug: "free-fire", name: "Free Fire", has_zone_id: false,
    items: [["70 Diamonds", 9_800], ["140 Diamonds", 19_600], ["355 Diamonds", 47_500]] as [string, number][] },
  { slug: "magic-chess-go-go", name: "Magic Chess: Go Go", has_zone_id: true,
    items: [
      ["28 Diamonds", 7_600], ["44 Diamonds", 12_100], ["59 Diamonds", 17_900], ["85 Diamonds", 23_700],
      ["170 Diamonds", 46_000], ["240 Diamonds", 65_000], ["296 Diamonds", 79_000], ["408 Diamonds", 109_000],
      ["568 Diamonds", 151_000], ["875 Diamonds", 235_000], ["2.010 Diamonds", 525_000], ["4.830 Diamonds", 1_260_000],
      ["Weekly Card", 29_500], ["500+500 Diamonds (First Recharge)", 159_900],
    ] as [string, number][] },
];

const catalog = gameData.map(({ items, ...game }) => ({
  ...game,
  category_type: "GAME", is_available: true, target_input_label: "UID", zone_input_label: "Zone ID",
  variants: items.map(([name, price], index) => ({
    sku_id: game.slug + "-" + (index + 1), display_name: name, price: price.toFixed(2),
    is_available: index !== 15, min_qty: 1, max_qty: 5, display_order: index,
    extra_meta: game.slug === "mobile-legends" && index === 13 ? {
      region: "GLOBAL", supported_regions: ["GLOBAL"], excluded_regions: ["ID"],
    } : game.slug === "mobile-legends" && index === 14 ? {
      region: "PH", supported_regions: ["PH"], excluded_regions: [],
    } : { region: "ID", supported_regions: ["ID"], excluded_regions: [] },
  })),
}));

function placedOrder(input: Record<string, unknown>, invoice: string, game: string, variant: string) {
  const target = String(input.target_id);
  const now = new Date().toISOString();
  const completed = !target.endsWith("3");
  return {
    invoice_number: invoice, external_ref_id: input.external_ref_id, category_type: "GAME",
    product_name: game, variant_name: variant, status: completed ? "SUCCESS" : "PROCESSING",
    target_id: target, target_zone_id: input.target_zone_id,
    target_nickname: target.endsWith("1") ? null : "PaPz · " + target.slice(-4),
    quantity: Number(input.quantity), final_amount: (Number(input.quoted_unit_price) * Number(input.quantity)).toFixed(2),
    payment_method: "BALANCE",
    is_partial: false, successful_quantity: completed ? Number(input.quantity) : null,
    failed_quantity: completed ? 0 : null, created_at: now, paid_at: now, completed_at: completed ? now : null,
  };
}

let seed = state.orders.get("demo-001");
if (!seed) {
  seed = placedOrder({
    external_ref_id: "demo-001", target_id: "001234567890", target_zone_id: "2001", quantity: 1, quoted_unit_price: 19_850,
  }, "W24J-DEMO-0001", "Mobile Legends: Bang Bang", "86 Diamonds");
  state.orders.set("demo-001", seed);
  state.orders.set("demo-partial", {
    ...seed, invoice_number: "W24J-DEMO-0002", external_ref_id: "demo-partial",
    quantity: 2, is_partial: true, successful_quantity: 1, failed_quantity: 1,
  });
  state.orders.set("demo-cancelled", {
    ...seed, invoice_number: "W24J-DEMO-0003", external_ref_id: "demo-cancelled", status: "FAILED",
    paid_at: null, completed_at: null, successful_quantity: null, failed_quantity: null,
    failure_reason: "Transaksi dibatalkan atas permintaan pembeli",
    payment_method: "QRIS", payment_details: { payment_status: "CANCELED" },
  });
}

export async function demoRequest(path: string, options: { body?: object; key?: string; query?: Record<string, string | number> }) {
  const input = (options.body ?? {}) as Record<string, unknown>;
  if (path === "/profile") return { balance: state.balance.toFixed(2), daily_spend_remaining: null, scopes: ["order:balance", "order:qris"] };
  if (path === "/catalog/products") {
    const query = String(options.query?.search ?? "").toLowerCase();
    return { items: catalog.filter((game) => game.name.toLowerCase().includes(query)), has_more: false };
  }
  if (path.startsWith("/catalog/products/")) {
    const game = catalog.find((item) => item.slug === decodeURIComponent(path.split("/").at(-1)!));
    if (game) return game;
  }
  if (path === "/inquiry/game") {
    const target = String(input.target_id);
    if (target.endsWith("0")) throw new AppError(404, "TARGET_NOT_FOUND", "UID tidak ditemukan.");
    if (target.endsWith("1")) return { success: true, verified: false, note: "Checker sedang tidak tersedia di simulasi." };
    return {
      success: true, verified: true, nickname: "PaPz · " + target.slice(-4),
      country_origin: target.endsWith("7") ? "PH" : target.endsWith("8") ? null : "ID",
    };
  }
  if (path === "/orders" && options.body) {
    const id = options.key ?? "";
    const existing = state.orders.get(id);
    if (existing) return existing;

    const game = catalog.find((item) => item.variants.some((sku) => sku.sku_id === input.sku_variant_id));
    const variant = game?.variants.find((sku) => sku.sku_id === input.sku_variant_id);
    if (!game || !variant?.is_available) throw new AppError(404, "SKU_NOT_FOUND", "Varian sudah tidak tersedia.");
    if (Number(input.quoted_unit_price) !== Number(variant.price) || String(input.target_id).endsWith("5")) {
      throw new AppError(409, "PRICE_CHANGED", "Harga berubah. Siapkan ulang pesanan.");
    }

    const invoice = "W24J-DEMO-" + String(state.orders.size + 1).padStart(4, "0");
    const order: DemoOrder = placedOrder(input, invoice, game.name, variant.display_name);
    if (input.payment_method === "QRIS") {
      Object.assign(order, {
        status: "UNPAID", paid_at: null, completed_at: null, successful_quantity: null, failed_quantity: null,
        payment_method: "QRIS", final_amount: (Number(order.final_amount) + 500).toFixed(2),
        payment_details: { qr_string: "PAPASTORE DEMO " + invoice, payment_status: "PENDING" },
        expired_at: new Date(Date.now() + 15 * 60_000).toISOString(),
      });
    } else {
      if (Number(order.final_amount) > state.balance || String(input.target_id).endsWith("6")) {
        throw new AppError(400, "INSUFFICIENT_BALANCE", "Saldo Warung24jam tidak cukup.");
      }
      state.balance -= Number(order.final_amount);
    }
    state.orders.set(id, order);
    if (String(input.target_id).endsWith("4") && !state.unknown.has(id)) {
      state.unknown.add(id);
      throw new AppError(504, "UPSTREAM_UNREACHABLE", "Warung24jam belum merespons. Coba cek lagi.");
    }
    return order;
  }
  if (path === "/orders") {
    const page = Number(options.query?.page ?? 1);
    const limit = Number(options.query?.limit ?? 20);
    const status = options.query?.status;
    const items = Array.from(state.orders.values()).filter((order) => !status || order.status === status).reverse();
    return { items: items.slice((page - 1) * limit, page * limit), has_more: page * limit < items.length };
  }
  if (path.startsWith("/orders/")) {
    const id = decodeURIComponent(path.split("/").at(-1)!);
    const order = state.orders.get(id) ?? Array.from(state.orders.values()).find((item) => item.invoice_number === id);
    if (order) {
      if (order.payment_method === "QRIS" && order.status === "UNPAID" &&
        String(order.target_id).endsWith("2") && Date.now() >= Date.parse(String(order.created_at)) + 25_000) {
        const paid = new Date().toISOString();
        Object.assign(order, {
          status: "SUCCESS", paid_at: paid, completed_at: paid, successful_quantity: order.quantity, failed_quantity: 0,
          payment_details: { payment_status: "PAID" },
        });
      }
      return order;
    }
  }
  throw new AppError(404, "UPSTREAM_404", "Data tidak ditemukan di Warung24jam.");
}
