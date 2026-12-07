# Agent.md — Panduan Pengembangan SIPARKIR (Antigravity)

Dokumen ini adalah aturan main, standar arsitektur, dan pagar kualitas (*guardrails*) bagi agen pengembang di **Antigravity** saat membangun aplikasi web **SIPARKIR (Sistem Pengelolaan Parkir Kampus — Universitas Esa Unggul, Kampus Kebon Jeruk / Jakarta Barat)** berdasarkan dokumen SRS resmi dan ERD 11 entitas.

Target utama: mengubah prototipe statis berbasis `localStorage` menjadi aplikasi web produksi yang rapi, aman, *real-time*, dan bebas dari pola *AI slop* menggunakan **React + TypeScript + Supabase + Vercel**.

---

## 1. Identitas Proyek & Konteks

- **Nama Sistem:** SIPARKIR — Sistem Pengelolaan Parkir Kampus (100% *Paperless Digital Ticketing* + simulasi ANPR terkontrol + *Eco-Point* + *Anti-Ghost Ticket* + *Emergency Assistance*).
- **Institusi:** Universitas Esa Unggul, Kampus Kebon Jeruk, Jakarta Barat.
- **Sumber Kebenaran (*Source of Truth*):** Baca `spec.md` sebelum menulis kode fitur apa pun. Jika ada perbedaan antara prototipe lama (`SIPARKIR_Web_Prototype.zip`) dan `spec.md`/SRS, **selalu ikuti `spec.md`**.
- **Bahasa Antarmuka:** Bahasa Indonesia formal yang ringkas dan natural (sesuai NKF-04). Istilah teknis yang memang baku di SRS (*Eco-Point*, *Anti-Ghost Ticket*, *Emergency Assistance*, *QRIS*, *ANPR*, *Real-Time*) dipertahankan konsisten.

---

## 2. Tech Stack Wajib

Gunakan stack berikut tanpa mengganti fondasi kecuali diminta eksplisit oleh pengguna:

| Lapisan | Teknologi | Catatan Implementasi |
| :--- | :--- | :--- |
| Frontend Framework | React 18/19 + TypeScript (Vite) | `strict: true` di `tsconfig.json`. Dilarang memakai `any` tanpa alasan kuat. |
| Styling & UI | Tailwind CSS + shadcn/ui + `lucide-react` | Komponen aksesibel, responsif mulai lebar `360px` (NKF-04). |
| Routing | `react-router-dom` (v6/v7) | Wajib disertai `vercel.json` rewrite untuk SPA fallback. |
| Server State | `@tanstack/react-query` | Caching, invalidasi terstruktur, dan sinkronisasi dengan Supabase Realtime. |
| Form & Validasi | `react-hook-form` + `zod` | Validasi plat nomor Indonesia, NIM/NIP, tipe file STNK, dan nominal tarif. |
| Backend & DB | Supabase (PostgreSQL, Auth, Storage, Realtime, RPC) | Seluruh operasi kritikal (slot, transaksi, poin, lockout) wajib via Postgres RPC atomik. |
| QR & Scanner | `qrcode.react` + `html5-qrcode` | QR tiket digital harus asli dan dapat dipindai (bukan kotak teks `QR DEMO`). |
| Grafik & Ekspor | `recharts`, `jspdf` + `jspdf-autotable`, `xlsx` | Grafik berbasis data DB asli; ekspor PDF & Excel nyata (REQ-16). |
| Deployment | Vercel | Environment variables melalui `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`. |

---

## 3. Aturan Anti-Slop & Standar UI/UX

Prototipe sebelumnya terasa *slop* karena memakai 1 file JS monolitik, data *hardcoded*, ikon karakter Unicode (`⌂`, `▣`, `♧`, `♙`), dropdown ganti role palsu, dan grafik fiktif. Agen **wajib** menjaga standar berikut:

1. **Estetika Bersih & Terukur:**
   - Gunakan palet kampus yang profesional: **Deep Navy (`#0F294A`)** untuk navigasi/aksen primer, **Campus Blue (`#1D63DC`)** untuk aksi utama, **Surface Neutral (`#F6F8FB` / `#FFFFFF`)** untuk latar & kartu, serta warna semantik tegas: **Emerald (`#15803D`)** untuk *Eco-Point*/tersedia, **Amber (`#D97706`)** untuk menunggu verifikasi/bayar, dan **Crimson (`#DC2626`)** untuk *Anomali / Anti-Ghost Ticket*.
   - Dilarang memakai gradien neon berlebihan, *glassmorphism* berlebihan, animasi memantul yang mengganggu, atau kartu KPI yang menumpuk teks tanpa hierarki.
2. **Tipografi & Ikonografi Konsisten:**
   - Gunakan `Plus Jakarta Sans` atau `Manrope` untuk judul/angka KPI dan `Inter` atau `DM Sans` untuk teks isi; gunakan `tabular-nums` pada angka slot, tarif (`Rp3.000`), dan timestamp.
   - Semua ikon wajib berasal dari `lucide-react` dengan ukuran seragam (`16px`–`20px`). Dilarang keras memakai emoji atau simbol Unicode sebagai ikon navigasi/tombol.
