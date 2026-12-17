import { notFound } from "next/navigation";
import { CheckoutPane } from "@/components/checkout-pane";
import { requireStudioSession } from "@/lib/server/auth";

export const metadata = { title: "Order Top Up · PapaStore Studio" };

export default async function GameOrderPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireStudioSession();
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) notFound();
  return <CheckoutPane key={slug} slug={slug} />;
}
