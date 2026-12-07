# spec.md — Spesifikasi Produk & Teknis SIPARKIR

**Sistem Pengelolaan Parkir Kampus (SIPARKIR)**  
Universitas Esa Unggul — Kampus Kebon Jeruk, Jakarta Barat (Tahun 2025/2026)  
Stack Target: **React + TypeScript (Vite) + Tailwind CSS + Supabase + Vercel**

---

## 1. Ringkasan Eksekutif & Batasan Sistem

SIPARKIR mendigitalisasi pengelolaan parkir kampus menjadi **100% Paperless Digital Ticketing** berbasis QR Code dengan dukungan pembacaan plat otomatis (**ANPR** dalam mode simulasi terkontrol), pemantauan ketersediaan slot secara **real-time** bagi publik tanpa login, insentif kendaraan ramah lingkungan (**Eco-Point**), pencegahan penukaran karcis/plat (**Anti-Ghost Ticket**), bantuan darurat ponsel mati (**Emergency Assistance**), pembayaran **QRIS Sandbox / Tunai**, serta pelaporan terpadu bagi Admin dan Pimpinan.

### Batasan Resmi (Sesuai SRS 1.5)

1. Aplikasi berbasis web responsif (desktop dan ponsel, minimal lebar layar `360px`).
2. Pencatatan plat nomor ANPR dijalankan melalui **mode simulasi terkontrol** (input plat/scan QR + opsi ambil foto dari webcam/unggah gambar gerbang) karena tidak terhubung ke perangkat keras kamera/palang fisik.
3. Tidak ada pencetakan karcis kertas fisik; seluruh tiket berbentuk **Karcis Digital (QR Code)**.
4. Verifikasi status aktif civitas dilakukan **secara manual oleh Admin** (tanpa integrasi SIAKAD).
5. Pembayaran non-tunai menggunakan **QRIS mode Sandbox** (simulasi pembayaran terverifikasi via RPC/Edge Function).

---

## 2. Evaluasi Prototipe Lama vs. Target Produksi

| Aspek | Prototipe Lama (`SIPARKIR_Web_Prototype.zip`) | Target Produksi (`SIPARKIR` Web App) |
| :--- | :--- | :--- |
| Arsitektur & Kode | 1 file `app.js` (51 baris terkompresi), HTML string | Modular React + TypeScript strict + React Query + Zod |
| Penyimpanan Data | `localStorage` browser lokal | Supabase PostgreSQL (11 tabel ERD + RLS + RPC atomik) |
| Autentikasi & RBAC | Dropdown ganti role tanpa proteksi | Supabase Auth (NIM/NIP), RBAC, lockout 5x, idle logout 30 mnt |
| Pemantauan Slot | Hanya terlihat setelah masuk dashboard | Halaman publik real-time tanpa login via Supabase Realtime |
| Karcis QR | Kotak teks `QR DEMO` statis | QR Code asli (`qrcode.react`) + pemindai QR (`html5-qrcode`) |
| Upload STNK | Hanya mencatat nama file | Private bucket Supabase Storage + Signed URL khusus pemilik & admin |
| Validasi Keluar & Anomali | Belum ada alur keluar gerbang terintegrasi | Konsol gerbang keluar + deteksi *Anti-Ghost Ticket* + alert real-time |
| Grafik & Laporan | Grafik batang hardcoded + ekspor CSV saja | Grafik data asli (`recharts`) + ekspor **PDF & Excel (.xlsx)** |
| Entitas Lengkap | Sanksi, Insiden, Notifikasi, Log tidak ada | Seluruh 11 tabel ERD aktif dan saling terhubung |

---

## 3. Aktor & Hak Akses (RBAC)

