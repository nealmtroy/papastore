import "server-only";
import { createHash, createHmac, randomBytes, scrypt as deriveKey, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppError } from "../errors";
import { clearLoginAttempts, getPasswordHash, recordLoginAttempt, savePasswordHash } from "./store";
import { isDemo } from "./config";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../password";

const scrypt = promisify(deriveKey);
const sessionSeconds = 8 * 60 * 60;
const cookieName = "papastore_session";
const demoHash = "papastore-local-demo:52071510701f58f0211a24eb95560c123972a70c3908c93ebdfc253a62cb55d8e5fea4b30def3f50378f83da3cfc1aba3d5aaecf58684d9975d8704d9f86320d";

export function studioUsername() {
  return process.env.PAPASTORE_USERNAME ?? (isDemo() ? "demo" : "");
}

async function credentials() {
  const username = studioUsername();
  const secret = process.env.PAPASTORE_SESSION_SECRET ?? (isDemo() ? "papastore-demo-secret-only-for-preview" : "");
  if (!username || secret.length < 32) return null;
  const stored = await getPasswordHash(username);
  const passwordHash = stored ?? process.env.PAPASTORE_PASSWORD_HASH ?? (isDemo() ? demoHash : "");
  const [salt, expected] = passwordHash.split(":");
  if (!salt || !/^[0-9a-f]{128}$/i.test(expected ?? "")) return null;
  return { username, salt, expected, secret, passwordHash, stored };
}

type Credentials = NonNullable<Awaited<ReturnType<typeof credentials>>>;

export async function showDemoLogin() {
  if (!isDemo()) return false;
  const config = await credentials();
  return config?.username === "demo" && config.passwordHash === demoHash;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function sessionKey(config: Pick<Credentials, "secret" | "username" | "passwordHash">) {
  return createHmac("sha256", config.secret).update(config.username).update("\0").update(config.passwordHash).digest();
}

function sign(body: string, key: Buffer) {
  return createHmac("sha256", key).update(body).digest();
}

export async function isSignedIn() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || token.length > 160) return false;
  const [expires, signature, ...extra] = token.split(".");
  if (extra.length || !/^\d{10}$/.test(expires) || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? "")) return false;
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return false;
  const config = await credentials();
  if (!config) return false;
  const expected = sign(expires, sessionKey(config));
  const actual = Buffer.from(signature, "base64url");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function requireStudioSession() {
  if (!await isSignedIn()) redirect("/login");
}

async function configuredCredentials() {
  const config = await credentials();
  if (!config) throw new AppError(503, "CONFIG_REQUIRED", "Login PapaStore belum dikonfigurasi.");
  return config;
}

async function passwordMatches(password: string, config: Credentials) {
  const actual = await scrypt(password, config.salt, 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(config.expected, "hex"));
}

async function issueSession(config: Pick<Credentials, "secret" | "username" | "passwordHash">) {
  const expires = String(Math.floor(Date.now() / 1000) + sessionSeconds);
  const signature = sign(expires, sessionKey(config)).toString("base64url");
  (await cookies()).set(cookieName, expires + "." + signature, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: sessionSeconds,
  });
}

export async function signIn(username: string, password: string, clientAddress: string) {
  const config = await configuredCredentials();
  const clientKey = createHmac("sha256", config.secret).update(clientAddress).digest("hex");
  const count = await recordLoginAttempt(clientKey);
  if (count > 6) throw new AppError(429, "LOGIN_RATE_LIMIT", "Terlalu banyak percobaan. Coba lagi dalam 15 menit.");

  const validPassword = await passwordMatches(password, config);
  const validUser = timingSafeEqual(digest(username), digest(config.username));
  if (!validUser || !validPassword) {
    throw new AppError(401, "INVALID_LOGIN", "Username atau password salah.");
  }

  await clearLoginAttempts(clientKey);
  await issueSession(config);
}

export async function changePassword(current: string, next: string, confirmation: string) {
  if (next.length < MIN_PASSWORD_LENGTH || next.length > MAX_PASSWORD_LENGTH || !next.trim()) {
    throw new AppError(400, "INVALID_NEW_PASSWORD", "Gunakan password baru minimal " + MIN_PASSWORD_LENGTH + " karakter.");
  }
  if (next !== confirmation) throw new AppError(400, "PASSWORD_MISMATCH", "Konfirmasi password baru tidak cocok.");
  if (next === current) throw new AppError(400, "PASSWORD_REUSED", "Password baru harus berbeda dari password sekarang.");

  const config = await configuredCredentials();
  const attemptKey = createHmac("sha256", config.secret).update("change-password\0" + config.username).digest("hex");
  const count = await recordLoginAttempt(attemptKey);
  if (count > 6) throw new AppError(429, "PASSWORD_RATE_LIMIT", "Terlalu banyak percobaan. Coba lagi dalam 15 menit.");
  if (!await passwordMatches(current, config)) {
    throw new AppError(400, "WRONG_CURRENT_PASSWORD", "Password sekarang salah.");
  }

  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(next, salt, 64) as Buffer;
  const passwordHash = salt + ":" + hash.toString("hex");
  await clearLoginAttempts(attemptKey);
  if (!await savePasswordHash(config.username, config.stored, passwordHash)) {
    throw new AppError(409, "PASSWORD_CHANGED", "Password sudah berubah. Masuk lagi dengan password terbaru.");
  }
  await issueSession({ ...config, passwordHash });
}

export async function signOut() {
  (await cookies()).delete(cookieName);
}
