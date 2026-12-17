"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, studioRequest } from "@/lib/client";

export function LoginForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      await studioRequest("login", { body: {
        username: String(fields.get("username")), password: String(fields.get("password")),
      } });
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setError(errorMessage(error));
      setBusy(false);
    }
  }

  return <>
    <form className="login-form stack" onSubmit={submit}>
      <label>Username<input name="username" autoComplete="username" maxLength={120} required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
      {error && <p className="feedback error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "Memeriksa…" : "Masuk"}</button>
    </form>
    {demo && <p className="demo-login">Demo <code>demo</code> / <code>papastore-demo-2026</code></p>}
  </>;
}
