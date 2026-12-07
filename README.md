# SIPARKIR — Sistem Pengelolaan Parkir Kampus

**Universitas Esa Unggul — Kampus Kebon Jeruk, Jakarta Barat (Tahun 2025/2026)**

> **Demo Live:** [Link Demo Live Vercel]

**SIPARKIR** mendigitalisasi operasional parkir kampus menjadi **100% Paperless Digital Ticketing** berbasis QR Code dengan simulasi pembacaan plat otomatis (**ANPR**), pemantauan slot real-time publik tanpa login, program insentif kendaraan ramah lingkungan (**Eco-Point**), deteksi anomali **Anti-Ghost Ticket**, penanganan darurat ponsel mati (**Emergency Assistance**), pembayaran **QRIS Sandbox / Tunai**, serta dashboard eksekutif dan ekspor laporan terpadu (**PDF & Excel**).

---

## Tim Pengembang

| No | Nama Lengkap | NIM |
| :---: | :--- | :--- |
| 1 | Barbie Putri Chantika | `20250803051` |
| 2 | Nugroho Harrytama | `20250803101` |
| 3 | Muhammad Nur Fauzan | `20250803092` |
| 4 | Kevin Pri Sandi | `20250801048` |
| 5 | Jovan Federico | `20250801047` |

---

## Fitur Utama (KF-01 sampai KF-08)

| Kode | Modul / Fitur | Ringkasan Fungsionalitas |
| :--- | :--- | :--- |
| **KF-01** | Autentikasi & RBAC | Login NIM/NIP/`username` via Supabase Auth, pemisahan akses 5 peran (`civitas`, `tamu`, `petugas`, `admin`, `pimpinan`), penguncian akun otomatis 15 menit setelah 5x gagal login, reset password, dan auto-logout idle 30 menit. |
| **KF-02** | Registrasi Kendaraan & Verifikasi STNK Privat | Pengajuan kendaraan civitas (mengikuti batas maks. kendaraan aktif) beserta unggahan foto STNK ke private bucket `stnk-documents`, peninjauan Admin via Signed URL, dan penerbitan QR Code kendaraan unik. |
| **KF-03** | Gerbang Masuk ANPR & Karcis Digital QR | Simulasi pembacaan plat ANPR gerbang masuk (`rpc_vehicle_entry`), penolakan otomatis transaksi ganda/sanksi blokir/area penuh, opsional tangkapan kamera gerbang, dan penerbitan Karcis Digital QR. |
| **KF-04** | Pemantauan Slot Real-Time Publik | Halaman beranda publik (`/`) tanpa login yang memperbarui ketersediaan slot secara otomatis via Supabase Realtime (`area_parkir` & `transaksi_parkir`), lengkap dengan filter jenis kendaraan dan indikator okupansi. |
| **KF-05** | Validasi Keluar & Anti-Ghost Ticket | Pemindaian QR Karcis Digital (`html5-qrcode`) serta pencocokan plat keluar ANPR (`rpc_validate_exit`). Ketidakcocokan plat langsung menahan palang (`HOLD_GATE`), memicu alert + audio peringatan, serta mencatat pelanggaran & insiden. |
| **KF-06** | Emergency Assistance (HP Mati / Tiket Hilang) | Pencarian transaksi aktif oleh petugas via NIM/NIP/plat/kode tiket, verifikasi visual foto gerbang masuk & STNK fisik, lalu penyelesaian transaksi darurat (`rpc_emergency_exit`) dan pembebasan slot parkir. |
| **KF-07** | Program Insentif Eco-Point | Kendaraan listrik (`is_ev`) memperoleh `+20` poin setiap transaksi keluar selesai; saldo `>= 100` poin dapat ditukar menjadi 1x parkir gratis (`Rp0`). |
| **KF-08** | Kunjungan Tamu, QRIS Sandbox & Laporan | Pendaftaran tamu tanpa akun permanen (`/tamu/daftar`) dengan tiket QR publik (`/tamu/tiket/:token`), pembayaran QRIS Sandbox / Tunai, dashboard analitik Pimpinan (`recharts`), serta ekspor laporan resmi **PDF** dan **Excel (`.xlsx`)**. |

---

## Tech Stack & Arsitektur Database

- **Frontend:** React 19, TypeScript (`strict: true`), Vite 8, Tailwind CSS v4, shadcn/ui (Radix UI), `react-router-dom`, `@tanstack/react-query`, `react-hook-form` + `zod`, `lucide-react`, `sonner`.
- **QR Code, Visualisasi & Ekspor Laporan:** `qrcode.react`, `html5-qrcode`, `recharts`, `jspdf` + `jspdf-autotable`, `exceljs`.
- **Backend & Database (Supabase):**
  - **PostgreSQL (11 Tabel ERD + Pengaturan):** `pengguna`, `kendaraan`, `area_parkir`, `transaksi_parkir`, `kunjungan_tamu`, `pembayaran`, `pelanggaran`, `sanksi`, `insiden`, `notifikasi`, `log_aktivitas`, serta `pengaturan_sistem`.
  - **Row Level Security (RLS):** Kebijakan akses ketat per peran dan kepemilikan data pada seluruh tabel.
  - **Fungsi RPC Atomik:** `rpc_check_login_lockout`, `rpc_record_login_attempt`, `rpc_vehicle_entry`, `rpc_register_guest_visit`, `rpc_get_guest_ticket`, `rpc_validate_exit`, `rpc_confirm_payment`, `rpc_emergency_exit`, `rpc_verify_vehicle`, `rpc_resolve_anomaly`, dan `rpc_admin_unlock_user`.
  - **Supabase Realtime:** Langganan perubahan langsung pada `area_parkir` dan `transaksi_parkir`.
  - **Private Storage:** Bucket privat `stnk-documents`, `entry-captures`, dan `violation-evidence` diakses aman melalui Signed URL berbatas waktu.
