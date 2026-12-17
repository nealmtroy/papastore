"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { formatRp, formatWib } from "@/lib/domain";
import type { Money, QrisPayment as Payment } from "@/lib/models";

export function QrisPayment({ payment, amount }: { payment: Payment; amount: Money }) {
  const deadline = Date.parse(payment.expiresAt ?? "");
  const [expired, setExpired] = useState(() => deadline <= Date.now());

  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline]);

  return <section className="qris-payment" aria-label="Tagihan QRIS Warung24jam">
    <div className="qris-payment-info">
      <h3>Bayar dengan QRIS</h3>
      <p className="qris-amount"><span>Total bayar</span><strong>{formatRp(amount)}</strong></p>
      {payment.expiresAt && <small className="muted">Batas bayar {formatWib(payment.expiresAt)}</small>}
    </div>
    {expired ? <p className="feedback warning" role="status">Batas bayar lewat. Cek status untuk memperbarui tagihan.</p> :
      payment.payload ? <div className="qris-code">
        <QRCodeSVG value={payment.payload} size={228} marginSize={4} level="M" role="img" title="Kode QRIS Warung24jam" />
        <p className="muted">Pindai dengan aplikasi bank atau e-wallet, lalu cek status.</p>
      </div> : payment.url ?
        <a className="download-link" href={payment.url} target="_blank" rel="noopener noreferrer">Buka halaman pembayaran</a> :
        <p className="feedback warning" role="status">Kode QRIS belum tersedia. Coba cek status.</p>}
  </section>;
}
