"use client";

import { useRef, useState, type FormEvent } from "react";
import { errorMessage, RequestError, studioRequest } from "@/lib/client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/password";

type Field = "currentPassword" | "newPassword" | "confirmation";

export function ChangePasswordForm({ temporary }: { temporary: boolean }) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<{ message: string; field?: Field } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    setSuccess(false);
    setError(null);
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("currentPassword"));
    const newPassword = String(fields.get("newPassword"));
    const confirmation = String(fields.get("confirmation"));

    if (newPassword !== confirmation) {
      setError({ field: "confirmation", message: "Konfirmasi password baru tidak cocok." });
      return;
    }

    saving.current = true;
    setBusy(true);
    try {
      await studioRequest("password", { body: { currentPassword, newPassword, confirmation } });
      form.reset();
      setSuccess(true);
    } catch (error) {
      const code = error instanceof RequestError ? error.code : "";
      const field = code === "WRONG_CURRENT_PASSWORD" ? "currentPassword" :
        code === "PASSWORD_MISMATCH" ? "confirmation" :
        code === "INVALID_NEW_PASSWORD" || code === "PASSWORD_REUSED" ? "newPassword" : undefined;
      setError({ message: errorMessage(error), field });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function fieldError(field: Field, description?: string) {
    if (error?.field === field) {
      return { "aria-invalid": true, "aria-describedby": description ? description + " password-error" : "password-error" };
    }
    return { "aria-describedby": description };
  }

  return <form className="stack" onSubmit={submit} onChange={() => { setError(null); setSuccess(false); }}>
    <fieldset className="stack" disabled={busy}>
      <label>Password sekarang
        <input name="currentPassword" type="password" autoComplete="current-password"
          required maxLength={MAX_PASSWORD_LENGTH} {...fieldError("currentPassword")} />
      </label>
      <label>Password baru
        <input name="newPassword" type="password" autoComplete="new-password" required
          minLength={MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} {...fieldError("newPassword", "password-length")} />
        <small className="muted" id="password-length">Minimal {MIN_PASSWORD_LENGTH} karakter.</small>
      </label>
      <label>Konfirmasi password baru
        <input name="confirmation" type="password" autoComplete="new-password"
          required maxLength={MAX_PASSWORD_LENGTH} {...fieldError("confirmation")} />
      </label>
      {error && <p className="feedback error" id="password-error" role="alert">{error.message}</p>}
      {success && <p className="feedback success" role="status">Password berhasil diubah.</p>}
      {temporary && <p className="muted">Di mode demo ini, perubahan berlaku sampai server dimulai ulang.</p>}
      <div className="inline-actions">
        <button type="submit" className="primary">{busy ? "Menyimpan…" : "Simpan password"}</button>
      </div>
    </fieldset>
  </form>;
}
