import "server-only";
import { AppError } from "../errors";
import { minorUnits } from "../domain";
import type { Checkout, Game, Inquiry, Order, OrderHistoryPage, Page, Product, Variant, Wallet } from "../models";
import { orderStatus, scanOrderHistory, type OrderFilter } from "../order-history";
import { normalizeRegion, variantRegion } from "../regions";
import { isDemo } from "./config";
import { demoRequest } from "./demo";

const base = "https://api.warung24jam.app/api/partner/v1";
const publicGameCatalog = "https://api.warung24jam.app/api/v1/catalog/products?category_type=GAME";
const artworkOrigin = "https://warung24jam.app";
const messages: Record<string, string> = {
  PRICE_CHANGED: "Harga berubah. Siapkan ulang pesanan untuk melihat harga terbaru.",
  INSUFFICIENT_BALANCE: "Saldo Warung24jam tidak cukup.",
  DAILY_SPEND_LIMIT_EXCEEDED: "Limit belanja harian API key sudah tercapai.",
  SKU_NOT_FOUND: "Varian sudah tidak tersedia. Muat ulang katalog.",
  REGION_MISMATCH: "Nominal tidak mendukung region akun yang terverifikasi.",
  SCOPE_REQUIRED: "Izin API key Warung24jam belum lengkap.",
  UNAUTHORIZED: "API key Warung24jam tidak valid atau sudah dicabut.",
  IP_FORBIDDEN: "Alamat IP server belum masuk allowlist API key Warung24jam.",
  RATE_LIMIT_EXCEEDED: "Batas permintaan Warung24jam tercapai. Coba lagi sebentar.",
};

type RequestOptions = { body?: object; key?: string; query?: Record<string, string | number> };
type Json = Record<string, unknown>;

function obj(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError(502, "UPSTREAM_FORMAT", "Respons Warung24jam tidak dapat dibaca.");
  }
  return value as Json;
}