| Peran (`peran`) | Akses & Tanggung Jawab Utama |
| :--- | :--- |
| **Publik (Guest Tanpa Login)** | Melihat ketersediaan slot parkir real-time per area, filter berdasarkan jenis kendaraan, melihat informasi tarif/jam operasional, dan mendaftar kunjungan tamu. |
| **Civitas** (`civitas`) | Login via NIM/NIP, mendaftarkan kendaraan (sesuai batas maks. kendaraan aktif dari admin) + unggah foto STNK, melihat QR kendaraan & karcis digital aktif, riwayat parkir, klaim/tukar *Eco-Point*, melakukan pembayaran, menerima notifikasi, dan melapor insiden. |
| **Tamu** (`tamu`) | Mendaftar kunjungan (plat, nama, tujuan), menerima Karcis Digital QR (`token_tiket`) tanpa wajib membuat akun permanen, memantau slot area tamu, dan membayar via QRIS Sandbox atau Tunai di pos. |
| **Petugas Parkir** (`petugas`) | Mengoperasikan gerbang masuk/keluar (simulasi ANPR + scan QR), menangani alert *Anti-Ghost Ticket*, memproses *Emergency Assistance HP Mati* dengan verifikasi STNK fisik, mengonfirmasi pembayaran tunai, serta mencatat pelanggaran dan insiden. |
| **Administrator** (`admin`) | Memverifikasi (setujui/tolak) pengajuan kendaraan & foto STNK civitas, mengelola area parkir/kapasitas/tarif/batas kendaraan, mengelola pengguna & status akun (termasuk membuka akun terkunci), mengelola pelanggaran & sanksi, memantau transaksi & log aktivitas, dan mengekspor laporan PDF/Excel. |
| **Pimpinan** (`pimpinan`) | Akses baca (*read-only*) ke dashboard eksekutif: tren okupansi harian, rekap pendapatan, komposisi area, statistik pelanggaran/sanksi, serta ekspor laporan PDF/Excel. |

---

## 4. Spesifikasi Fungsional (Pemetaan KF, REQ & UC)

### 4.1 Modul Autentikasi & Akun (KF-01 | REQ-01..03 | UC-01)

- **Login NIM/NIP & Password:** Pengguna memasukkan `username` (NIM/NIP/username petugas) atau email + password. Backend/RPC memetakan `username` ke akun Supabase Auth terkait.
- **Pembatasan Menu RBAC (REQ-02):** Rute dan navigasi sidebar dibatasi di sisi klien (`ProtectedRoute`) dan ditegakkan mutlak di database lewat RLS.
- **Penguncian Otomatis 5x Gagal (REQ-03):** Setiap percobaan login gagal menaikkan `failed_login_attempts`. Pada kegagalan ke-5 berturut-turut, `locked_until` disetel `+15 menit` (dan dapat dibuka manual oleh Admin). Login sukses mereset counter ke `0`.
- **Reset Password:** Tautan pemulihan password melalui alur reset email Supabase Auth.
- **Auto-Logout 30 Menit (NKF-01):** Pelacak aktivitas (*mouse, keyboard, touch*) otomatis memanggil `supabase.auth.signOut()` setelah 30 menit tidak ada aktivitas, dengan peringatan *toast/modal* 1 menit sebelum sesi berakhir.

### 4.2 Modul Registrasi Kendaraan Civitas & Verifikasi (KF-02 | REQ-04..06 | UC-02)

- **Pengajuan Kendaraan (REQ-04):** Civitas mengisi `plat_nomor` (dinormalisasi huruf kapital & spasi standar, mis. `B 1234 UEU`), `jenis` (`motor`, `mobil`, `motor_listrik`, `mobil_listrik`), `merek`, `warna`, dan mengunggah foto STNK (`JPG/PNG/WEBP`, maks. `5 MB`) ke bucket privat `stnk-documents`.
- **Batas Kendaraan Aktif:** Sistem mengecek konfigurasi batas kendaraan aktif per civitas (default `2`, dapat diubah Admin di pengaturan sistem) sebelum menerima pengajuan.
- **Verifikasi Admin (REQ-05):** Admin melihat daftar kendaraan berstatus `menunggu`, meninjau foto STNK melalui Signed URL, lalu memilih **Setujui** (`disetujui`) atau **Tolak** (`ditolak` + alasan).
- **Penerbitan QR Unik (REQ-06):** Saat disetujui, sistem menghasilkan `kode_qr` unik (UUID/token terenkripsi) yang tampil sebagai QR Code asli di halaman *Kendaraan Saya* dan mengirim notifikasi ke civitas.

