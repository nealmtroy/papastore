import type { Variant, VariantRegion } from "./models.ts";

export function normalizeRegion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  if (code === "IDN" || code === "INDONESIA") return "ID";
  return /^[A-Z][A-Z0-9_-]{1,15}$/.test(code) && !["UNKNOWN", "UNSPECIFIED", "XX", "ZZ"].includes(code) ? code : null;
}

function codes(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.map(normalizeRegion).filter((code) => code !== null))] : [];
}

export function variantRegion(metadata: unknown): VariantRegion | undefined {
  if (!metadata || typeof metadata !== "object") return;
  const info = metadata as Record<string, unknown>;
  const code = normalizeRegion(info.region);
  const label = typeof info.region_label === "string" ? info.region_label.trim() || null : null;
  const supported = codes(info.supported_regions);
  const excluded = codes(info.excluded_regions);
  if (code || supported.length || excluded.length) return { code, label, supported, excluded };
}

export function isVariantInRegion(variant: Variant, region: string | null) {
  const metadata = variant.region;
  if (!region) return !metadata;
  if (!metadata || metadata.excluded.includes(region)) return false;
  return metadata.code === region || metadata.supported.includes(region);
}

export function variantsForRegion(variants: Variant[], region: string | null) {
  const available = variants.filter((variant) => variant.available);
  const exact = available.filter((variant) => isVariantInRegion(variant, region));
  if (!region || exact.length) return exact;

  const hasSpecificRegions = variants.some((variant) =>
    [variant.region?.code, ...(variant.region?.supported ?? [])].some((code) => code && code !== "GLOBAL"));
  if (hasSpecificRegions) return [];

  // An explicitly global catalogue can serve the account unless its country is excluded.
  return available.filter((variant) => !variant.region?.excluded.includes(region) &&
    (!variant.region || isVariantInRegion(variant, "GLOBAL") || (!variant.region.code && !variant.region.supported.length)));
}

export function availableRegions(variants: Variant[]) {
  const regions = new Map<string, string>();
  for (const variant of variants) {
    const info = variant.region;
    if (!variant.available || !info) continue;
    for (const code of new Set([info.code, ...info.supported])) {
      if (!code || info.excluded.includes(code)) continue;
      if (!regions.has(code)) regions.set(code, info.code === code && info.label ? info.label : regionName(code));
    }
  }
  return [...regions].sort(([left], [right]) => left === "ID" ? -1 : right === "ID" ? 1 : left.localeCompare(right));
}

const countryNames = new Intl.DisplayNames("id", { type: "region" });

export function regionName(code: string) {
  return /^[A-Z]{2}$/.test(code) ? countryNames.of(code) ?? code : code === "GLOBAL" ? "Global" : code;
}
