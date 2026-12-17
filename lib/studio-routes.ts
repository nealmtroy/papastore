export const topupPath = "/dashboard";
export const gameOrderPrefix = topupPath + "/top-up/";
export const pricingPath = "/dashboard/list-harga";
export const ordersPath = "/dashboard/riwayat";
export const settingsPath = "/dashboard/pengaturan";

export function gameOrderPath(slug: string) {
  return gameOrderPrefix + encodeURIComponent(slug);
}

export function receiptPath(identifier: string) {
  return ordersPath + "?" + new URLSearchParams({ invoice: identifier });
}

export function isOrderIdentifier(value: string) {
  return value !== "." && value !== ".." && /^[^\u0000-\u001f\u007f/\\]{1,100}$/.test(value);
}