### 4.3 Modul Katalog Area & Pemantauan Slot Real-Time (KF-04 | REQ-07..09 | UC-03)

- **Akses Publik Tanpa Login:** Halaman utama (`/`) langsung menampilkan total slot tersedia, kartu per area parkir, persentase okupansi, dan status (`Tersedia`, `Hampir Penuh >= 85%`, `Penuh 100%`).
- **Pembaruan Real-Time (REQ-08 & T-02):** Menggunakan Supabase Realtime pada tabel `area_parkir` dan `transaksi_parkir` sehingga angka slot berubah otomatis tanpa *refresh*.
- **Filter Jenis Kendaraan (REQ-09):** Filter cepat (`Semua`, `Motor`, `Mobil`, `Kendaraan Listrik`, `Campuran`).
- **Manajemen Area Admin (REQ-07):** Admin dapat menambah, mengubah kapasitas maksimum, tarif flat, jenis kendaraan, atau menonaktifkan area parkir.

### 4.4 Modul Gerbang Masuk ANPR & Karcis Digital (KF-03 | REQ-10 | UC-04)

- **Simulasi Pembacaan ANPR:** Petugas memilih/memasukkan plat nomor (atau memilih skenario simulasi cepat / mengunggah foto tangkapan gerbang) dan memilih area parkir.
- **Validasi Atomik (RPC `rpc_vehicle_entry`):**
  1. Cek apakah plat nomor sudah memiliki transaksi berstatus `aktif` atau `anomali` -> tolak jika ganda.
  2. Cek apakah kendaraan memiliki `sanksi` aktif (`blokir`) -> tolak masuk & tampilkan alasan sanksi.
  3. Cek apakah `slot_terisi < kapasitas` di area terpilih -> tolak jika penuh.
  4. Cek apakah plat terdaftar sebagai kendaraan civitas `disetujui`:
     - Jika **ya**: kaitkan `id_kendaraan`, catat `waktu_masuk`, simpan `foto_masuk_url` (jika ada), buat Karcis Digital QR (`kode_tiket`), dan kirim notifikasi ke civitas.
     - Jika **tidak** (Tamu): buat record `transaksi_parkir` + `kunjungan_tamu` (dengan `token_tiket` QR yang dapat dibuka/diunduh tamu).
  5. Tambah `slot_terisi` secara atomik (+1).

### 4.5 Modul Validasi Keluar & Anti-Ghost Ticket (KF-05 | REQ-11..12 | UC-05)

- **Alur Keluar (RPC `rpc_validate_exit`):**
  1. Petugas memindai **Karcis Digital QR** (atau memasukkan kode tiket) dan menerima input **plat fisik hasil kamera ANPR keluar**.
  2. Sistem membandingkan `plat_tiket` dengan `plat_keluar_anpr` (normalisasi spasi & kapitalisasi).
  3. **Jika TIDAK COCOK (*Mismatch* — T-03):**
     - Palang ditahan (status respons `HOLD_GATE`).
     - Status transaksi diubah menjadi `anomali`.
     - Sistem otomatis membuat entri `pelanggaran` (`jenis = 'anti_ghost_mismatch'`) dan `insiden`, lalu memicu **Alert Anomali Real-Time** di layar petugas.
     - Transaksi tidak bisa ditutup sampai petugas/admin menyelesaikan investigasi dan mencatat resolusi.
  4. **Jika COCOK:**
     - Sistem menghitung tarif flat (default `Rp3.000`, atau `Rp0` jika civitas menukar 100 *Eco-Point* / sudah lunas).
     - Setelah pembayaran terverifikasi (`lunas` atau `gratis_poin`), transaksi ditutup (`selesai`), `waktu_keluar` dicatat, `slot_terisi` berkurang 1, dan jika kendaraan bertipe EV (`motor_listrik` / `mobil_listrik`) milik civitas, sistem otomatis menambah **+20 Eco-Point**.

