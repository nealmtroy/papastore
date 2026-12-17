import "server-only";
import { randomUUID } from "node:crypto";
import { DatabaseError } from "pg";
import { emptyPricing } from "../domain";
import { AppError } from "../errors";
import type { Checkout, Intent, IntentState, Order, Pricing } from "../models";
import { database } from "./db";
import { databaseUrl, isDemo } from "./config";

type Row = {
  id: string; data: Checkout; state: IntentState; order_data: Order | null;
  error_code: string | null; created_at: Date; lease_token: string | null; lease_until: Date | null;
};
type DemoStore = {
  intents: Map<string, Row>; pricing: Map<string, Pricing>;
  attempts: Map<string, { count: number; until: number }>;
  passwords?: Map<string, string>;
};
const globalStore = globalThis as typeof globalThis & { papastoreStore?: DemoStore };
const memory: DemoStore = globalStore.papastoreStore ??= { intents: new Map(), pricing: new Map(), attempts: new Map() };
const leaseMs = 35_000;
const confirmationMs = 5 * 60_000;

function useMemory() {
  return isDemo() && !databaseUrl();
}

export async function getPasswordHash(username: string): Promise<string | null> {
  if (useMemory()) return memory.passwords?.get(username) ?? null;
  const { rows } = await database().query<{ password_hash: string }>(
    "SELECT password_hash FROM studio_credentials WHERE username = $1", [username],
  );
  return rows[0]?.password_hash ?? null;
}

export async function savePasswordHash(username: string, previous: string | null, hash: string) {
  if (useMemory()) {
    const passwords = memory.passwords ??= new Map();
    if ((passwords.get(username) ?? null) !== previous) return false;
    passwords.set(username, hash);
    return true;
  }
  const result = previous === null
    ? await database().query(
      "INSERT INTO studio_credentials (username, password_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING", [username, hash],
    )
    : await database().query(
      "UPDATE studio_credentials SET password_hash = $2 WHERE username = $1 AND password_hash = $3", [username, hash, previous],
    );
  return result.rowCount === 1;
}

function mapIntent(row: Row): Intent {
  const expiredLease = row.state === "sending" && (row.lease_until?.getTime() ?? 0) <= Date.now();
  return {
    id: row.id, data: row.data, state: expiredLease ? "unknown" : row.state,
    order: row.order_data, error: row.error_code, createdAt: row.created_at.toISOString(),
  };
}

function duplicateInProgress() {
  return new AppError(409, "ORDER_STILL_UNRESOLVED", "Masih ada order dengan detail ini. Cek referensinya di Riwayat.");
}

export async function getPricing(slug: string) {
  if (useMemory()) return memory.pricing.get(slug) ?? emptyPricing;
  const { rows } = await database().query<{ settings: Pricing }>(
    "SELECT settings FROM pricing_rules WHERE product_slug = $1", [slug],
  );
  return rows[0]?.settings ?? emptyPricing;
}

export async function savePricing(slug: string, pricing: Pricing) {
  if (useMemory()) {
    memory.pricing.set(slug, pricing);
    return;
  }
  await database().query(
    "INSERT INTO pricing_rules (product_slug, settings) VALUES ($1, $2) " +
    "ON CONFLICT (product_slug) DO UPDATE SET settings = excluded.settings, updated_at = now()",
    [slug, JSON.stringify(pricing)],
  );
}

export async function recordLoginAttempt(client: string) {
  if (useMemory()) {
    const now = Date.now();
    for (const [key, attempt] of memory.attempts) {
      if (attempt.until <= now) memory.attempts.delete(key);
    }
    const attempt = memory.attempts.get(client) ?? { count: 0, until: now + 15 * 60_000 };
    attempt.count += 1;
    memory.attempts.set(client, attempt);
    return attempt.count;
  }
  const { rows } = await database().query<{ attempt_count: number }>(
    "INSERT INTO login_attempts (client_key, attempt_count, expires_at) VALUES ($1, 1, now() + interval '15 minutes') " +
    "ON CONFLICT (client_key) DO UPDATE SET " +
    "attempt_count = CASE WHEN login_attempts.expires_at <= now() THEN 1 ELSE LEAST(login_attempts.attempt_count + 1, 100) END, " +
    "expires_at = CASE WHEN login_attempts.expires_at <= now() THEN excluded.expires_at ELSE login_attempts.expires_at END " +
    "RETURNING attempt_count", [client],
  );
  return rows[0].attempt_count;
}

