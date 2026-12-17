import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { LoginForm } from "@/components/login-form";
import { isSignedIn, showDemoLogin } from "@/lib/server/auth";

export default async function Login() {
  if (await isSignedIn()) redirect("/dashboard");
  return <main className="login-shell">
    <section className="login-card" aria-labelledby="login-title">
      <Brand />
      <h1 id="login-title">Masuk ke studio</h1>
      <p className="muted login-description">Gunakan akun admin PapaStore.</p>
      <LoginForm demo={await showDemoLogin()} />
    </section>
  </main>;
}