### 4.6 Modul Penanganan Darurat HP Mati / Hilang (KF-06 | UC-07 | T-04)

- Petugas membuka menu **Bantuan Darurat** dan mencari transaksi aktif berdasarkan **NIM/NIP** atau **Plat Nomor**.
- Sistem menampilkan detail transaksi aktif beserta **foto tangkapan kamera saat masuk** (`foto_masuk_url`) dan ringkasan data kendaraan terdaftar (tanpa mengekspose layar ke publik).
- Petugas mencentang verifikasi **Kecocokan STNK Fisik** dan mengisi catatan verifikasi.
- Pemanggilan `rpc_emergency_exit` menutup transaksi, mencatat `insiden` bertipe `emergency_hp_mati`, mencatat `log_aktivitas`, dan mengurangi slot terisi (-1).

### 4.7 Modul Eco-Point (KF-07 | REQ-14 | UC-06 | T-05)

- **Perolehan:** Setiap transaksi keluar selesai dengan kendaraan listrik (`is_ev = true`) milik civitas menambah **+20 poin** ke saldo pengguna (`eco_points`) dan mencatat notifikasi.
- **Penukaran:** Jika saldo `eco_points >= 100`, civitas dapat memilih opsi **Tukar 100 Eco-Point** saat menyelesaikan pembayaran transaksi aktif (atau menukar voucher untuk transaksi aktif).
- **Efek Atomik:** Saldo terpotong `100`, total tagihan transaksi menjadi `Rp0`, metode pembayaran tercatat `eco_point`, dan palang keluar diizinkan terbuka.

### 4.8 Modul Pembayaran & Laporan Terpadu (KF-08 | REQ-13, 15..17 | UC-08, UC-09)

- **Pembayaran (REQ-13 & T-06):**
  - Tarif flat per area (default `Rp3.000`).
  - **QRIS Sandbox:** Menampilkan modal QRIS simulasi dengan nominal, batas waktu, dan tombol *"Simulasikan Pembayaran Berhasil (Sandbox)"* yang memanggil RPC `rpc_confirm_payment` sehingga status menjadi `lunas` dan slot/palang siap diproses.
  - **Tunai:** Petugas menekan konfirmasi pembayaran tunai; `id_petugas_konfirmasi` tercatat di tabel `pembayaran`.
- **Pelanggaran, Sanksi & Insiden (REQ-17 & UC-09):**
  - Petugas mencatat pelanggaran (jenis, lokasi, foto bukti ke private bucket `violation-evidence`, poin pelanggaran) dan insiden.
  - Admin dapat menerbitkan `sanksi` (peringatan, denda, atau blokir akses masuk dengan tanggal `mulai`–`berakhir`) berdasarkan akumulasi pelanggaran.
- **Dashboard & Ekspor Laporan (REQ-15 & REQ-16):**
  - Grafik okupansi harian (7 hari / 30 hari terakhir), komposisi okupansi per area, ringkasan pendapatan (QRIS vs Tunai vs Gratis Eco-Point), dan daftar pelanggaran/anomali.
  - Tombol **Ekspor PDF** (tabel rapi dengan kop Universitas Esa Unggul, periode filter, ringkasan total) dan **Ekspor Excel (`.xlsx`)** dengan sheet terpisah (*Ringkasan*, *Transaksi*, *Pelanggaran*).

---

## 5. Desain Database Supabase (PostgreSQL)

Seluruh 11 entitas dari ERD SRS dipertahankan utuh dalam schema `public` dengan penyesuaian tipe data PostgreSQL/Supabase.

### 5.1 Daftar Tabel & Kolom Utama