function str(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function optional(value: unknown) {
  return str(value) || null;
}

function number(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : fallback;
}

function rows(value: unknown) {
  if (!Array.isArray(value)) throw new AppError(502, "UPSTREAM_FORMAT", "Daftar Warung24jam tidak dapat dibaca.");
  return value.map(obj);
}

function money(value: unknown) {
  const result = typeof value === "number" ? value.toFixed(2) : str(value);
  try {
    minorUnits(result);
    return result;
  } catch {
    throw new AppError(502, "UPSTREAM_FORMAT", "Nilai rupiah dari Warung24jam tidak valid.");
  }
}

async function request(path: string, options: RequestOptions = {}): Promise<Json> {
  if (isDemo()) return obj(await demoRequest(path, options));
  const apiKey = process.env.WARUNG24JAM_API_KEY;
  if (!apiKey) throw new AppError(503, "CONFIG_REQUIRED", "API key Warung24jam belum dikonfigurasi.");

  const url = new URL(base + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value));
  }

  const headers = new Headers({ Accept: "application/json", Authorization: "Bearer " + apiKey });
  if (options.key) headers.set("Idempotency-Key", options.key);
  if (options.body) headers.set("Content-Type", "application/json");

  let response: Response;
  let data: Json;
  try {
    response = await fetch(url, {
      method: options.body ? "POST" : "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    const payload: unknown = await response.json().catch(() => null);
    data = payload && typeof payload === "object" && !Array.isArray(payload) ? obj(payload) : {};
  } catch {
    throw new AppError(504, "UPSTREAM_UNREACHABLE", "Warung24jam belum merespons. Coba cek lagi.");
  }

  if (!response.ok) {
    const code = response.status === 403 && /IP allowlist/i.test(str(data.detail)) ? "IP_FORBIDDEN" :
      str(data.code, response.status === 429 ? "RATE_LIMIT_EXCEEDED" : "UPSTREAM_" + response.status);
    const message = messages[code] ??
      (response.status === 404 ? "Data tidak ditemukan di Warung24jam." : "Permintaan ditolak atau sedang diproses oleh Warung24jam.");
    throw new AppError(response.status, code, message, response.headers.get("Retry-After") ?? undefined);
  }
  return data;
}

function mapGame(data: Json): Game {
  if (data.category_type !== "GAME" || !str(data.slug)) {
    throw new AppError(404, "GAME_NOT_FOUND", "Game tidak ditemukan.");
  }
  return {
    slug: str(data.slug), name: str(data.name, str(data.slug)), available: data.is_available === true,
    hasZone: data.has_zone_id === true, targetLabel: str(data.target_input_label, "UID") || "UID",
    zoneLabel: str(data.zone_input_label, "Zone ID") || "Zone ID",
  };
}

function publicGameIcon(game: Json) {
  for (const value of [game.full_icon_url, game.icon_url, game.full_banner_url, game.banner_url]) {
    if (typeof value !== "string" || !value.trim()) continue;
    try {
      const url = new URL(value, artworkOrigin);
      if (url.origin === artworkOrigin && !url.username && !url.password) return url.href;
    } catch { /* Try the next artwork field if a URL is malformed. */ }
  }
}

async function getPublicGameIcons() {
  const icons = new Map<string, string>();
  try {
    // The public catalog supplies artwork. Availability and pricing still come from the Partner API.
    const response = await fetch(publicGameCatalog, {
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    if (!response.ok) return icons;
    for (const game of rows(await response.json())) {
      const slug = str(game.slug);
      const icon = publicGameIcon(game);
      if (slug && icon) icons.set(slug, icon);
    }
  } catch { /* Missing artwork must not block the game picker. */ }
  return icons;
}

function mapVariant(data: Json): Variant {
  if (!str(data.sku_id)) throw new AppError(502, "UPSTREAM_FORMAT", "Varian dari Warung24jam tidak valid.");
  return {
    id: str(data.sku_id), name: str(data.display_name) || str(data.name, "Varian"),
    price: money(data.price), available: data.is_available === true,
    min: Math.max(1, number(data.min_qty, 1)), max: number(data.max_qty, 1),
    position: number(data.display_order, 0),
    region: variantRegion(data.extra_meta),
  };
}

function qrisDetails(data: Json) {
  if (data.payment_method !== "QRIS" || data.status !== "UNPAID" || data.paid_at) return null;
  const details = data.payment_details == null ? {} : obj(data.payment_details);
  if (details.payment_status && !["PENDING", "UNPAID"].includes(str(details.payment_status))) return null;

  const payload = optional(details.qr_string);
  const url = URL.parse(str(details.payment_url));
  return {
    payload: payload && new TextEncoder().encode(payload).length <= 2000 ? payload : null,
    url: url?.protocol === "https:" && !url.username && !url.password ? url.href : null,
    expiresAt: optional(data.expired_at),
  };
}

function mapOrder(data: Json, includePayment = true): Order {
  if (data.category_type !== "GAME") {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order game tidak ditemukan.");
  }
  if (!str(data.invoice_number) || !str(data.status)) {
    throw new AppError(502, "UPSTREAM_FORMAT", "Status order Warung24jam belum dapat dibaca.");
  }
  const payment = data.payment_details == null ? {} : obj(data.payment_details);
  return {
    invoice: str(data.invoice_number), reference: optional(data.external_ref_id),
    status: orderStatus(str(data.status), str(payment.payment_status), str(data.failure_reason)),
    game: str(data.product_name), variant: str(data.variant_name),
    target: str(data.target_id), zone: optional(data.target_zone_id), nickname: optional(data.target_nickname),
    quantity: number(data.quantity, 1), modal: money(data.final_amount), partial: data.is_partial === true,
    delivered: typeof data.successful_quantity === "number" ? data.successful_quantity : null,
    failed: typeof data.failed_quantity === "number" ? data.failed_quantity : null,
    createdAt: str(data.created_at), paidAt: optional(data.paid_at), completedAt: optional(data.completed_at),
    paymentMethod: data.payment_method === "QRIS" ? "QRIS" : data.payment_method === "BALANCE" ? "BALANCE" : undefined,
    qris: includePayment ? qrisDetails(data) : undefined,
  };
}

export async function listGames(search: string, page: number): Promise<Page<Game>> {
  const [data, icons] = await Promise.all([
    request("/catalog/products", { query: { category_type: "GAME", search, page, limit: 40 } }),
    getPublicGameIcons(),
  ]);
  const items = rows(data.items).map((item) => {
    const game = mapGame(item);
    return { ...game, iconUrl: icons.get(game.slug) };
  });
  return { items, page, hasMore: data.has_more === true };
}

export async function getProduct(slug: string): Promise<Product> {
  const data = await request("/catalog/products/" + encodeURIComponent(slug));
  return { ...mapGame(data), variants: rows(data.variants).map(mapVariant) };
}

export async function getWallet(): Promise<Wallet> {
  const data = await request("/profile");
  return { balance: money(data.balance), remaining: data.daily_spend_remaining == null ? null : money(data.daily_spend_remaining) };
}

export async function checkQrisScope() {
  const profile = await request("/profile");
  if (!Array.isArray(profile.scopes) || !profile.scopes.includes("order:qris")) {
    throw new AppError(403, "QRIS_SCOPE_REQUIRED", "Aktifkan izin order:qris untuk API key PapaStore di panel Developer Warung24jam.");
  }
}

export async function getInquiry(slug: string, target: string, zone: string | null): Promise<Inquiry> {
  let data: Json;
  try {
    data = await request("/inquiry/game", {
      body: { game_slug: slug, target_id: target, target_zone_id: zone },
    });
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      throw new AppError(404, "TARGET_NOT_FOUND", "Akun game tidak ditemukan. Periksa UID dan Zone.");
    }
    throw error;
  }

  const nickname = optional(data.nickname);
  if (data.success === true && data.verified === true && nickname) {
    return { status: "verified", nickname, note: null, countryOrigin: normalizeRegion(data.country_origin) };
  }
  if (data.success === true && data.verified === false) {
    return { status: "unavailable", nickname: null, note: optional(data.note), countryOrigin: null };
  }
  if (data.success === false) {
    throw new AppError(422, "TARGET_CHECK_FAILED", "UID dan Zone belum lolos pengecekan akun.");
  }
  throw new AppError(502, "UPSTREAM_FORMAT", "Hasil pengecekan akun tidak dapat dibaca.");
}

export async function listOrders(page: number, filter: OrderFilter, cursor: number): Promise<OrderHistoryPage> {
  async function load(upstreamPage: number, limit: number) {
    const query: Record<string, string | number> = { category_type: "GAME", page: upstreamPage, limit };
    if (filter === "success" || filter === "partial") query.status = "SUCCESS";
    const data = await request("/orders", { query });
    return { items: rows(data.items).map((item) => mapOrder(item, false)), hasMore: data.has_more === true };
  }
  if (filter === "all") return { page, ...await load(page, 20) };
  const result = await scanOrderHistory(load, filter, cursor);
  return { page, hasMore: result.nextCursor !== null, ...result };
}

export async function getOrder(identifier: string): Promise<Order> {
  return mapOrder(await request("/orders/" + encodeURIComponent(identifier)));
}

export async function createOrder(id: string, input: Checkout): Promise<Order> {
  const data = await request("/orders", {
    key: id,
    body: {
      external_ref_id: id, payment_method: input.paymentMethod ?? "BALANCE", sku_variant_id: input.variantId,
      target_id: input.target, target_zone_id: input.zone, quantity: input.quantity,
      quoted_unit_price: input.unitPrice,
    },
  });
  if (data.category_type !== "GAME") {
    throw new AppError(502, "UPSTREAM_FORMAT", "Kategori order dari Warung24jam tidak cocok.");
  }
  return mapOrder(data);
}
