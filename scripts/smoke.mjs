import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = new URL(process.env.PAPASTORE_SMOKE_URL ?? "http://127.0.0.1:3000");
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) {
  throw new Error("Run this checkout smoke test against a local demo server.");
}
let cookie = "";

async function api(path, { body, status = 200, origin = base.origin, authenticated = true } = {}) {
  const response = await fetch(new URL("/api/studio/" + path, base), {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    headers: {
      ...(body && { "Content-Type": "application/json", Origin: origin }),
      ...(authenticated && cookie && { Cookie: cookie }),
    },
  });
  const result = await response.json();
  assert.equal(response.status, status, path + ": " + JSON.stringify(result));
  return { result, response };
}

const loginPage = await fetch(new URL("/login", base));
assert.match(await loginPage.text(), /papastore-demo-2026/, "Requires demo fixture.");
const dashboardRoutes = [
  ["/dashboard", "Top Up Game"],
  ["/dashboard/list-harga", "List Harga"],
  ["/dashboard/riwayat?invoice=W24J-DEMO-0002", "Riwayat Order"],
  ["/dashboard/pengaturan", "Pengaturan"],
];
for (const [path] of dashboardRoutes) {
  const protectedPage = await fetch(new URL(path, base), { redirect: "manual" });
  assert.match(protectedPage.headers.get("location") ?? "", /\/login$/);
}
await api("games", { status: 401, authenticated: false });
await api("login", { status: 401, body: { username: "demo", password: "incorrect" } });
const login = await api("login", { body: { username: "demo", password: "papastore-demo-2026" } });
assert.match(login.response.headers.get("set-cookie"), /HttpOnly/i);
cookie = login.response.headers.get("set-cookie").split(";")[0];
for (const [path, title] of dashboardRoutes) {
  const dashboard = await fetch(new URL(path, base), { headers: { Cookie: cookie } });
  assert.equal(dashboard.status, 200);
  const html = await dashboard.text();
  assert.match(html, /Simulasi/);
  assert.match(html, new RegExp("<h1[^>]*>" + title + "</h1>"));
}
for (const [filter, invoice] of [
  ["success", "W24J-DEMO-0001"], ["partial", "W24J-DEMO-0002"], ["cancelled", "W24J-DEMO-0003"],
]) {
  const { result } = await api("orders?filter=" + filter);
  assert.deepEqual(result.items.map((order) => order.invoice), [invoice]);
  assert.equal(result.hasMore, false);
}
await api("logout", { status: 403, body: {}, origin: "https://example.com" });
const passwordChange = {
  currentPassword: "wrong-current-password", newPassword: "demo-new-password", confirmation: "demo-new-password",
};
await api("password", { status: 401, body: passwordChange, authenticated: false });
await api("password", { status: 403, body: passwordChange, origin: "https://example.com" });
assert.equal((await api("password", { status: 400, body: passwordChange })).result.code, "WRONG_CURRENT_PASSWORD");

const catalog = (await api("games?search=mobile")).result;
assert.ok(catalog.items.some((game) => game.slug === "mobile-legends"));
const game = (await api("product/mobile-legends")).result;
const variant = game.variants.find((item) => item.id === "mobile-legends-2");
assert.ok(variant.available);
const settings = { mode: "percent", amount: 12.5, overrides: { [variant.id]: 25_000 } };
const oldSettings = (await api("pricing/mobile-legends")).result;
await api("pricing/mobile-legends", { body: settings });
assert.deepEqual((await api("pricing/mobile-legends")).result, settings);
await api("pricing/mobile-legends", { body: oldSettings });

const random = randomUUID().replace(/\D/g, "").slice(0, 8).padEnd(8, "7");
const selection = {
  slug: game.slug, target: "00" + random + "4", zone: "02001",
  variantId: variant.id, quantity: 1, seenPrice: variant.price,
};
const check = (target, more = {}) => api("inquiry", { body: { ...selection, target }, ...more });
assert.equal((await check("1230", { status: 404 })).result.code, "TARGET_NOT_FOUND");
assert.equal((await check("1231")).result.status, "unavailable");
assert.equal((await check("1232")).result.countryOrigin, "ID");
assert.equal((await check("1237")).result.countryOrigin, "PH");
assert.equal((await check("1238")).result.countryOrigin, null);

const prepare = (target, changes = {}, status = 200) => api("checkout/prepare", {
  body: { ...selection, target, requestId: randomUUID(), ...changes }, status,
});
const send = (id, options = {}) => api("checkout/send", { body: { id, retry: false, ...options } });
const failed = await prepare("1231", {}, 409);
assert.equal(failed.result.code, "MANUAL_CONFIRMATION_REQUIRED");
assert.equal((await prepare("1231", { allowManual: true }, 409)).result.code, "REGION_REQUIRED");
assert.equal((await prepare("1231", { allowManual: true, manualRegion: "ID" })).result.data.verification, "unavailable");
assert.equal((await prepare("1237", { manualRegion: "ID" }, 409)).result.code, "REGION_MISMATCH");
assert.equal((await prepare("1238", { manualRegion: "ID" })).result.data.accountRegion, "ID");
const globalVariant = game.variants.find((item) => item.region?.code === "GLOBAL");
assert.equal((await prepare("1232", { variantId: globalVariant.id, seenPrice: globalVariant.price }, 409)).result.code, "REGION_MISMATCH");
assert.equal((await prepare(selection.target, { seenPrice: "1" }, 409)).result.code, "PRICE_CHANGED");

const before = Number((await api("wallet")).result.balance);
const confirmation = (await prepare(selection.target)).result;
const duplicateDraft = (await prepare(selection.target)).result;
const sends = await Promise.all([send(confirmation.id), send(confirmation.id)]);
assert.ok(sends.some(({ result }) => result.state === "unknown"));
assert.ok(sends.every(({ result }) => result.id === confirmation.id));
const conflict = await api("checkout/send", { body: { id: duplicateDraft.id, retry: false }, status: 409 });
assert.equal(conflict.result.code, "ORDER_STILL_UNRESOLVED");
const pending = (await api("pending")).result;
assert.ok(pending.some((intent) => intent.id === confirmation.id));
const recovery = (await api("checkout/refresh", { body: { id: confirmation.id } })).result;
assert.equal(recovery.state, "placed");
assert.equal(recovery.order.reference, confirmation.id);
assert.equal(recovery.order.target, selection.target);
assert.equal(recovery.order.zone, selection.zone);
await send(confirmation.id, { retry: true });
const after = Number((await api("wallet")).result.balance);
assert.equal(before - after, Number(variant.price), "Balance is charged only once.");
const sameOrder = (await api("orders/" + confirmation.id)).result;
assert.equal(sameOrder.invoice, recovery.order.invoice);
assert.equal(Object.hasOwn(sameOrder, "credentials"), false);
assert.equal((await api("orders/W24J-DEMO-0002")).result.partial, true);

for (const [ending, code] of [["5", "PRICE_CHANGED"], ["6", "INSUFFICIENT_BALANCE"]]) {
  const intent = (await prepare("00" + random + ending)).result;
  const result = (await send(intent.id)).result;
  assert.equal(result.state, "rejected");
  assert.equal(result.error, code);
}
const logout = await api("logout", { body: {} });
assert.match(logout.response.headers.get("set-cookie"), /Max-Age=0|Expires=Thu, 01 Jan 1970/i);
await api("orders", { status: 401, authenticated: false });
console.log("Demo smoke passed: auth, pricing, verification, stale quote, balance, idempotency, timeout recovery, receipts.");