| Tabel ERD | Kolom Utama & Tipe | Relasi & Catatan |
| :--- | :--- | :--- |
| `pengguna` | `id_pengguna` (UUID PK -> `auth.users.id`), `nama` (TEXT), `username` (TEXT UNIQUE — NIM/NIP), `email` (TEXT UNIQUE), `peran` (ENUM: `civitas`, `tamu`, `petugas`, `admin`, `pimpinan`), `status` (ENUM: `aktif`, `nonaktif`, `terkunci`), `eco_points` (INT DEFAULT 0), `failed_login_attempts` (INT DEFAULT 0), `locked_until` (TIMESTAMPTZ), `created_at` (TIMESTAMPTZ) | Password hash dikelola aman oleh `auth.users` (bcrypt/argon2, NKF-01). |
| `kendaraan` | `id_kendaraan` (UUID PK), `id_pemilik` (UUID FK -> `pengguna`), `plat_nomor` (TEXT UNIQUE), `jenis` (ENUM: `motor`, `mobil`, `motor_listrik`, `mobil_listrik`), `is_ev` (BOOLEAN GENERATED), `merek` (TEXT), `warna` (TEXT), `foto_stnk` (TEXT — path storage), `status` (ENUM: `menunggu`, `disetujui`, `ditolak`), `alasan_tolak` (TEXT), `kode_qr` (TEXT UNIQUE), `created_at` (TIMESTAMPTZ) | Maksimal kendaraan aktif per pemilik divalidasi di RPC/trigger. |
| `area_parkir` | `id_area` (UUID PK), `nama` (TEXT), `jenis_kendaraan` (ENUM: `motor`, `mobil`, `ev`, `campuran`), `kapasitas` (INT CHECK > 0), `slot_terisi` (INT DEFAULT 0 CHECK >= 0), `tarif_flat` (INT DEFAULT 3000), `status` (ENUM: `aktif`, `penuh`, `tutup`), `updated_at` (TIMESTAMPTZ) | Dipublikasikan ke Supabase Realtime. |
| `transaksi_parkir` | `id_transaksi` (UUID PK), `kode_tiket` (TEXT UNIQUE, mis. `SP-2026-0001`), `id_kendaraan` (UUID NULLABLE FK -> `kendaraan`), `id_area` (UUID FK -> `area_parkir`), `plat_masuk` (TEXT NOT NULL), `plat_keluar` (TEXT), `foto_masuk_url` (TEXT), `waktu_masuk` (TIMESTAMPTZ DEFAULT now()), `waktu_keluar` (TIMESTAMPTZ), `id_petugas_masuk` (UUID FK -> `pengguna`), `id_petugas_keluar` (UUID FK -> `pengguna`), `tarif` (INT DEFAULT 3000), `poin_digunakan` (INT DEFAULT 0), `poin_didapat` (INT DEFAULT 0), `status` (ENUM: `aktif`, `menunggu_pembayaran`, `lunas`, `selesai`, `anomali`) | Indeks parsial unik pada `plat_masuk` di mana `status IN ('aktif','menunggu_pembayaran','anomali')` untuk mencegah transaksi ganda. |
| `kunjungan_tamu` | `id_kunjungan` (UUID PK), `id_transaksi` (UUID UNIQUE FK -> `transaksi_parkir`), `plat_nomor` (TEXT), `nama` (TEXT), `tujuan` (TEXT), `token_tiket` (TEXT UNIQUE), `dicatat_oleh` (UUID NULLABLE FK -> `pengguna`), `biaya` (INT DEFAULT 3000), `status` (ENUM: `aktif`, `lunas`, `selesai`) | Memungkinkan tamu melihat tiket digital via `/tamu/tiket/:token_tiket`. |
| `pembayaran` | `id_pembayaran` (UUID PK), `id_kunjungan` (UUID NULLABLE FK -> `kunjungan_tamu`), `id_transaksi` (UUID FK -> `transaksi_parkir`), `metode` (ENUM: `qris`, `tunai`, `eco_point`), `jumlah` (INT), `status` (ENUM: `menunggu`, `lunas`, `gagal`), `waktu` (TIMESTAMPTZ DEFAULT now()), `id_petugas_konfirmasi` (UUID NULLABLE FK -> `pengguna`), `referensi_sandbox` (TEXT) | Mendukung pembayaran tamu maupun civitas secara seragam. |
| `pelanggaran` | `id_pelanggaran` (UUID PK), `id_kendaraan` (UUID NULLABLE FK -> `kendaraan`), `id_transaksi` (UUID NULLABLE FK -> `transaksi_parkir`), `jenis` (TEXT), `lokasi` (TEXT), `foto` (TEXT — path storage), `waktu` (TIMESTAMPTZ DEFAULT now()), `id_petugas` (UUID FK -> `pengguna`), `poin` (INT DEFAULT 10) | Terhubung otomatis saat *Anti-Ghost Ticket* mendeteksi mismatch. |
| `sanksi` | `id_sanksi` (UUID PK), `id_kendaraan` (UUID FK -> `kendaraan`), `jenis` (ENUM: `peringatan`, `denda`, `blokir`), `mulai` (TIMESTAMPTZ), `berakhir` (TIMESTAMPTZ), `status` (ENUM: `aktif`, `selesai`, `dicabut`), `alasan` (TEXT) | Sanksi `blokir` aktif otomatis menahan kendaraan saat masuk gerbang. |
| `insiden` | `id_insiden` (UUID PK), `id_pelapor` (UUID FK -> `pengguna`), `id_kendaraan` (UUID NULLABLE FK -> `kendaraan`), `id_transaksi` (UUID NULLABLE FK -> `transaksi_parkir`), `jenis` (ENUM: `emergency_hp_mati`, `anti_ghost_mismatch`, `kehilangan`, `lainnya`), `deskripsi` (TEXT), `status` (ENUM: `terbuka`, `diproses`, `selesai`), `catatan` (TEXT), `created_at` (TIMESTAMPTZ) | Mencatat bantuan darurat & insiden gerbang. |
| `notifikasi` | `id_notifikasi` (UUID PK), `id_penerima` (UUID FK -> `pengguna`), `pesan` (TEXT), `dibaca` (BOOLEAN DEFAULT false), `waktu` (TIMESTAMPTZ DEFAULT now()) | Realtime alert untuk status STNK, tiket terbit, dan Eco-Point. |
| `log_aktivitas` | `id_log` (UUID PK), `id_pengguna` (UUID NULLABLE FK -> `pengguna`), `aksi` (TEXT), `objek` (TEXT), `detail` (JSONB), `waktu` (TIMESTAMPTZ DEFAULT now()) | Audit trail permanen; hanya bisa dibaca oleh `admin` dan `pimpinan`. |