3. **Zero Fake / Dead UI:**
   - Tidak boleh ada tombol tanpa handler, halaman yang sekadar mengulang `Dashboard` (seperti *Transaksi Gerbang* dan *Laporan & Statistik* di prototipe lama), atau tabel kosong nyasar di atas tabel lain.
   - Tidak boleh ada grafik *hardcoded* (mis. `[45, 60, 52, ...]`). Jika data belum ada, tampilkan *empty state* yang informatif dan tombol aksi yang relevan.
4. **Efisiensi Operasional Petugas (NKF-04):**
   - Alur kerja petugas di gerbang (masuk ANPR, validasi keluar, bantuan darurat HP mati) maksimal **3 langkah klik/input** agar cepat digunakan di pos jaga.
   - Saat *Anti-Ghost Ticket* mendeteksi plat tidak cocok (*mismatch*), tampilkan banner/modal peringatan merah mencolok + bunyi notifikasi (Web Audio API opsional dengan tombol mute) dan kunci tombol "Buka Palang".

---

## 4. Arsitektur Folder

Pisahkan kode berdasarkan domain fitur (*feature-based architecture*), bukan menumpuk di satu folder datar:

```text
siparkir/
├── Agent.md
├── spec.md
├── vercel.json
├── .env.example
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql
│   │   ├── 0002_rls_policies.sql
│   │   ├── 0003_rpc_functions.sql
│   │   └── 0004_storage_buckets.sql
│   └── seed.sql
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── lib/
    │   ├── supabase.ts
    │   ├── queryClient.ts
    │   ├── formatters.ts        # Format Rupiah, tanggal WIB, plat nomor
    │   └── exportUtils.ts       # Generator PDF (jsPDF) & Excel (xlsx)
    ├── types/
    │   ├── database.ts          # Tipe tabel & enum selaras Supabase
    │   └── domain.ts            # Tipe domain aplikasi
    ├── hooks/
    │   ├── useAuth.tsx          # Auth context, role guard, idle auto-logout 30 mnt
    │   └── useRealtimeSlots.ts  # Subscription Supabase Realtime area_parkir & transaksi
    ├── components/
    │   ├── ui/                  # Komponen shadcn/ui
    │   ├── layout/              # AppShell, Sidebar, Topbar, PublicHeader
    │   └── shared/              # QrTicketCard, StatusBadge, SlotAreaCard, EmptyState
    └── features/
        ├── public/              # Beranda slot real-time tanpa login (KF-04)
        ├── auth/                # Login NIM/NIP, Register Civitas, Reset Password (KF-01)
        ├── civitas/             # Kendaraan Saya + Upload STNK, Tiket & Riwayat, Eco-Point
        ├── tamu/                # Pendaftaran Kunjungan Tamu, Tiket QR, Pembayaran QRIS
        ├── petugas/             # Gerbang ANPR Masuk/Keluar, Anti-Ghost Alert, Emergency HP Mati, Pelanggaran
        ├── admin/               # Verifikasi STNK, Area & Tarif, Pengguna, Sanksi, Log Aktivitas
        └── pimpinan/            # Dashboard Eksekutif, Statistik Okupansi & Pendapatan, Ekspor PDF/Excel
```

---

## 5. Aturan Database, Keamanan & Supabase

1. **Kepatuhan Penuh pada ERD (11 Tabel):**
   - Seluruh 11 tabel dari ERD (`pengguna`, `kendaraan`, `area_parkir`, `transaksi_parkir`, `kunjungan_tamu`, `pembayaran`, `pelanggaran`, `sanksi`, `insiden`, `notifikasi`, `log_aktivitas`) wajib ada dalam migrasi SQL dengan nama kolom yang jelas dan relasi *foreign key* yang benar.
2. **Keamanan & Privasi (NKF-01 & NKF-02):**
   - **Dilarang keras** menaruh `SUPABASE_SERVICE_ROLE_KEY` di kode frontend (`src/`).
   - Aktifkan **Row Level Security (RLS)** di semua tabel. Foto STNK (`stnk-documents`) dan foto tangkapan gerbang (`entry-captures`) wajib disimpan di **private bucket** dan diakses hanya melalui **Signed URL** berbatas waktu bagi pemilik kendaraan, petugas terkait (khusus darurat), atau admin.
   - Autentikasi wajib menggunakan **Supabase Auth** (bukan dropdown ganti role). Untuk kebutuhan demo presentasi kuliah, sediakan tombol *"Isi Kredensial Demo"* di halaman login (bukan *bypass* autentikasi) yang tetap memanggil `supabase.auth.signInWithPassword()`.
   - Implementasikan penguncian akun otomatis setelah **5 kali gagal login berturut-turut** (KF-01 / REQ-03) via tabel/RPC pencatat kegagalan login, serta **auto-logout setelah 30 menit tidak aktif** (NKF-01) di `useAuth`.
