import type { Intent, Order } from "@/lib/models";

const statusLabels: Record<string, string> = {
  SUCCESS: "Berhasil",
  PROCESSING: "Diproses",
  PENDING: "Menunggu",
  PAID: "Dibayar",
  UNPAID: "Belum dibayar",
  FAILED: "Gagal",
  REFUNDED: "Dikembalikan",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
};

export function StatusBadge({ order }: { order: Order }) {
  const tone = order.status === "SUCCESS" && !order.partial ? "good" :
    ["FAILED", "REFUNDED", "EXPIRED", "CANCELLED"].includes(order.status) ? "bad" : "wait";
  return <span className={"badge " + tone}>
    {order.status === "SUCCESS" && order.partial ? "Berhasil sebagian" : (statusLabels[order.status] ?? order.status)}
  </span>;
}

const rejections: Record<string, string> = {
  PRICE_CHANGED: "Harga berubah. Muat ulang nominal dan periksa harga baru sebelum memesan lagi.",
  INSUFFICIENT_BALANCE: "Saldo Warung24jam tidak cukup.",
  DAILY_SPEND_LIMIT_EXCEEDED: "Limit belanja harian API key sudah tercapai.",
  SKU_NOT_FOUND: "Varian sudah tidak tersedia.",
  REGION_MISMATCH: "Nominal tidak tersedia untuk region akun. Cek akun lagi dan pilih nominal yang sesuai.",
  SCOPE_REQUIRED: "Izin API key Warung24jam belum lengkap.",
  RATE_LIMIT_EXCEEDED: "Warung24jam sedang membatasi permintaan. Coba lagi sebentar.",
};

export function intentMessage(intent: Intent) {
  if (intent.state === "unknown") return "Status belum diketahui. Cek referensi sebelum mengirim ulang.";
  if (intent.state === "sending") return "Permintaan sedang dikirim. Cek status order ini sebelum mencoba lagi.";
  if (intent.state === "rejected") {
    if (intent.data.paymentMethod === "QRIS" && intent.error === "SCOPE_REQUIRED") {
      return "Aktifkan izin order:qris untuk API key PapaStore di panel Developer Warung24jam.";
    }
    return rejections[intent.error ?? ""] ?? "Warung24jam menolak pesanan.";
  }
  return "";
}