*Tambahan tabel konfigurasi ringan:* `pengaturan_sistem` (`kunci` TEXT PK, `nilai` TEXT) untuk menyimpan `max_kendaraan_civitas` (default `2`), `eco_point_per_kunjungan` (`20`), `eco_point_redeem_threshold` (`100`), dan `eco_point_redeem_value` (`3000`).

### 5.2 Kebijakan Row Level Security (RLS) Inti

- **`area_parkir`**: `SELECT` diizinkan untuk `anon` dan `authenticated` (untuk pemantauan slot publik KF-04); `INSERT/UPDATE/DELETE` khusus `admin`.
- **`kendaraan`**: `SELECT` khusus pemilik (`id_pemilik = auth.uid()`), `petugas` (hanya kolom non-STNK atau saat verifikasi aktif), dan `admin`; `INSERT` oleh `civitas` untuk dirinya sendiri; `UPDATE` status verifikasi khusus `admin`.
- **`transaksi_parkir`**: `SELECT` oleh pemilik kendaraan, `petugas`, `admin`, `pimpinan`; mutasi hanya melalui Postgres RPC terotorisasi.
- **`kunjungan_tamu`**: Pembacaan tiket tamu publik dilakukan lewat RPC `rpc_get_guest_ticket(token_tiket)` agar data tamu lain tidak terekspos.
- **`storage.objects`**: Bucket `stnk-documents`, `entry-captures`, dan `violation-evidence` bersifat **private**. Akses baca hanya via Signed URL setelah cek kepemilikan atau peran `admin`/`petugas`.

