import { readFile } from "node:fs/promises";
import pg from "pg";
import { postgresConnection } from "../lib/server/postgres-connection.mjs";

const demo = process.env.PAPASTORE_DEMO === "1";
const variable = demo ? "PAPASTORE_DEMO_DATABASE_URL" : "DATABASE_URL";
const migrationUrl = demo ? undefined : process.env.DATABASE_MIGRATION_URL;
const connectionString = migrationUrl || process.env[variable];
if (!connectionString) {
  throw new Error("Set " + variable + (demo ? "" : " or DATABASE_MIGRATION_URL") + " before migrating.");
}

const client = new pg.Client({ ...postgresConnection(connectionString), connectionTimeoutMillis: 10_000 });
const migration = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
await client.connect();
try {
  await client.query("BEGIN");
  await client.query(migration);
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
console.log("PapaStore database schema ready.");
