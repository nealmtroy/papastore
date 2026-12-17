import "server-only";
import { Pool } from "pg";
import { AppError } from "../errors";
import { databaseUrl } from "./config";
import { postgresConnection } from "./postgres-connection.mjs";

const globalDb = globalThis as typeof globalThis & { papastorePool?: Pool };

export function database() {
  const connection = databaseUrl();
  if (!connection) throw new AppError(503, "CONFIG_REQUIRED", "Database PapaStore belum dikonfigurasi.");
  globalDb.papastorePool ??= new Pool({
    ...postgresConnection(connection), max: 4, idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 5_000, query_timeout: 8_000,
  }).on("error", () => console.error("PapaStore idle database connection closed."));
  return globalDb.papastorePool;
}