### 5.3 Daftar Fungsi RPC Atomik (`0003_rpc_functions.sql`)

1. `rpc_check_login_lockout(p_username TEXT)` & `rpc_record_login_attempt(p_username TEXT, p_success BOOLEAN)` — Mengelola lockout 5x gagal login.
2. `rpc_vehicle_entry(p_plat TEXT, p_id_area UUID, p_foto_url TEXT, p_nama_tamu TEXT, p_tujuan TEXT)` — Validasi sanksi/ganda/kapasitas, buat transaksi + tiket QR, tambah `slot_terisi`.
3. `rpc_validate_exit(p_kode_tiket TEXT, p_plat_anpr TEXT)` — Cek *Anti-Ghost Ticket*; jika mismatch tandai `anomali` + buat pelanggaran & insiden; jika cocok kembalikan ringkasan tagihan & opsi *Eco-Point*.
4. `rpc_confirm_payment(p_id_transaksi UUID, p_metode TEXT, p_pakai_eco_point BOOLEAN)` — Proses pembayaran QRIS Sandbox / Tunai / tukar 100 Eco-Point, tutup transaksi, kurangi `slot_terisi`, dan beri +20 Eco-Point jika EV.
5. `rpc_emergency_exit(p_id_transaksi UUID, p_catatan_stnk TEXT)` — Penutupan transaksi darurat HP mati oleh petugas, simpan insiden & log aktivitas, kurangi `slot_terisi`.
6. `rpc_verify_vehicle(p_id_kendaraan UUID, p_keputusan TEXT, p_alasan TEXT)` — Persetujuan/penolakan STNK oleh admin, generate `kode_qr`, kirim notifikasi.

---

## 6. Peta Rute & Halaman Aplikasi

| Rute | Akses | Deskripsi Fungsional |
| :--- | :--- | :--- |
| `/` | Publik (Tanpa Login) | Dashboard ketersediaan slot real-time, filter jenis kendaraan, jam operasional (06.00–22.00 WIB), tombol Masuk & Daftar Kunjungan Tamu. |
| `/login`, `/register`, `/reset-password` | Publik | Login NIM/NIP (dengan indikator sisa percobaan & status lockout), registrasi akun civitas, reset password, serta tombol isi kredensial demo untuk presentasi. |
| `/tamu/daftar` & `/tamu/tiket/:token` | Publik / Tamu | Form kunjungan tamu, Karcis Digital QR, status transaksi, dan modal pembayaran QRIS Sandbox. |
| `/civitas` | `civitas` | Ringkasan slot, tiket aktif, saldo *Eco-Point*, dan notifikasi terbaru. |
| `/civitas/kendaraan` | `civitas` | Daftar kendaraan, QR unik kendaraan disetujui, form registrasi + upload foto STNK. |
| `/civitas/tiket` | `civitas` | Karcis Digital QR aktif, tombol pembayaran/tukar poin, dan riwayat parkir. |
| `/civitas/eco-point` | `civitas` | Saldo poin, progres menuju 100 poin, riwayat perolehan (+20/kunjungan EV) & penukaran. |
| `/petugas/gerbang` | `petugas` | Konsol ANPR Masuk & Validasi Keluar (scan QR + cek plat) + Banner Alert *Anti-Ghost Ticket* real-time. |
| `/petugas/darurat` | `petugas` | Pencarian transaksi aktif via NIM/plat, preview foto masuk, checklist verifikasi STNK fisik. |
| `/petugas/pelanggaran` | `petugas` | Pencatatan pelanggaran (upload bukti foto) & daftar insiden anomali. |
| `/admin` | `admin` | Ringkasan operasional, antrean verifikasi STNK, dan status okupansi. |
| `/admin/verifikasi` | `admin` | Daftar pengajuan kendaraan, preview foto STNK (Signed URL), tombol Setujui/Tolak. |
| `/admin/area` | `admin` | CRUD area parkir, kapasitas, tarif flat, dan pengaturan batas kendaraan civitas. |
| `/admin/pengguna` | `admin` | Manajemen akun civitas/petugas, status aktif, dan tombol buka kunci akun (*unlock*). |
| `/admin/sanksi` | `admin` | Daftar pelanggaran, penerbitan & pencabutan sanksi (`peringatan`/`denda`/`blokir`). |
| `/admin/transaksi` & `/admin/log` | `admin` | Pencarian seluruh transaksi + audit log aktivitas sistem. |
| `/pimpinan` | `pimpinan`, `admin` | Dashboard eksekutif (grafik tren okupansi harian, pendapatan per metode, komposisi area, rasio anomali) + tombol **Ekspor PDF** dan **Ekspor Excel (.xlsx)**. |

