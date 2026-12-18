import { isIP } from "node:net";
import { type NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { minorUnits } from "@/lib/domain";
import type { Pricing } from "@/lib/models";
import { orderFilter } from "@/lib/order-history";
import { isOrderIdentifier } from "@/lib/studio-routes";
import { changePassword, isSignedIn, signIn, signOut } from "@/lib/server/auth";
import { MAX_PASSWORD_LENGTH } from "@/lib/password";
import { normalizeRegion } from "@/lib/regions";
import { getTargetProduct, prepareCheckout, refreshCheckout, sendCheckout } from "@/lib/server/checkout";
import { getPricing, savePricing, unresolvedIntents } from "@/lib/server/store";
import { getInquiry, getOrder, getProduct, getWallet, listGames, listOrders } from "@/lib/server/warung";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ action: string[] }> };
type Input = Record<string, unknown>;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;
const intentPattern = /^PAPZ-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const variantPattern = /^[A-Za-z0-9_-]{1,100}$/;

function json(data: unknown, status = 200, retryAfter?: string) {
  const headers = new Headers({ "Cache-Control": "private, no-store, max-age=0" });
  if (retryAfter && /^\d{1,6}$/.test(retryAfter)) headers.set("Retry-After", retryAfter);
  return NextResponse.json(data, { status, headers });
}

function invalid(message = "Periksa detail yang diisi.") {
  return new AppError(400, "INVALID_INPUT", message);
}

function value(input: unknown, pattern: RegExp, message?: string) {
  if (typeof input !== "string" || !pattern.test(input)) throw invalid(message);
  return input;
}

function shortText(input: unknown, maxLength: number, trim = true) {
  if (typeof input !== "string" || input.length > maxLength) throw invalid();
  return trim ? input.trim() : input;
}

function integer(input: unknown, min: number, max: number) {
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input < min || input > max) throw invalid();
  return input;
}

function parseTarget(input: Input) {
  const target = shortText(input.target, 100);
  const zone = input.zone == null ? null : shortText(input.zone, 20) || null;
  if (target.length < 3 || /[\s\u0000-\u001f/<>]/.test(target) || (zone && /[\s\u0000-\u001f/<>]/.test(zone))) {
    throw invalid("Periksa format UID dan Zone.");
  }
  return { slug: value(input.slug, slugPattern), target, zone };
}

function parsePricing(input: Input): Pricing {
  if (input.mode !== "fixed" && input.mode !== "percent") throw invalid();
  const amount = input.amount;
  if (input.mode === "fixed") integer(amount, 0, 999_999_999);
  else if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 || amount > 1000 ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7) {
    throw invalid("Markup persen maksimal 1.000% dengan dua angka desimal.");
  }
  const overrides = input.overrides;
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) throw invalid();
  const entries = Object.entries(overrides);
  if (entries.length > 500) throw invalid();
  return {
    mode: input.mode, amount: amount as number,
    overrides: Object.fromEntries(entries.map(([id, amount]) => [
      value(id, variantPattern), integer(amount, 1, 999_999_999_999),
    ])),
  };
}

function checkedOrigin(request: NextRequest) {
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    const host = request.headers.get("host") ?? request.nextUrl.host;
    if (origin.host === host && ["https:", "http:"].includes(origin.protocol) &&
      (process.env.VERCEL_ENV === undefined || origin.protocol === "https:")) return;
  } catch {
    // Treat missing or malformed origins as cross-site requests.
  }
  throw new AppError(403, "INVALID_ORIGIN", "Permintaan harus berasal dari dashboard PapaStore.");
}

function clientAddress(request: NextRequest) {
  if (!process.env.VERCEL_ENV) return "local";
  const address = (request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-forwarded-for"))
    ?.split(",")[0].trim();
  return address && isIP(address) ? address : "vercel";
}

async function readBody(request: NextRequest): Promise<Input> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw invalid();
  const text = await request.text();
  if (text.length > 48_000) throw new AppError(413, "INPUT_TOO_LARGE", "Data yang dikirim terlalu besar.");
  try {
    const data: unknown = JSON.parse(text);
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Input;
  } catch {
    // Return the same validation error as a non-object JSON payload.
  }
  throw invalid();
}

