import { ChangePasswordForm } from "@/components/change-password-form";
import { requireStudioSession } from "@/lib/server/auth";
import { databaseUrl, isDemo } from "@/lib/server/config";

export const metadata = { title: "Pengaturan · PapaStore Studio" };

export default async function SettingsPage() {
  await requireStudioSession();

  return <div className="settings-page">
    <header className="settings-title">
      <h1>Pengaturan</h1>
    </header>
    <div className="settings-layout">
      <section className="settings-context" aria-labelledby="security-heading">
        <span className="empty-icon icon-settings" aria-hidden="true" />
        <h2 id="security-heading">Keamanan akun</h2>
        <p className="muted">Perangkat lain harus masuk lagi setelah password diubah.</p>
      </section>
      <section className="panel editor settings-panel" aria-labelledby="password-heading">
        <h2 id="password-heading">Ubah password</h2>
        <ChangePasswordForm temporary={isDemo() && !databaseUrl()} />
      </section>
    </div>
  </div>;
}
