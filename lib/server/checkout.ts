import "server-only";
import { AppError } from "../errors";
import { minorUnits } from "../domain";
import type { Checkout, Intent, PaymentMethod, Selection, Variant } from "../models";
import { availableRegions, variantsForRegion } from "../regions";
import { claimIntent, finishIntent, getIntent, prepareIntent, resolveIntent, unresolvedIntents } from "./store";
import { checkQrisScope, createOrder, getInquiry, getOrder, getProduct, getWallet } from "./warung";

const ambiguous = new Set([
  "IDEMPOTENCY_IN_PROGRESS", "ORDER_CONFLICT", "PAYMENT_IN_PROGRESS", "PAYMENT_STATUS_UNKNOWN",
  "IDEMPOTENCY_CONFLICT", "BALANCE_CHECKOUT_IN_PROGRESS",
]);

export async function getTargetProduct(selection: Pick<Selection, "slug" | "target" | "zone">) {
  const product = await getProduct(selection.slug);
  if (product.hasZone && !selection.zone) {
    throw new AppError(400, "ZONE_REQUIRED", "Isi " + product.zoneLabel + " dulu.");
  }
  if (!product.hasZone && selection.zone) throw new AppError(400, "ZONE_UNEXPECTED", "Game ini tidak memakai Zone.");
  return product;
}

function validateVariant(variant: Variant | undefined, quantity: number): asserts variant is Variant {
  if (!variant?.available) throw new AppError(409, "SKU_NOT_FOUND", "Varian sudah tidak tersedia.");
  if (quantity < variant.min || quantity > variant.max) {
    throw new AppError(400, "INVALID_QUANTITY", "Pilih jumlah antara " + variant.min + " dan " + variant.max + ".");
  }
}

function sameOrderTarget(a: Selection, b: Selection) {
  return a.variantId === b.variantId && a.slug === b.slug && a.target === b.target && a.zone === b.zone &&
    a.quantity === b.quantity;
}

function sameCheckout(data: Checkout, selection: Selection, seenPrice: string, paymentMethod: PaymentMethod) {
  return sameOrderTarget(data, selection) && minorUnits(data.unitPrice) === minorUnits(seenPrice) &&
    (data.paymentMethod ?? "BALANCE") === paymentMethod;
}

export async function prepareCheckout(
  id: string, selection: Selection, allowManual: boolean, seenPrice: string, manualRegion: string | null, paymentMethod: PaymentMethod,
) {
  const previous = await getIntent(id);
  if (previous) {
    if (!sameCheckout(previous.data, selection, seenPrice, paymentMethod)) {
      throw new AppError(409, "LOCAL_REFERENCE_CONFLICT", "Siapkan referensi baru untuk detail order yang berubah.");
    }
    if (previous.state === "ready" && previous.data.accountRegion === undefined) {
      throw new AppError(409, "CONFIRMATION_EXPIRED", "Cek akun lagi sebelum menyiapkan pesanan.");
    }
    return previous;
  }

  const product = await getTargetProduct(selection);
  const variant = product.available ? product.variants.find((item) => item.id === selection.variantId) : undefined;
  validateVariant(variant, selection.quantity);
  if (minorUnits(seenPrice) !== minorUnits(variant.price)) {
    throw new AppError(409, "PRICE_CHANGED", "Harga modal berubah. Muat ulang varian dan periksa harga terbaru.");
  }

  const awaiting = (await unresolvedIntents()).find((item) => sameOrderTarget(item.data, selection));
  if (awaiting) {
    throw new AppError(409, "ORDER_STILL_UNRESOLVED", "Masih ada order dengan detail ini. Cek referensinya di Riwayat.");
  }

  const [inquiry, wallet] = await Promise.all([
    getInquiry(selection.slug, selection.target, selection.zone),
    paymentMethod === "BALANCE" ? getWallet() : checkQrisScope(),
  ]);
  if (inquiry.status === "unavailable" && !allowManual) {
    throw new AppError(409, "MANUAL_CONFIRMATION_REQUIRED", "Checker tidak tersedia. Cek UID dan Zone, lalu konfirmasi manual.");
  }
  const accountRegion = inquiry.countryOrigin ?? manualRegion;
  const offeredRegions = availableRegions(product.variants);
  if (offeredRegions.length && !accountRegion) {
    throw new AppError(409, "REGION_REQUIRED", "Region belum terdeteksi. Pilih region akun sebelum memesan.");
  }
  if (!variantsForRegion(product.variants, accountRegion).some((item) => item.id === variant.id)) {
    throw new AppError(409, "REGION_MISMATCH", "Nominal tidak tersedia untuk region akun. Cek akun dan pilih nominal lagi.");
  }
  if (wallet) {
    const total = minorUnits(variant.price) * BigInt(selection.quantity);
    if (total > minorUnits(wallet.balance)) throw new AppError(400, "INSUFFICIENT_BALANCE", "Saldo Warung24jam tidak cukup.");
    if (wallet.remaining !== null && total > minorUnits(wallet.remaining)) {
      throw new AppError(403, "DAILY_SPEND_LIMIT_EXCEEDED", "Pesanan melebihi sisa limit belanja harian.");
    }
  }

  const intent = await prepareIntent(id, {
    ...selection, game: product.name, variant: variant.name, unitPrice: variant.price,
    nickname: inquiry.nickname, verification: inquiry.status, accountRegion, paymentMethod,
  });
  if (!sameCheckout(intent.data, selection, seenPrice, paymentMethod)) {
    throw new AppError(409, "LOCAL_REFERENCE_CONFLICT", "Detail order berubah. Siapkan ulang konfirmasi.");
  }
  return intent;
}

