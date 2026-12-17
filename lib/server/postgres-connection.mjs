import { readFileSync } from "node:fs";
import { join } from "node:path";

/** @param {string} connectionString */
export function postgresConnection(connectionString) {
  const url = URL.parse(connectionString);
  const supabase = url && (
    url.hostname.endsWith(".pooler.supabase.com") ||
    (url.hostname.startsWith("db.") && url.hostname.endsWith(".supabase.co"))
  );
  if (!supabase) return { connectionString };

  if (url.searchParams.has("sslrootcert")) {
    url.searchParams.set("sslmode", "verify-full");
    return { connectionString: url.href };
  }

  // SSL options in a pg connection URL override the supplied SSL configuration.
  url.searchParams.delete("ssl");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.href,
    ssl: {
      ca: readFileSync(join(process.cwd(), "db", "supabase-ca.crt"), "utf8"),
      rejectUnauthorized: true,
    },
  };
}
