"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, RequestError, studioRequest } from "@/lib/client";
import { formatRp, quoteTotal } from "@/lib/domain";
import type { Inquiry, Intent, PaymentMethod, Product, Variant } from "@/lib/models";
import { availableRegions, regionName, variantsForRegion } from "@/lib/regions";
import { receiptPath } from "@/lib/studio-routes";
import { intentMessage, StatusBadge } from "./order-status";
import { QuantityInput } from "./quantity-input";
import { useWalletRefresh } from "./studio";

export function CheckoutPane({ slug }: { slug: string }) {
  const router = useRouter();
  const refreshWallet = useWalletRefresh();
  const [product, setProduct] = useState<Product | null>(null);
  const [variant, setVariant] = useState<Variant | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [target, setTarget] = useState("");
  const [zone, setZone] = useState("");
  const [inquiry, setInquiry] = useState<Inquiry | null>(null);
  const [manual, setManual] = useState(false);
  const [manualRegion, setManualRegion] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("BALANCE");
  const [intent, setIntent] = useState<Intent | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [reload, setReload] = useState(0);
  const inFlight = useRef(false);
  const uidInput = useRef<HTMLInputElement>(null);
  const zoneInput = useRef<HTMLInputElement>(null);
  const requestId = useRef("");
  const locked = Boolean(intent && ["sending", "unknown"].includes(intent.state));
  const targetData = { slug, target: target.trim(), zone: product?.hasZone ? zone.trim() : null };
  const regions = availableRegions(product?.variants ?? []);
  const confirmed = inquiry?.status === "verified" || (inquiry?.status === "unavailable" && manual);
  const accountRegion = inquiry?.countryOrigin ?? (manualRegion || null);
  const canChooseNominal = confirmed && (regions.length === 0 || Boolean(accountRegion));
  const nominalOptions = product?.available && canChooseNominal ? variantsForRegion(product.variants, accountRegion) : [];
  const qris = intent?.data.paymentMethod === "QRIS";

  useEffect(() => {
    const abort = new AbortController();
    studioRequest<Product>("product/" + encodeURIComponent(slug), { signal: abort.signal })
      .then((product) => { if (!abort.signal.aborted) setProduct(product); })
      .catch((error) => { if (!abort.signal.aborted) setError(errorMessage(error)); });
    return () => abort.abort();
  }, [slug, reload]);

  function resetConfirmation() {
    requestId.current = "";
    setIntent(null);
    setError("");
  }

  function clearTargetCheck() {
    setInquiry(null);
    setManual(false);
    setManualRegion("");
    setVariant(null);
    setQuantity("1");
    resetConfirmation();
  }

  function reloadProduct() {
    setProduct(null);
    clearTargetCheck();
    setReload((n) => n + 1);
  }

  function validTarget() {
    if (!uidInput.current?.reportValidity()) return false;
    if (product?.hasZone && !zoneInput.current?.reportValidity()) return false;
    return true;
  }

  async function work(label: string, action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(label);
    setError("");
    try { await action(); }
    catch (error) { setError(errorMessage(error)); }
    finally { inFlight.current = false; setBusy(""); }
  }

  function checkTarget() {
    if (!validTarget()) return;
    void work("Mengecek akun…", async () => {
      clearTargetCheck();
      const result = await studioRequest<Inquiry>("inquiry", { body: targetData });
      setInquiry(result);
    });
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!variant || !nominalOptions.some((option) => option.id === variant.id)) return;
    const count = Number(quantity);
    if (!Number.isSafeInteger(count) || count < variant.min || count > variant.max) {
      setError("Jumlah harus antara " + variant.min + " dan " + variant.max + ".");
      return;
    }
    const id = requestId.current || (requestId.current = crypto.randomUUID());
    void work("Menyiapkan konfirmasi…", async () => {
      try {
        const result = await studioRequest<Intent>("checkout/prepare", { body: {
          ...targetData, variantId: variant.id, quantity: count,
          seenPrice: variant.price, requestId: id, allowManual: manual, manualRegion: manualRegion || null, paymentMethod,
        } });
        showResult(result);
      } catch (error) {
        if (error instanceof RequestError && error.code === "MANUAL_CONFIRMATION_REQUIRED") {
          clearTargetCheck();
          setInquiry({ status: "unavailable", nickname: null, note: null, countryOrigin: null });
        } else if (error instanceof RequestError && ["REGION_MISMATCH", "REGION_REQUIRED", "CONFIRMATION_EXPIRED"].includes(error.code)) {
          clearTargetCheck();
        }
        throw error;
      }
    });
  }

  function showResult(result: Intent) {
    setIntent(result);
    if (result.order && result.data.paymentMethod === "QRIS") {
      router.push(receiptPath(result.order.invoice));
    } else if (result.order) {
      refreshWallet();
    }
  }

  function send() {
    if (!intent) return;
    void work("Mengirim order…", async () => {
      try {
        const result = await studioRequest<Intent>("checkout/send", { body: { id: intent.id, retry: false } });
        showResult(result);
      } catch (error) {
        if (error instanceof RequestError && ["CONFIRMATION_EXPIRED", "ORDER_STILL_UNRESOLVED"].includes(error.code)) {
          resetConfirmation();
          throw error;
        }
        setIntent((current) => current?.state === "ready" ? { ...current, state: "unknown" } : current);
        throw error;
      }
    });
  }

  function refresh() {
    if (!intent) return;
    void work("Mengecek status…", async () => {
      const result = await studioRequest<Intent>("checkout/refresh", { body: { id: intent.id } });
      showResult(result);
    });
  }

  return <section className="panel editor game-order">
    <div className="panel-heading"><h1>{product?.name ?? "Order Top Up"}</h1>
      {product && <button className="quiet" onClick={reloadProduct} disabled={Boolean(busy) || locked}>
        Muat ulang nominal
      </button>}
    </div>
    {!product && !error && <p className="muted" role="status">Memuat nominal…</p>}
    {!product && error && <button type="button" onClick={reloadProduct}>Coba muat ulang</button>}

    {product && <form className="stack" onSubmit={prepare}>
      <fieldset disabled={Boolean(busy) || locked || Boolean(intent?.order)} className="stack">
        <div className={product.hasZone ? "input-pair" : undefined}>
          <label>{product.targetLabel}<input ref={uidInput} name="target" required minLength={3} maxLength={100}
            autoComplete="off" value={target} onChange={(event) => { setTarget(event.target.value); clearTargetCheck(); }}
            placeholder={"Masukkan " + product.targetLabel} /></label>
          {product.hasZone && <label>{product.zoneLabel}<input ref={zoneInput} name="zone" required maxLength={20}
            autoComplete="off" value={zone} onChange={(event) => { setZone(event.target.value); clearTargetCheck(); }}
            placeholder={"Masukkan " + product.zoneLabel} /></label>}
        </div>
        <div className="inline-actions">
          <button type="button" onClick={checkTarget}>Cek nickname</button>
          {inquiry?.status === "verified" && <span className="badge good">{inquiry.nickname} · Terverifikasi</span>}
          {inquiry?.countryOrigin && <span className="badge good">Region akun · {regionName(inquiry.countryOrigin)}</span>}
        </div>
        {inquiry?.status === "unavailable" && <div className="feedback warning">
          <p>Checker tidak tersedia untuk akun ini. Periksa kembali UID dan Zone yang lo isi.</p>
          <label className="checkbox"><input type="checkbox" checked={manual} onChange={(event) => {
            setManual(event.target.checked);
            if (!event.target.checked) { setManualRegion(""); setVariant(null); }
            resetConfirmation();
          }} /> Gue sudah memeriksa akun tujuan secara manual.</label>
        </div>}

        {confirmed && !inquiry?.countryOrigin && regions.length > 0 && <label>Region akun
          <select name="region" required value={manualRegion} onChange={(event) => {
            setManualRegion(event.target.value); setVariant(null); setQuantity("1"); resetConfirmation();
          }}>
            <option value="">Pilih region akun</option>
            {regions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <small className="muted">Checker belum memberi region. Pilih sesuai akun tujuan.</small>
        </label>}

        <label>Nominal<select name="nominal" required disabled={!nominalOptions.length} value={variant?.id ?? ""} onChange={(event) => {
          const selected = nominalOptions.find((item) => item.id === event.target.value) ?? null;
          setVariant(selected);
          setQuantity(String(selected?.min ?? 1));
          resetConfirmation();
        }}>
          <option value="">{canChooseNominal ? "Pilih nominal" : "Cek akun dan region dulu"}</option>
          {nominalOptions.map((item) => <option key={item.id} value={item.id}>
            {item.name} · {formatRp(item.price)}
          </option>)}
        </select></label>
        {canChooseNominal && !nominalOptions.length && <p className="feedback warning" role="status">
          {accountRegion ? "Belum ada nominal untuk region " + regionName(accountRegion) + "." : "Belum ada nominal yang tersedia."}
        </p>}
        {variant && variant.max > variant.min && <QuantityInput value={quantity} min={variant.min} max={variant.max}
          onChange={(value) => { setQuantity(value); resetConfirmation(); }} />}
        {variant && <label>Metode pembayaran
          <select value={paymentMethod} onChange={(event) => {
            setPaymentMethod(event.target.value === "QRIS" ? "QRIS" : "BALANCE");
            resetConfirmation();
          }}>
            <option value="BALANCE">Saldo Warung24jam</option>
            <option value="QRIS">QRIS Warung24jam</option>
          </select>
        </label>}
        {!intent && <button type="submit" className="primary" disabled={!variant || !canChooseNominal}>Periksa pesanan</button>}
      </fieldset>
    </form>}

    {intent?.state === "ready" && <section className="confirmation stack" aria-label="Konfirmasi top-up">
      <div className="panel-heading"><h3>Konfirmasi top-up</h3><span className="badge wait">{qris ? "QRIS" : "Saldo Warung24jam"}</span></div>
      <dl className="details">
        <div><dt>Game</dt><dd>{intent.data.game}</dd></div>
        <div><dt>Nominal</dt><dd>{intent.data.variant} × {intent.data.quantity}</dd></div>
        <div><dt>UID{intent.data.zone ? " / Zone" : ""}</dt><dd>{intent.data.target}{intent.data.zone ? " / " + intent.data.zone : ""}</dd></div>
        <div><dt>Nickname</dt><dd>{intent.data.nickname ?? "Dikonfirmasi manual"}</dd></div>
        {intent.data.accountRegion && <div><dt>Region akun</dt><dd>{regionName(intent.data.accountRegion)}</dd></div>}
        <div className="total"><dt>{qris ? "Subtotal top-up" : "Total modal"}</dt><dd>{formatRp(quoteTotal(intent.data.unitPrice, intent.data.quantity))}</dd></div>
      </dl>
      {qris && <p className="muted">Total akhir termasuk biaya QRIS muncul di tagihan Warung24jam.</p>}
      <button className="primary" onClick={send} disabled={Boolean(busy)}>{qris ? "Buat tagihan QRIS" : "Bayar dengan saldo"}</button>
    </section>}

    {intent && !intent.order && intent.state !== "ready" && <section className="confirmation stack">
      <div className={"feedback " + (intent.state === "rejected" ? "error" : "warning")} role="status">
        <p>{intentMessage(intent)}</p>
        <small className="mono">{intent.id}</small>
      </div>
      {intent.state === "rejected" ? <button onClick={reloadProduct}>Siapkan ulang</button> :
        <button onClick={refresh} disabled={Boolean(busy)}>Cek status</button>}
    </section>}

    {intent?.order && <section className="confirmation stack" aria-label="Hasil top-up">
      <div className="panel-heading"><h3>{intent.order.invoice}</h3><StatusBadge order={intent.order} /></div>
      <div className="inline-actions">
        {intent.order.status === "SUCCESS" ?
          <button className="primary" onClick={() => router.push(receiptPath(intent.order!.invoice))}>Buat receipt</button> :
          <button className="primary" disabled={Boolean(busy)} onClick={refresh}>Cek status</button>}
        <button onClick={() => { setTarget(""); setZone(""); setVariant(null); clearTargetCheck(); }}>Top-up baru</button>
      </div>
    </section>}
    {busy && <p className="muted pane-message" role="status">{busy}</p>}
    {error && <p className="feedback error pane-message" role="alert">{error}</p>}
  </section>;
}
