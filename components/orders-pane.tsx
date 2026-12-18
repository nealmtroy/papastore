"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { errorMessage, studioRequest } from "@/lib/client";
import { formatRp, formatWib, getReceiptData } from "@/lib/domain";
import type { Intent, Order, OrderHistoryPage } from "@/lib/models";
import { matchesOrderFilter, orderFilters, type OrderFilter } from "@/lib/order-history";
import type { ReceiptPage } from "@/lib/posters";
import { receiptLayouts, type ReceiptLayout } from "@/lib/receipt-layouts";
import { isOrderIdentifier, ordersPath, receiptPath } from "@/lib/studio-routes";
import { intentMessage, StatusBadge } from "./order-status";
import { PosterPreview } from "./poster-preview";
import { QrisPayment } from "./qris-payment";
import { useWalletRefresh } from "./studio";

export function OrdersPane() {
  const identifier = useSearchParams().get("invoice") ?? "";
  const router = useRouter();
  const refreshWallet = useWalletRefresh();
  const [orders, setOrders] = useState<OrderHistoryPage | null>(null);
  const [pending, setPending] = useState<Intent[]>([]);
  const [opened, setOpened] = useState<{ identifier: string; order?: Order; error?: string } | null>(null);
  const [lookup, setLookup] = useState(identifier);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailReload, setDetailReload] = useState(0);
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [pageOffsets, setPageOffsets] = useState([0]);
  const [reload, setReload] = useState(0);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const actionLock = useRef(false);
  const receiptPanel = useRef<HTMLDivElement>(null);
  const activeDetail = opened?.identifier === identifier ? opened : null;
  const selected = activeDetail?.order;
  const page = pageOffsets.length;
  const cursor = pageOffsets[page - 1];
  const visibleOrders = orders?.items.map((item) => selected?.invoice === item.invoice ? selected : item)
    .filter((order) => matchesOrderFilter(order, filter));
  const status = busy || (loadingDetail ? "Memuat detail…" : "");
  const message = error || activeDetail?.error;
  const checkQris = selected?.paymentMethod === "QRIS" &&
    ["UNPAID", "PAID", "PENDING", "PROCESSING"].includes(selected.status);

  useEffect(() => {
    const panel = receiptPanel.current;
    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: "start" });
  }, [selected?.invoice]);

  useEffect(() => {
    setLookup(identifier);
    setError("");
    if (!identifier) {
      setOpened(null);
      setLoadingDetail(false);
      return;
    }
    if (!isOrderIdentifier(identifier)) {
      setOpened({ identifier, error: "Nomor invoice atau referensi tidak valid." });
      setLoadingDetail(false);
      return;
    }

    const abort = new AbortController();
    setLoadingDetail(true);
    studioRequest<Order>("orders/" + encodeURIComponent(identifier), { signal: abort.signal })
      .then((order) => { if (!abort.signal.aborted) setOpened({ identifier, order }); })
      .catch((error) => {
        if (!abort.signal.aborted) {
          setOpened((current) => ({
            identifier, order: current?.identifier === identifier ? current.order : undefined, error: errorMessage(error),
          }));
        }
      })
      .finally(() => { if (!abort.signal.aborted) setLoadingDetail(false); });
    return () => abort.abort();
  }, [identifier, detailReload]);

  useEffect(() => {
    if (!checkQris || status) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setDetailReload((value) => value + 1);
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [checkQris, identifier, status]);

  useEffect(() => {
    const abort = new AbortController();
    function showError(error: unknown) { if (!abort.signal.aborted) setListError(errorMessage(error)); }
    const query = new URLSearchParams({ page: String(page), filter, cursor: String(cursor) });
    studioRequest<OrderHistoryPage>("orders?" + query, { signal: abort.signal })
      .then((orders) => { if (!abort.signal.aborted) setOrders(orders); }).catch(showError);
    if (filter === "all") {
      studioRequest<Intent[]>("pending", { signal: abort.signal })
        .then((pending) => { if (!abort.signal.aborted) setPending(pending); }).catch(showError);
    }
    return () => abort.abort();
  }, [page, cursor, filter, reload]);

  function changeFilter(next: OrderFilter) {
    if (next === filter) return;
    setOrders(null);
    setListError("");
    setPageOffsets([0]);
    setFilter(next);
  }

  function changePage(offsets: number[]) {
    setOrders(null);
    setListError("");
    setPageOffsets(offsets);
  }

  function loadAgain() {
    setListError("");
    setReload((number) => number + 1);
  }

  async function run(label: string, action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setError("");
    setBusy(label);
    try { await action(); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(""); actionLock.current = false; }
  }

  function detail(nextIdentifier: string) {
    if (!isOrderIdentifier(nextIdentifier)) {
      setError("Nomor invoice atau referensi tidak valid.");
      return;
    }
    if (identifier !== nextIdentifier) {
      router.push(receiptPath(nextIdentifier), { scroll: false });
    } else {
      setDetailReload((value) => value + 1);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookup.trim()) detail(lookup.trim());
  }

  function reconcile(intent: Intent, retry: boolean) {
    return run(retry ? "Mengirim ulang referensi…" : "Mengecek referensi…", async () => {
      const result = await studioRequest<Intent>("checkout/" + (retry ? "send" : "refresh"), {
        body: { id: intent.id, retry },
      });
      if (result.order) {
        detail(result.order.invoice);
        refreshWallet();
      } else {
        setError(intentMessage(result));
      }
      loadAgain();
    });
  }

  return <div className="ledger-page">
    <header className="ledger-title">
      <h1>Riwayat Order</h1>
      <p className="muted">Cek transaksi, cari invoice, dan unduh bukti top-up.</p>
    </header>
    {selected && <div ref={receiptPanel} className="ledger-selected">
      <ReceiptEditor key={selected.invoice} order={selected} refreshing={Boolean(status)}
        refresh={() => detail(selected.invoice)}
        close={() => router.push(ordersPath, { scroll: false })} />
    </div>}
    <section className="panel ledger" aria-labelledby="ledger-heading">
      <div className="ledger-toolbar">
        <h2 id="ledger-heading">Transaksi top-up</h2>
        <form className="lookup" onSubmit={search}>
          <label className="sr-only" htmlFor="invoice-lookup">Invoice atau referensi</label>
          <input id="invoice-lookup" value={lookup} onChange={(event) => { setLookup(event.target.value); setError(""); }}
            placeholder="Invoice atau referensi" maxLength={100} required />
          <button disabled={Boolean(status)}>Cari</button>
        </form>
        <button className="quiet" onClick={loadAgain}>Muat ulang</button>
      </div>
      <div className="ledger-filters" role="group" aria-label="Filter status order">
        {orderFilters.map(({ id, label }) => <button key={id} type="button" aria-pressed={filter === id}
          onClick={() => changeFilter(id)}>{label}</button>)}
      </div>
      {status && <p className="muted pane-message" role="status">{status}</p>}
      {message && <p className="feedback warning pane-message" role="status">{message}</p>}
      {listError && <p className="feedback error pane-message" role="alert">{listError}</p>}
      {!orders && !listError && <p className="muted pane-message" role="status">Memuat riwayat…</p>}
      {filter === "all" && pending.map((intent) => <article className="pending-order stack" key={intent.id}>
        <div><strong>{intent.data.game}</strong><small>{intent.data.variant} · {intent.data.target}</small></div>
        <span className="badge wait">{intent.state === "sending" ? "Sedang dikirim" : "Perlu dicek"}</span>
        <span className="mono">{intent.id}</span>
        <div className="inline-actions">
          <button onClick={() => reconcile(intent, false)} disabled={Boolean(status)}>Cek status</button>
          {intent.state === "unknown" && <button onClick={() => reconcile(intent, true)} disabled={Boolean(status)}>Kirim ulang referensi ini</button>}
        </div>
      </article>)}
      <div className="history-items">
        {Boolean(visibleOrders?.length) && <div className="ledger-row ledger-labels" aria-hidden="true">
          <span>Game dan nominal</span><span>Invoice</span><span>Waktu transaksi</span><span>Status</span>
        </div>}
        {visibleOrders?.map((order) => <button type="button" disabled={Boolean(status)} className="history-order" key={order.invoice}
          aria-pressed={selected?.invoice === order.invoice} onClick={() => detail(order.invoice)}>
          <span className="ledger-game">
            <span className="ledger-game-mark" aria-hidden="true"><span className="nav-icon icon-orders" /></span>
            <span><strong>{order.game}</strong><small>{order.variant}</small></span>
          </span>
          <span className="mono ledger-invoice">{order.invoice}</span>
          <span className="ledger-time">{formatWib(order.completedAt ?? order.paidAt ?? order.createdAt)}</span>
          <StatusBadge order={order} />
        </button>)}
        {visibleOrders?.length === 0 && <p className="muted" role="status">{filter === "all"
          ? "Belum ada transaksi top-up."
          : orders?.hasMore || page > 1 ? "Tidak ada order dengan status ini di halaman ini." : "Tidak ada order dengan status ini."}</p>}
      </div>
      {orders && (page > 1 || orders.hasMore) && <div className="pagination">
        <button disabled={page === 1} onClick={() => changePage(pageOffsets.slice(0, -1))}>Sebelumnya</button>
        <span>Halaman {page}</span>
        <button disabled={!orders.hasMore} onClick={() => changePage([...pageOffsets, orders.nextCursor ?? 0])}>Berikutnya</button>
      </div>}
    </section>
  </div>;
}

