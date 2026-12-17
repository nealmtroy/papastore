"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { errorMessage, studioRequest } from "@/lib/client";
import { settingsPath } from "@/lib/studio-routes";

export function ProfileMenu({ username, demo }: { username: string; demo: boolean }) {
  const panelId = useId();
  const profile = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (!profile.current?.contains(event.target as Node)) setOpen(false);
    }
    function dismissWithEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [open]);

  async function logout() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await studioRequest("logout", { body: {} });
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setError(errorMessage(error));
      setBusy(false);
    }
  }

  return <div className="profile-menu" ref={profile} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button type="button" className="profile-trigger" ref={trigger}
      data-current={pathname === settingsPath || undefined}
      aria-label={"Profil " + username} aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen((visible) => !visible)}>
      <span className="profile-avatar" aria-hidden="true">{Array.from(username)[0]?.toUpperCase() ?? "A"}</span>
      <span className="profile-name">
        <strong>{username}</strong>
        {demo && <small>Simulasi</small>}
      </span>
      <span className="profile-chevron" aria-hidden="true" />
    </button>
    <div id={panelId} className="profile-popover" hidden={!open}>
      <Link href={settingsPath} aria-current={pathname === settingsPath ? "page" : undefined}
        onClick={() => setOpen(false)}>
        <span className="nav-icon icon-settings" aria-hidden="true" />
        Pengaturan
      </Link>
      <button type="button" className="profile-logout" onClick={logout} aria-disabled={busy}>
        <span className="nav-icon icon-logout" aria-hidden="true" />
        {busy ? "Sedang keluar…" : "Keluar"}
      </button>
      {error && <p className="feedback error" role="alert">{error}</p>}
    </div>
  </div>;
}