async function requiredIntent(id: string) {
  const intent = await getIntent(id);
  if (!intent) throw new AppError(404, "INTENT_NOT_FOUND", "Referensi order tidak ditemukan.");
  return intent;
}

export async function refreshCheckout(id: string): Promise<Intent> {
  const intent = await requiredIntent(id);
  if (!["sending", "unknown", "placed"].includes(intent.state)) return intent;
  try {
    const order = await getOrder(intent.order?.invoice ?? id);
    if (order.reference !== id) throw new AppError(502, "UPSTREAM_FORMAT", "Referensi order Warung24jam tidak cocok.");
    await resolveIntent(id, order);
  } catch (error) {
    if (!(error instanceof AppError && error.status === 404 && !intent.order)) throw error;
  }
  return requiredIntent(id);
}

export async function sendCheckout(id: string, retry: boolean) {
  const intent = retry ? await refreshCheckout(id) : await requiredIntent(id);
  if (intent.state === "placed" || intent.state === "rejected") return intent;
  if (intent.state === "ready" && intent.data.accountRegion === undefined) {
    throw new AppError(409, "CONFIRMATION_EXPIRED", "Cek akun lagi sebelum menyiapkan pesanan.");
  }

  const token = await claimIntent(id, retry);
  if (!token) {
    const latest = await requiredIntent(id);
    if (!retry && latest.state === "ready") {
      throw new AppError(409, "CONFIRMATION_EXPIRED", "Konfirmasi kedaluwarsa. Siapkan ulang pesanan.");
    }
    return latest;
  }

  let result;
  try {
    result = await createOrder(id, intent.data);
    if (result.reference !== id) throw new AppError(502, "UPSTREAM_FORMAT", "Referensi order Warung24jam tidak cocok.");
  } catch (error) {
    const code = error instanceof AppError ? error.code : "UPSTREAM_UNKNOWN";
    const status = error instanceof AppError ? error.status : 500;
    const safeRejection = [400, 401, 403, 404, 409, 422, 429].includes(status) && !ambiguous.has(code) &&
      (!retry || ["PRICE_CHANGED", "SKU_NOT_FOUND", "INSUFFICIENT_BALANCE"].includes(code));
    await finishIntent(id, token, safeRejection ? "rejected" : "unknown", null, code);
    return requiredIntent(id);
  }

  await finishIntent(id, token, "placed", result, null);
  return requiredIntent(id);
}