function ReceiptEditor({ order, refreshing, refresh, close }: {
  order: Order; refreshing: boolean; refresh: () => void; close: () => void;
}) {
  const [price, setPrice] = useState("");
  const [layout, setLayout] = useState<ReceiptLayout>("gold");
  const [error, setError] = useState("");
  const [poster, setPoster] = useState<{ source: Order; data: ReceiptPage["receipt"] } | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const pages = useMemo<ReceiptPage[] | null>(() => poster?.source === order
    ? [{ kind: "receipt", layout, receipt: poster.data }] : null, [layout, order, poster]);
  const awaitingQris = order.status === "UNPAID" && order.paymentMethod === "QRIS";

  useEffect(() => {
    if (poster && window.matchMedia("(max-width: 730px)").matches) {
      preview.current?.scrollIntoView({ block: "start" });
    }
  }, [poster]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setError("");
      const total = price.trim() ? Number(price) : null;
      setPoster({ source: order, data: getReceiptData(order, total) });
    } catch (error) { setError(errorMessage(error)); }
  }

  return <div className="receipt-workbench">
    <section className="panel receipt-detail">
      <header className="receipt-detail-header">
        <div>
          <h2>{order.game}</h2>
          <p>{order.variant} × {order.quantity}</p>
        </div>
        <StatusBadge order={order} />
      </header>
      <dl className="receipt-facts">
        <div><dt>Invoice</dt><dd className="mono">{order.invoice}</dd></div>
        <div><dt>Waktu transaksi</dt><dd>{formatWib(order.completedAt ?? order.paidAt ?? order.createdAt)}</dd></div>
        <div><dt>UID{order.zone ? " / Zone" : ""}</dt><dd>{order.target}{order.zone ? " / " + order.zone : ""}</dd></div>
        {order.nickname && <div><dt>Nickname</dt><dd>{order.nickname}</dd></div>}
        {order.partial && <div><dt>Terkirim / Gagal</dt><dd>{order.delivered ?? "—"} / {order.failed ?? "—"}</dd></div>}
        {!awaitingQris && <div><dt>Modal Warung24jam</dt><dd>{formatRp(order.modal)}</dd></div>}
      </dl>
      {awaitingQris && order.qris && <QrisPayment key={order.qris.expiresAt} payment={order.qris} amount={order.modal} />}
      {order.status === "SUCCESS" ? <form className="stack receipt-form" onSubmit={submit}>
        <fieldset className="receipt-templates">
          <legend>Template receipt</legend>
          <div className="receipt-template-options">
            {receiptLayouts.map(({ id, name }) => <label className={"receipt-template-option receipt-template-" + id} key={id}>
              <input className="sr-only" type="radio" name="receipt-template" value={id} checked={layout === id}
                onChange={() => setLayout(id)} />
              <span className="receipt-template-swatch" aria-hidden="true" />
              <span>{name}</span>
            </label>)}
          </div>
        </fieldset>
        <label>Total dibayar pelanggan (opsional)<span className="receipt-price-input">
          <span aria-hidden="true">Rp</span><input type="number" inputMode="numeric" value={price} min="0" max="999999999999" step="1"
            placeholder="Contoh 25000" onChange={(event) => { setPrice(event.target.value); setPoster(null); setError(""); }} />
        </span></label>
        <div className="inline-actions">
          <button type="submit" className="primary">Buat receipt</button>
          <button type="button" className="quiet" onClick={close}>Tutup detail</button>
        </div>
      </form> : <div className="inline-actions receipt-form">
        {(!awaitingQris || !order.qris) && <p className="muted">Receipt tersedia setelah order sukses.</p>}
        <button className={awaitingQris ? "primary" : undefined} disabled={refreshing} onClick={refresh}>Cek status</button>
        <button type="button" className="quiet" onClick={close}>Tutup detail</button>
      </div>}
      {error && <p className="feedback error pane-message" role="alert">{error}</p>}
    </section>
    {order.status === "SUCCESS" && <div className="receipt-preview-column" ref={preview}>
      {pages ? <PosterPreview pages={pages} fileName={"PapaStore-" + order.invoice + (layout === "gold" ? "" : "-" + layout)} /> :
        <section className="panel receipt-preview-placeholder" aria-label="Preview receipt">
          <h2>Preview receipt</h2>
          <div className="receipt-preview-surface">
            <div className="receipt-preview-icon" aria-hidden="true"><span className="nav-icon icon-orders" /></div>
            <p className="muted">Klik Buat receipt untuk melihat hasilnya.</p>
          </div>
        </section>}
    </div>}
  </div>;
}