export async function clearLoginAttempts(client: string) {
  if (useMemory()) {
    memory.attempts.delete(client);
    return;
  }
  await database().query("DELETE FROM login_attempts WHERE client_key = $1 OR expires_at <= now()", [client]);
}

export async function prepareIntent(id: string, data: Checkout): Promise<Intent> {
  if (useMemory()) {
    if (!memory.intents.has(id)) {
      memory.intents.set(id, {
        id, data, state: "ready", order_data: null, error_code: null,
        created_at: new Date(), lease_token: null, lease_until: null,
      });
    }
  } else {
    await database().query("INSERT INTO order_intents (id, data) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [id, JSON.stringify(data)]);
  }

  const intent = await getIntent(id);
  if (!intent) throw new Error("Checkout reference was not saved.");
  return intent;
}

export async function getIntent(id: string): Promise<Intent | null> {
  const row = useMemory() ? memory.intents.get(id) :
    (await database().query<Row>("SELECT * FROM order_intents WHERE id = $1", [id])).rows[0];
  return row ? mapIntent(row) : null;
}

export async function unresolvedIntents(): Promise<Intent[]> {
  if (useMemory()) {
    return Array.from(memory.intents.values()).reverse().filter((row) => ["sending", "unknown"].includes(row.state))
      .slice(0, 50).map(mapIntent);
  }
  const { rows } = await database().query<Row>(
    "SELECT * FROM order_intents WHERE state IN ('sending', 'unknown') ORDER BY created_at DESC LIMIT 50",
  );
  return rows.map(mapIntent);
}

export async function claimIntent(id: string, retry: boolean): Promise<string | null> {
  const token = randomUUID();

  if (useMemory()) {
    const row = memory.intents.get(id);
    const now = Date.now();
    if (!row) return null;
    const maySend = !retry && row.state === "ready" && row.created_at.getTime() > now - confirmationMs;
    const mayRetry = retry && ["sending", "unknown"].includes(row.state) && (row.lease_until?.getTime() ?? 0) <= now;
    if (!maySend && !mayRetry) return null;
    const { variantId, target, zone, quantity } = row.data;
    const duplicate = Array.from(memory.intents.values()).some((other) => other.id !== id &&
      ["sending", "unknown"].includes(other.state) && other.data.variantId === variantId &&
      other.data.target === target && other.data.zone === zone && other.data.quantity === quantity);
    if (duplicate) throw duplicateInProgress();
    row.state = "sending";
    row.lease_token = token;
    row.lease_until = new Date(now + leaseMs);
    return token;
  }

  try {
    const result = await database().query(
      "UPDATE order_intents SET state = 'sending', lease_token = $2, " +
      "lease_until = now() + make_interval(secs => $3) WHERE id = $1 AND " +
      "((NOT $4::boolean AND state = 'ready' AND created_at > now() - make_interval(secs => $5)) OR " +
      "($4::boolean AND state IN ('sending', 'unknown') AND (lease_until IS NULL OR lease_until <= now()))) RETURNING id",
      [id, token, leaseMs / 1000, retry, confirmationMs / 1000],
    );
    return result.rowCount ? token : null;
  } catch (error) {
    if (error instanceof DatabaseError && error.constraint === "order_intents_active_target") throw duplicateInProgress();
    throw error;
  }
}

export async function finishIntent(id: string, token: string, state: IntentState, order: Order | null, error: string | null) {
  if (useMemory()) {
    const row = memory.intents.get(id);
    if (row?.lease_token === token) {
      Object.assign(row, { state, order_data: order, error_code: error, lease_token: null, lease_until: null });
    }
    return;
  }
  await database().query(
    "UPDATE order_intents SET state = $3, order_data = $4, error_code = $5, lease_token = NULL, lease_until = NULL " +
    "WHERE id = $1 AND lease_token = $2",
    [id, token, state, order ? JSON.stringify(order) : null, error],
  );
}

export async function resolveIntent(id: string, order: Order) {
  if (useMemory()) {
    const row = memory.intents.get(id);
    if (row && ["sending", "unknown", "placed"].includes(row.state)) {
      Object.assign(row, { state: "placed", order_data: order, error_code: null, lease_token: null, lease_until: null });
    }
    return;
  }
  await database().query(
    "UPDATE order_intents SET state = 'placed', order_data = $2, error_code = NULL, lease_token = NULL, lease_until = NULL " +
    "WHERE id = $1 AND state IN ('sending', 'unknown', 'placed')", [id, JSON.stringify(order)],
  );
}
