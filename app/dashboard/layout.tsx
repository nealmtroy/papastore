import type { ReactNode } from "react";
import { Studio } from "@/components/studio";
import { requireStudioSession, studioUsername } from "@/lib/server/auth";
import { isDemo } from "@/lib/server/config";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  await requireStudioSession();
  return <Studio demo={isDemo()} username={studioUsername()}>{children}</Studio>;
}
