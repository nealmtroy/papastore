import "server-only";

export function isDemo() {
  return process.env.PAPASTORE_DEMO === "1" &&
    (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview");
}

export function databaseUrl() {
  return isDemo() ? process.env.PAPASTORE_DEMO_DATABASE_URL : process.env.DATABASE_URL;
}