- **Deployment:** Vercel (konfigurasi SPA rewrite melalui `vercel.json`).

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- Node.js versi 20 atau lebih baru & `npm`
- Akun dan proyek **Supabase** aktif

### Langkah Setup

1. **Clone repositori dan instal dependensi**

   ```bash
   git clone https://github.com/prisandikevin12/SIPARKIR.git
   cd SIPARKIR
   npm install
   ```

2. **Konfigurasi variabel lingkungan**

   Salin `.env.example` menjadi `.env.local`, lalu isi kredensial proyek Supabase Anda (gunakan *anon/publishable key* publik, **jangan** masukkan *service role key* di frontend):

   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   ```

3. **Eksekusi migrasi SQL dan data awal di Supabase SQL Editor**

   Jalankan berkas SQL berikut secara berurutan dari awal hingga akhir:
   1. `supabase/migrations/0001_initial_schema.sql` — Skema 11 tabel ERD, enum, `pengaturan_sistem`, dan indeks parsial anti-transaksi ganda.
   2. `supabase/migrations/0002_rls_policies.sql` — Aktivasi RLS ketat dan hak akses skema `public`.
   3. `supabase/migrations/0003_rpc_functions.sql` — Seluruh fungsi RPC atomik sistem.
   4. `supabase/migrations/0004_storage_buckets.sql` — Bucket storage privat beserta policy akses.
   5. `supabase/seed.sql` — Data awal area parkir Universitas Esa Unggul, pengaturan sistem, contoh transaksi, dan akun demo.

4. **Jalankan server pengembangan**

   ```bash
   npm run dev
   ```

   Buka aplikasi pada URL lokal yang tampil di terminal (umumnya `http://localhost:5173`).

   Untuk verifikasi tipe TypeScript dan build produksi:

   ```bash
   npm run typecheck
   npm run build
   ```

---

## Daftar Akun Demo Presentasi

Data akun berikut selaras dengan `src/features/auth/demoAccounts.ts` dan tombol preset pada halaman `/login`:

| Peran | Label | Username | Email | Password Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `admin` | Administrator Parkir | `admin.ueu` | `admin@esaunggul.ac.id` | `Siparkir2026!` | Verifikasi STNK, manajemen area, pengguna, dan sanksi |
| `petugas` | Petugas Gerbang | `petugas.gerbang1` | `petugas@esaunggul.ac.id` | `Siparkir2026!` | Operasional gerbang ANPR masuk/keluar dan bantuan darurat |
| `civitas` | Civitas (Nadia · 100 Eco-Point) | `20230801001` | `nadia.civitas@student.esaunggul.ac.id` | `Siparkir2026!` | Kendaraan listrik disetujui (QR aktif) dan 100 Eco-Point |
| `civitas` | Civitas (Dimas · 40 Eco-Point) | `20230801002` | `dimas.civitas@student.esaunggul.ac.id` | `Siparkir2026!` | 1 kendaraan disetujui dan 1 kendaraan menunggu verifikasi STNK |
| `pimpinan` | Pimpinan Kampus | `pimpinan.ueu` | `pimpinan@esaunggul.ac.id` | `Siparkir2026!` | Dashboard eksekutif baca-saja dan ekspor laporan |

> **Catatan Pengunjung Tamu:** Pengunjung tamu tidak memerlukan akun permanen dan dapat langsung mendaftar kunjungan serta memperoleh Karcis Digital QR melalui rute publik `/tamu/daftar`.

---

## Batasan Simulasi (Sesuai SRS 1.5)

- Aplikasi dikembangkan sebagai aplikasi web responsif (desktop dan ponsel dengan lebar layar minimal `360px`).
- Pembacaan plat nomor **ANPR** dan kendali palang fisik gerbang dijalankan dalam **mode simulasi terkontrol** (input/preset plat, pemindaian QR kamera/manual, serta opsi tangkapan webcam/unggah gambar gerbang) karena tidak terhubung ke perangkat keras kamera CCTV atau palang IoT fisik.
- Tidak ada pencetakan karcis kertas fisik; seluruh alur tiket menggunakan **Karcis Digital (QR Code)**.
- Verifikasi keaktifan civitas dan kesesuaian STNK dilakukan **secara manual oleh Administrator** tanpa integrasi langsung dengan sistem akademik (SIAKAD).
- Pembayaran non-tunai menggunakan **QRIS mode Sandbox** (simulasi penyelesaian pembayaran yang tercatat dan tervalidasi melalui RPC database).
