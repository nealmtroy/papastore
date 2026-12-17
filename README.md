# PapaStore Studio

Dashboard pribadi untuk memesan top-up game dengan saldo Warung24jam, membuat list harga jual, dan mengunduh receipt. Generator offline sebelumnya masih bisa dibuka dari `index.html`.

## Demo lokal

1. Pasang Node.js 22 atau lebih baru. Jalankan `npm ci`.
2. Buat `.env.local` dengan isi `PAPASTORE_DEMO=1`.
3. Jalankan `npm run dev`, buka [127.0.0.1:3000](http://127.0.0.1:3000), lalu masuk dengan username `demo` dan password `papastore-demo-2026`.

Demo berisi katalog dan saldo simulasi. Aturan harga dan order demo tersimpan selama proses berjalan. Untuk menguji penyimpanan sungguhan, isi `PAPASTORE_DEMO_DATABASE_URL` dengan database pengujian dan jalankan `npm run db:migrate`. Untuk checkout demo, gunakan UID dengan angka terakhir berikut. Isi Zone apa saja jika game mewajibkannya.

| Digit terakhir UID | Simulasi |
| --- | --- |
| 0 | Akun tidak ditemukan |
| 1 | Checker tidak tersedia, konfirmasi manual |
| 2 | Order langsung sukses |
| 3 | Order masih diproses |
| 4 | Respons timeout setelah order tercatat, pulihkan lewat referensi |
| 5 | Harga berubah saat mengirim |
| 6 | Saldo kurang |
| 7 | Akun terverifikasi di region Filipina |
| 8 | Nickname terverifikasi, region belum terdeteksi |

## Deploy ke Vercel dengan Supabase Postgres

1. Buat proyek Supabase khusus PapaStore. Di menu **Connect**, salin URL **Transaction pooler** (port `6543`) ke `DATABASE_URL` dan URL **Session pooler** (port `5432`) ke `DATABASE_MIGRATION_URL`. Simpan keduanya di `.env` untuk pemakaian lokal. Jika variabel yang sama ada di `.env.local`, nilainya mendapat prioritas. PapaStore memverifikasi sertifikat Supabase memakai CA resmi yang disertakan. [Panduan koneksi Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. Jalankan `node scripts/password-hash.mjs` secara lokal. Simpan keluarannya sebagai `PAPASTORE_PASSWORD_HASH` dan `PAPASTORE_SESSION_SECRET`. Pilih username di `PAPASTORE_USERNAME`.
3. Di panel **Developer** Warung24jam, buat API key khusus PapaStore. Aktifkan `catalog:read`, `wallet:read`, `inquiry:read`, dan `order:read`. Gunakan `order:balance` untuk pembayaran saldo dan `order:qris` untuk pembayaran QRIS. Isi `WARUNG24JAM_API_KEY`. Jika memakai allowlist IP, aktifkan Vercel Static IPs dan daftarkan IP keluarannya. Tombol **Bayar dengan saldo** dapat memotong saldo asli. Tombol **Buat tagihan QRIS** membuka invoice Warung24jam beserta nominal, kode QR, dan batas bayar di halaman Riwayat.
4. Jalankan `npm run db:migrate` dari folder proyek dengan `PAPASTORE_DEMO=0` untuk membuat tabel di Supabase. Impor repo pribadi ke Vercel dengan preset Next.js. Untuk **Production**, isi `DATABASE_URL`, `PAPASTORE_USERNAME`, `PAPASTORE_PASSWORD_HASH`, `PAPASTORE_SESSION_SECRET`, dan `WARUNG24JAM_API_KEY`. Untuk **Preview**, atur `PAPASTORE_DEMO=1` agar demo berjalan tanpa kredensial produksi. Pakai database terpisah jika demo membutuhkan penyimpanan.
5. Buka URL produksi dan cek login, katalog, saldo, dan riwayat. Bila deploy ulang dengan API key yang mewakili akun Warung24jam berbeda, gunakan database terpisah agar referensi order lama tetap terikat ke akun awal.

App menghitung harga jual untuk poster. Harga modal checkout tetap berasal dari API, termasuk guard `quoted_unit_price`. Untuk order yang timeout, buka **Riwayat & Receipt → Cek status**. Jika belum ditemukan, **Kirim ulang referensi ini** melakukan lookup dan mengirim ulang payload dengan kunci idempotensi yang sama.

Login tetap dikelola PapaStore. Server mengakses tabel langsung lewat PostgreSQL. Migrasi mengaktifkan RLS dan mencabut akses tabel PapaStore dari role Data API Supabase.

## Ubah password admin

Jalankan `npm run db:migrate` pada database yang sudah dipakai sebelum merilis fitur Pengaturan. Setelah login, buka **Pengaturan → Ubah password**. Hash password baru disimpan ke database dan dipakai untuk login berikutnya. Sesi di perangkat lain berakhir saat password berubah. `PAPASTORE_PASSWORD_HASH` dipakai sebagai password awal sebelum admin menyimpan password baru.

## Verifikasi

- `npm test` menguji perhitungan harga, pagination, dan isi receipt.
- `npm run typecheck` dan `npm run build` mengecek build.
- `node scripts/smoke.mjs` menguji HTTP end-to-end terhadap server demo yang sedang berjalan. Secara bawaan tes memakai `http://127.0.0.1:3000`; ganti dengan `PAPASTORE_SMOKE_URL` jika port berbeda. Skrip mengharuskan dashboard berlabel **Simulasi** sebelum menguji checkout.
- [API Warung24jam](https://warung24jam.app/id/docs/api)
