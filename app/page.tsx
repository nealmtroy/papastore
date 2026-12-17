import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/server/auth";

export default async function Home() {
  redirect(await isSignedIn() ? "/dashboard" : "/login");
}