---

## 7. Kebutuhan Non-Fungsional & Deployment Vercel

- **NKF-01 (Keamanan):** HTTPS wajib (otomatis di Vercel & Supabase), password di-hash oleh Supabase Auth, validasi input Zod mencegah XSS/SQLi, *auto-logout* 30 menit.
- **NKF-02 (Privasi):** Foto STNK, plat nomor pribadi, dan riwayat parkir hanya dapat diakses oleh pemilik dan Admin (via RLS + private storage).
- **NKF-03 (Kinerja):** Waktu muat halaman `< 3 detik` (code-splitting rute via `React.lazy`), respons deteksi/validasi `< 2 detik`.
- **NKF-04 (Kemudahan Penggunaan):** Bahasa Indonesia konsisten, responsif mulai `360px`, alur petugas maksimal 3 langkah.
- **NKF-05 (Keandalan Data):** Seluruh mutasi slot dan saldo poin bersifat atomik di level database (RPC).
- **NKF-06 (Ketersediaan & Cadangan):** Jam operasional `06.00–22.00 WIB` ditampilkan pada status sistem; cadangan otomatis harian mengikuti fitur backup Supabase.

### Konfigurasi Vercel (`vercel.json`)

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

### Variabel Lingkungan (`.env.example`)

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

---

## 8. Skenario Pengujian Black-Box Wajib Lulus (SRS 2.5)

Aplikasi baru dianggap siap demo/rilis apabila seluruh 6 skenario berikut lulus secara end-to-end di lingkungan Supabase + Vercel:

| ID | Skenario Uji | Masukan / Aksi | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- |
| **T-01** | Deteksi Kamera ANPR Masuk | Petugas memproses plat kendaraan di konsol gerbang masuk | Plat terbaca/tervalidasi, Karcis Digital QR terbit di akun/layar, `slot_terisi` bertambah 1 secara atomik. |
| **T-02** | Cek Slot Real-Time | Pengguna membuka halaman utama `/` tanpa login sambil ada transaksi masuk di tab lain | Angka ketersediaan slot ter-update otomatis via Supabase Realtime tanpa *refresh* halaman. |
| **T-03** | Pengujian Anti-Ghost Ticket | Petugas memindai QR tiket plat A, lalu input plat keluar ANPR = plat B | Palang ditahan, status transaksi berubah menjadi `ANOMALI`, alert merah muncul di pos petugas, entri pelanggaran & insiden tercatat. |
| **T-04** | Penanganan HP Mati / Hilang | Petugas mencari NIM/plat di menu Bantuan Darurat, memverifikasi foto masuk & STNK fisik | Foto tangkapan kamera saat masuk tampil, petugas mencentang kecocokan STNK fisik, transaksi selesai & slot berkurang 1. |
| **T-05** | Perolehan & Penukaran Eco-Point | Civitas berkendara listrik parkir 5x (terkumpul 100 poin), lalu memilih tukar poin saat keluar | Saldo poin terpotong 100, total tagihan menjadi `Rp0` (Gratis), transaksi selesai, dan palang keluar diizinkan terbuka. |
| **T-06** | Pembayaran QRIS Tamu | Tamu membuka tiket digital dan menyelesaikan simulasi QRIS Sandbox | Status pembayaran berubah menjadi `LUNAS`, transaksi ditutup, slot berkurang 1, dan status palang keluar terbuka. |
