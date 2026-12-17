import { PricingPane } from "@/components/pricing-pane";
import { requireStudioSession } from "@/lib/server/auth";

export const metadata = { title: "List Harga · PapaStore Studio" };

export default async function PricingPage() {
  await requireStudioSession();
  return <PricingPane />;
}
