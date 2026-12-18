export const receiptLayouts = [
  { id: "gold", name: "Tiket Emas" },
  { id: "minimal", name: "Minimal" },
  { id: "midnight", name: "Midnight" },
] as const;

export type ReceiptLayout = (typeof receiptLayouts)[number]["id"];