function report(error: unknown) {
  if (error instanceof AppError) return json({ code: error.code, message: error.message }, error.status, error.retryAfter);
  console.error("PapaStore handler failed.", error instanceof Error ? error.name : "Unknown");
  return json({ code: "INTERNAL_ERROR", message: "Dashboard gagal memproses permintaan. Coba lagi." }, 500);
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    if (!await isSignedIn()) throw new AppError(401, "SESSION_REQUIRED", "Masuk lagi untuk melanjutkan.");
    const { action } = await params;
    const [route, key] = action;
    if (action.length > 2) throw new AppError(404, "NOT_FOUND", "Halaman tidak ditemukan.");
    const query = request.nextUrl.searchParams;
    const page = () => integer(Number(query.get("page") ?? "1"), 1, 10_000);

    if (route === "games" && !key) return json(await listGames(shortText(query.get("search") ?? "", 80), page()));
    if (route === "product" && key) return json(await getProduct(value(key, slugPattern)));
    if (route === "wallet" && !key) return json(await getWallet());
    if (route === "pricing" && key) return json(await getPricing(value(key, slugPattern)));
    if (route === "orders" && !key) {
      const filter = orderFilter(query.get("filter"));
      if (!filter) throw invalid("Filter order tidak valid.");
      const cursor = integer(Number(query.get("cursor") ?? "0"), 0, Number.MAX_SAFE_INTEGER);
      return json(await listOrders(page(), filter, cursor));
    }
    if (route === "orders" && key && key !== "." && key !== "..") {
      if (!isOrderIdentifier(key)) throw invalid("Nomor invoice atau referensi tidak valid.");
      return json(await getOrder(key));
    }
    if (route === "pending" && !key) return json(await unresolvedIntents());
    throw new AppError(404, "NOT_FOUND", "Halaman tidak ditemukan.");
  } catch (error) {
    return report(error);
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    checkedOrigin(request);
    const { action } = await params;
    const [route, key] = action;
    if (action.length > 2) throw new AppError(404, "NOT_FOUND", "Halaman tidak ditemukan.");
    if (route === "login" && !key) {
      const input = await readBody(request);
      await signIn(shortText(input.username, 120), shortText(input.password, MAX_PASSWORD_LENGTH, false), clientAddress(request));
      return json({ ok: true });
    }
    if (!await isSignedIn()) throw new AppError(401, "SESSION_REQUIRED", "Masuk lagi untuk melanjutkan.");
    if (route === "logout" && !key) {
      await signOut();
      return json({ ok: true });
    }

    const input = await readBody(request);
    if (route === "password" && !key) {
      await changePassword(
        shortText(input.currentPassword, MAX_PASSWORD_LENGTH, false),
        shortText(input.newPassword, MAX_PASSWORD_LENGTH, false),
        shortText(input.confirmation, MAX_PASSWORD_LENGTH, false),
      );
      return json({ ok: true });
    }
    if (route === "pricing" && key) {
      const slug = value(key, slugPattern);
      const pricing = parsePricing(input);
      await savePricing(slug, pricing);
      return json(pricing);
    }
    if (route === "inquiry" && !key) {
      const target = parseTarget(input);
      await getTargetProduct(target);
      return json(await getInquiry(target.slug, target.target, target.zone));
    }
    if (route === "checkout" && key === "prepare") {
      const target = parseTarget(input);
      const variantId = value(input.variantId, variantPattern);
      const quantity = integer(input.quantity, 1, 100_000);
      const reference = "PAPZ-" + value(input.requestId, uuidPattern);
      const seenPrice = shortText(input.seenPrice, 16);
      try { minorUnits(seenPrice); } catch { throw invalid("Harga varian tidak valid."); }
      const manualRegion = normalizeRegion(input.manualRegion);
      if (input.manualRegion != null && !manualRegion) throw invalid("Region akun tidak valid.");
      const paymentMethod = input.paymentMethod ?? "BALANCE";
      if (paymentMethod !== "BALANCE" && paymentMethod !== "QRIS") throw invalid("Metode pembayaran tidak valid.");
      return json(await prepareCheckout(
        reference, { ...target, variantId, quantity }, input.allowManual === true, seenPrice, manualRegion, paymentMethod,
      ));
    }
    if (route === "checkout" && key === "refresh") {
      return json(await refreshCheckout(value(input.id, intentPattern)));
    }
    if (route === "checkout" && key === "send") {
      return json(await sendCheckout(value(input.id, intentPattern), input.retry === true));
    }
    throw new AppError(404, "NOT_FOUND", "Halaman tidak ditemukan.");
  } catch (error) {
    return report(error);
  }
}
