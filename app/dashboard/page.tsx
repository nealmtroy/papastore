import { requireStudioSession } from "@/lib/server/auth";
import { GamePicker } from "@/components/game-picker";

export default async function TopUpPage() {
  await requireStudioSession();
  return <GamePicker orderLinks />;
}
