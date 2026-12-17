"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Brand } from "./brand";
import { ProfileMenu } from "./profile-menu";
import { errorMessage, studioRequest } from "@/lib/client";
import { formatRp } from "@/lib/domain";
import { gameOrderPrefix, ordersPath, pricingPath, settingsPath, topupPath } from "@/lib/studio-routes";
import type { Wallet } from "@/lib/models";

const tabs = [
  { id: "topup", href: topupPath, name: "Top Up" },
  { id: "prices", href: pricingPath, name: "List Harga" },
  { id: "orders", href: ordersPath, name: "Riwayat & Receipt" },
] as const;

const WalletRefresh = createContext<() => void>(() => {});

export function useWalletRefresh() {
  return useContext(WalletRefresh);
}

export function Studio({ demo, username, children }: { demo: boolean; username: string; children: ReactNode }) {
  const path = usePathname();
  const isTopup = path === topupPath;
  const isGameOrder = path.startsWith(gameOrderPrefix);
  const hasWallet = isTopup || isGameOrder;
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletError, setWalletError] = useState("");
  const router = useRouter();
  const section = path === settingsPath ? "settings" : tabs.find((item) => item.href === path)?.id ?? "topup";

  const refreshWallet = useCallback((signal?: AbortSignal) => {
    studioRequest<Wallet>("wallet", { signal }).then((wallet) => {
      if (!signal?.aborted) { setWallet(wallet); setWalletError(""); }
    }).catch((error) => {
      if (!signal?.aborted) { setWallet(null); setWalletError(errorMessage(error)); }
    });
  }, []);

  useEffect(() => {
    if (!hasWallet) return;
    const abort = new AbortController();
    refreshWallet(abort.signal);
    return () => abort.abort();
  }, [hasWallet, refreshWallet]);

  const walletPanel = <section className="wallet" aria-label="Saldo Warung24jam">
    <span className="wallet-icon" aria-hidden="true" />
    <div>
      <span className="meta">Saldo Warung24jam</span>
      <strong>{wallet ? formatRp(wallet.balance) : "—"}</strong>
      {wallet?.remaining != null && <small>Sisa limit {formatRp(wallet.remaining)}</small>}
      {walletError && <small role="status">{walletError}</small>}
    </div>
    <button className="quiet wallet-reload" aria-label="Muat ulang saldo" title="Muat ulang saldo"
      onClick={() => refreshWallet()}>↻</button>
  </section>;

  return <div className="app-shell">
    <aside className="site-sidebar">
      <div className="sidebar-brand">
        <Brand />
      </div>
      <nav className="workspace-nav" aria-label="Menu studio">
        {tabs.map((item) => <Link key={item.id} href={item.href}
          aria-current={path === item.href ? "page" : item.id === "topup" && isGameOrder ? "location" : undefined}>
          <span className={"nav-icon icon-" + item.id} aria-hidden="true" />
          <span>{item.name}</span>
        </Link>)}
      </nav>
      <div className="sidebar-footer">
        <ProfileMenu username={username} demo={demo} />
      </div>
    </aside>
    <main className="studio" data-section={section}>
      {isTopup && <header className="studio-intro">
        <div className="intro-description"><h1>Top Up Game</h1><p>Pilih game, cek akun tujuan, lalu bayar dengan saldo atau QRIS Warung24jam.</p></div>
        {walletPanel}
      </header>}
      {isGameOrder && <div className="game-order-toolbar">
        <Link className="game-order-back" href={topupPath}><span aria-hidden="true">←</span> Kembali ke pilihan game</Link>
        {walletPanel}
      </div>}
      <WalletRefresh.Provider value={refreshWallet}>{children}</WalletRefresh.Provider>
    </main>
  </div>;
}
