export type Money = string;

export type Game = {
  slug: string;
  name: string;
  available: boolean;
  hasZone: boolean;
  targetLabel: string;
  zoneLabel: string;
  iconUrl?: string;
};

export type Variant = {
  id: string;
  name: string;
  price: Money;
  available: boolean;
  min: number;
  max: number;
  position: number;
  region?: VariantRegion;
};

export type VariantRegion = {
  code: string | null;
  label: string | null;
  supported: string[];
  excluded: string[];
};

export type Product = Game & { variants: Variant[] };
export type Page<T> = { items: T[]; page: number; hasMore: boolean };

export type Pricing = {
  mode: "fixed" | "percent";
  amount: number;
  overrides: Record<string, number>;
};

export type Wallet = { balance: Money; remaining: Money | null };

export type PaymentMethod = "BALANCE" | "QRIS";

export type QrisPayment = {
  payload: string | null;
  url: string | null;
  expiresAt: string | null;
};

export type Order = {
  invoice: string;
  reference: string | null;
  status: string;
  game: string;
  variant: string;
  target: string;
  zone: string | null;
  nickname: string | null;
  quantity: number;
  modal: Money;
  partial: boolean;
  delivered: number | null;
  failed: number | null;
  createdAt: string;
  paidAt: string | null;
  completedAt: string | null;
  paymentMethod?: PaymentMethod;
  qris?: QrisPayment | null;
};

export type OrderHistoryPage = Page<Order> & { nextCursor?: number | null };

export type Inquiry = {
  status: "verified" | "unavailable"; nickname: string | null; note: string | null; countryOrigin: string | null;
};

export type Selection = {
  slug: string;
  variantId: string;
  target: string;
  zone: string | null;
  quantity: number;
};

export type Checkout = Selection & {
  game: string;
  variant: string;
  unitPrice: Money;
  nickname: string | null;
  verification: Inquiry["status"];
  accountRegion?: string | null;
  paymentMethod?: PaymentMethod;
};

export type IntentState = "ready" | "sending" | "unknown" | "placed" | "rejected";

export type Intent = {
  id: string;
  data: Checkout;
  state: IntentState;
  order: Order | null;
  error: string | null;
  createdAt: string;
};
