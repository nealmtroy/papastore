import { OrdersPane } from "@/components/orders-pane";
import { requireStudioSession } from "@/lib/server/auth";

export const metadata = { title: "Riwayat & Receipt · PapaStore Studio" };

export default async function OrdersPage() {
  await requireStudioSession();
  return <OrdersPane />;
}