3. **Transaksi Atomik (NKF-05):**
   - Perubahan slot terisi, pencegahan transaksi aktif ganda untuk plat yang sama, pengecekan kapasitas penuh, penambahan/penukaran *Eco-Point*, dan penutupan transaksi keluar **wajib dijalankan di PostgreSQL RPC (`SECURITY DEFINER` dengan validasi role di dalam fungsi)** agar bebas *race condition*.
4. **Audit Trail Otomatis:**
   - Setiap aksi penting (verifikasi kendaraan, buka palang darurat, penetapan anomali, perubahan kapasitas/tarif, pemberian sanksi, konfirmasi pembayaran) wajib menulis baris ke tabel `log_aktivitas`.

---

## 6. Protokol Kerja Agen (Antigravity Workflow)

Saat mengeksekusi tugas dari pengguna, ikuti urutan bertahap yang selaras dengan metode **Waterfall / Increment SRS**:

1. **Fase 1 — Fondasi & Database:**
   - Inisialisasi proyek Vite + React + TS + Tailwind + shadcn/ui + `vercel.json`.
   - Tulis seluruh migrasi SQL (`0001`–`0004`) dan `seed.sql` sesuai `spec.md`.
   - Hasilkan `src/types/database.ts` yang 100% sinkron dengan skema SQL.
2. **Fase 2 — Auth, RBAC & Publik Real-Time (Increment 1):**
   - Bangun halaman publik pemantau slot real-time tanpa login (KF-04).
   - Bangun login NIM/NIP + lockout 5x + idle logout 30 mnt + RBAC route guard (KF-01).
   - Bangun registrasi kendaraan civitas + upload STNK private bucket + verifikasi admin + QR kendaraan (KF-02).
3. **Fase 3 — Operasional Gerbang & Anti-Ghost Ticket (Increment 2):**
   - Bangun konsol gerbang ANPR masuk (simulasi input plat + opsi unggah gambar/kamera) & penerbitan Karcis Digital QR (KF-03).
   - Bangun validasi keluar & deteksi *Anti-Ghost Ticket* (KF-05) dengan alert real-time.
4. **Fase 4 — Emergency Assistance & Eco-Point (Increment 3):**
   - Bangun alur *Emergency Assistance HP Mati* dengan pencarian NIM/plat, tampilan foto masuk, dan checklist STNK fisik (KF-06).
   - Bangun sistem *Eco-Point* (+20 poin per kunjungan EV, tukar 100 poin = Rp3.000 gratis) (KF-07).
5. **Fase 5 — Pembayaran, Pelanggaran/Sanksi & Laporan (Increment 4):**
   - Bangun alur kunjungan tamu + QRIS sandbox (simulasi *checkout* & callback RPC) + konfirmasi tunai petugas (KF-08).
   - Bangun modul Pelanggaran, Sanksi, Insiden, Notifikasi, dan Log Aktivitas.
   - Bangun Dashboard Pimpinan & Admin dengan grafik real dari DB + ekspor PDF & Excel (REQ-15..17).

### Checklist Verifikasi Sebelum Menandai Tugas Selesai

Sebelum melaporkan selesai pada setiap fase, agen wajib menjalankan dan memastikan:

- [ ] `npx tsc --noEmit` lulus tanpa error TypeScript.
- [ ] `npm run build` lulus tanpa error bundling.
- [ ] Tidak ada *hardcoded secret*, URL proyek pribadi, atau `console.log` debug tersisa.
- [ ] Tampilan dicek pada viewport desktop (`1280px`) dan mobile (`360px`–`390px`) tanpa *horizontal overflow*.
- [ ] Seluruh skenario uji Black-Box **T-01 sampai T-06** di `spec.md` dapat direproduksi dan lulus.

---

## 7. Daftar Larangan Keras (*Do Not*)

- **JANGAN** menyimpan data operasional utama di `localStorage` (hanya boleh untuk preferensi UI ringan seperti *sidebar collapsed* atau *audio mute*).
- **JANGAN** memakai dropdown ganti role tanpa autentikasi Supabase Auth.
- **JANGAN** memotong atau menggabungkan tabel ERD sehingga menghilangkan entitas `kunjungan_tamu`, `pelanggaran`, `sanksi`, `insiden`, `notifikasi`, atau `log_aktivitas`.
- **JANGAN** menampilkan foto STNK di URL publik yang bisa diakses tanpa login.
- **JANGAN** mengklaim integrasi perangkat keras (kamera ANPR fisik, palang parkir fisik, SIAKAD, atau QRIS produksi) sudah aktif secara nyata—tandai dengan jelas sebagai **Mode Simulasi Terkontrol / Sandbox** sesuai Batasan Masalah SRS 1.5.
