-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul (Kampus Kebon Jeruk, Jakarta Barat)
-- Seed Data Idempoten (Aman dijalankan ulang berkali-kali)
-- Password akun demo: Siparkir2026!
-- ============================================================================

SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. PENGATURAN SISTEM
-- ----------------------------------------------------------------------------
INSERT INTO public.pengaturan_sistem (kunci, nilai, deskripsi)
VALUES
  ('max_kendaraan_civitas', '2', 'Batas maksimal kendaraan aktif (menunggu/disetujui) per civitas'),
  ('eco_point_per_kunjungan', '20', 'Poin Eco-Point yang diberikan tiap transaksi keluar kendaraan listrik civitas'),
  ('eco_point_redeem_threshold', '100', 'Jumlah minimum Eco-Point untuk penukaran parkir gratis'),
  ('eco_point_redeem_value', '3000', 'Nilai potongan tarif (Rupiah) saat menukar Eco-Point'),
  ('jam_operasional_buka', '06:00', 'Jam buka operasional parkir kampus (WIB)'),
  ('jam_operasional_tutup', '22:00', 'Jam tutup operasional parkir kampus (WIB)'),
  ('tarif_flat_default', '3000', 'Tarif flat parkir default per kunjungan (Rupiah)'),
  ('max_failed_login_attempts', '5', 'Batas gagal login berturut-turut sebelum akun terkunci'),
  ('lockout_duration_minutes', '15', 'Durasi penguncian akun otomatis (menit)')
ON CONFLICT (kunci) DO UPDATE
SET nilai = EXCLUDED.nilai,
    deskripsi = EXCLUDED.deskripsi;

-- ----------------------------------------------------------------------------
-- 2. AREA PARKIR UNIVERSITAS ESA UNGGUL (KAMPUS KEBON JERUK)
-- ----------------------------------------------------------------------------
INSERT INTO public.area_parkir (id_area, nama, jenis_kendaraan, kapasitas, slot_terisi, tarif_flat, status)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'Gedung Utama — Area Motor A', 'motor', 180, 0, 3000, 'aktif'),
  ('10000000-0000-4000-8000-000000000002', 'Gedung Utama — Area Mobil B', 'mobil', 80, 0, 3000, 'aktif'),
  ('10000000-0000-4000-8000-000000000003', 'Zona Parkir EV (Kendaraan Listrik)', 'ev', 30, 0, 3000, 'aktif'),
  ('10000000-0000-4000-8000-000000000004', 'Area Parkir Tamu & Gedung Kemala', 'campuran', 50, 0, 3000, 'aktif'),
  ('10000000-0000-4000-8000-000000000005', 'Lapangan Belakang — Motor C', 'motor', 120, 0, 3000, 'aktif')
ON CONFLICT (id_area) DO UPDATE
SET nama = EXCLUDED.nama,
    jenis_kendaraan = EXCLUDED.jenis_kendaraan,
    kapasitas = EXCLUDED.kapasitas,
    tarif_flat = EXCLUDED.tarif_flat;

-- ----------------------------------------------------------------------------
-- 3. AKUN DEMO (AUTH.USERS + AUTH.IDENTITIES + PUBLIC.PENGGUNA)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_password_hash TEXT := extensions.crypt('Siparkir2026!', extensions.gen_salt('bf'));
  v_accounts CONSTANT JSONB := '[
    {
      "id": "20000000-0000-4000-8000-000000000001",
      "email": "admin@esaunggul.ac.id",
      "username": "admin.ueu",
      "nama": "Raka Pratama (Admin Parkir)",
      "peran": "admin",
      "eco_points": 0
    },
    {
      "id": "20000000-0000-4000-8000-000000000002",
      "email": "petugas@esaunggul.ac.id",
      "username": "petugas.gerbang1",
      "nama": "Budi Santoso (Petugas Gerbang)",
      "peran": "petugas",
      "eco_points": 0
    },
    {
      "id": "20000000-0000-4000-8000-000000000003",
      "email": "pimpinan@esaunggul.ac.id",
      "username": "pimpinan.ueu",
      "nama": "Dr. Hendra Wijaya (Pimpinan)",
      "peran": "pimpinan",
      "eco_points": 0
    },
    {
      "id": "20000000-0000-4000-8000-000000000004",
      "email": "nadia.civitas@student.esaunggul.ac.id",
      "username": "20230801001",
      "nama": "Nadia Putri Lestari",
      "peran": "civitas",
      "eco_points": 100
    },
    {
      "id": "20000000-0000-4000-8000-000000000005",
      "email": "dimas.civitas@student.esaunggul.ac.id",
      "username": "20230801002",
      "nama": "Dimas Prasetyo",
      "peran": "civitas",
      "eco_points": 40
    }
  ]'::JSONB;
  v_acc JSONB;
  v_uid UUID;
BEGIN
  FOR v_acc IN SELECT * FROM jsonb_array_elements(v_accounts) LOOP
    v_uid := (v_acc ->> 'id')::UUID;

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change
    )
    VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_uid,
      'authenticated',
      'authenticated',
      v_acc ->> 'email',
      v_password_hash,
      now(),
      '{"provider":"email","providers":["email"]}'::JSONB,
      jsonb_build_object('username', v_acc ->> 'username', 'nama', v_acc ->> 'nama'),
      now(),
      now(),
      '',
      '',
      '',
      ''
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    )
    VALUES (
      gen_random_uuid(),
      v_uid,
      jsonb_build_object('sub', v_uid::TEXT, 'email', v_acc ->> 'email'),
      'email',
      v_uid::TEXT,
      now(),
      now(),
      now()
    )
    ON CONFLICT (provider_id, provider) DO NOTHING;

    INSERT INTO public.pengguna (
      id_pengguna,
      nama,
      username,
      email,
      peran,
      status,
      eco_points,
      failed_login_attempts,
      locked_until
    )
    VALUES (
      v_uid,
      v_acc ->> 'nama',
      v_acc ->> 'username',
      v_acc ->> 'email',
      (v_acc ->> 'peran')::public.peran_pengguna,
      'aktif',
      (v_acc ->> 'eco_points')::INTEGER,
      0,
      NULL
    )
    ON CONFLICT (id_pengguna) DO UPDATE
    SET nama = EXCLUDED.nama,
        username = EXCLUDED.username,
        email = EXCLUDED.email,
        peran = EXCLUDED.peran,
        status = 'aktif',
        eco_points = EXCLUDED.eco_points,
        failed_login_attempts = 0,
        locked_until = NULL;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 4. KENDARAAN DEMO (2 Disetujui + 1 Menunggu Verifikasi Admin)
-- ----------------------------------------------------------------------------
INSERT INTO public.kendaraan (
  id_kendaraan,
  id_pemilik,
  plat_nomor,
  jenis,
  merek,
  warna,
  foto_stnk,
  status,
  alasan_tolak,
  kode_qr
)
VALUES
  (
    '30000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000004',
    'B 4128 UEU',
    'motor_listrik',
    'ALVA Cervo',
    'Putih Mutiara',
    NULL,
    'disetujui',
    NULL,
    'QR-UEU-DEMO0001'
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000005',
    'B 1745 KJB',
    'mobil',
    'Honda Brio Satya',
    'Abu-abu Metalik',
    NULL,
    'disetujui',
    NULL,
    'QR-UEU-DEMO0002'
  ),
  (
    '30000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000005',
    'B 5590 EVX',
    'motor_listrik',
    'Polytron Fox-R',
    'Biru Tua',
    NULL,
    'menunggu',
    NULL,
    NULL
  )
ON CONFLICT (id_kendaraan) DO UPDATE
SET plat_nomor = EXCLUDED.plat_nomor,
    jenis = EXCLUDED.jenis,
    merek = EXCLUDED.merek,
    warna = EXCLUDED.warna,
    status = EXCLUDED.status,
    kode_qr = EXCLUDED.kode_qr;

-- ----------------------------------------------------------------------------
-- 5. TRANSAKSI PARKIR, KUNJUNGAN TAMU & PEMBAYARAN DEMO
-- ----------------------------------------------------------------------------
INSERT INTO public.transaksi_parkir (
  id_transaksi,
  kode_tiket,
  id_kendaraan,
  id_area,
  plat_masuk,
  plat_keluar,
  waktu_masuk,
  waktu_keluar,
  id_petugas_masuk,
  id_petugas_keluar,
  tarif,
  poin_digunakan,
  poin_didapat,
  status
)
VALUES
  -- Riwayat selesai (untuk grafik & laporan)
  (
    '40000000-0000-4000-8000-000000000001',
    'SP-2026-0001',
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003',
    'B 4128 UEU',
    'B 4128 UEU',
    now() - interval '3 days' + interval '1 hour',
    now() - interval '3 days' + interval '6 hours',
    '20000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    3000,
    0,
    20,
    'selesai'
  ),
  (
    '40000000-0000-4000-8000-000000000002',
    'SP-2026-0002',
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    'B 1745 KJB',
    'B 1745 KJB',
    now() - interval '2 days' + interval '2 hours',
    now() - interval '2 days' + interval '7 hours',
    '20000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    3000,
    0,
    0,
    'selesai'
  ),
  (
    '40000000-0000-4000-8000-000000000003',
    'SP-2026-0003',
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000003',
    'B 4128 UEU',
    'B 4128 UEU',
    now() - interval '1 day' + interval '1 hour',
    now() - interval '1 day' + interval '5 hours',
    '20000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    3000,
    100,
    0,
    'selesai'
  ),
  -- Transaksi aktif civitas saat ini
  (
    '40000000-0000-4000-8000-000000000004',
    'SP-2026-0004',
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    'B 1745 KJB',
    NULL,
    now() - interval '45 minutes',
    NULL,
    '20000000-0000-4000-8000-000000000002',
    NULL,
    3000,
    0,
    0,
    'aktif'
  ),
  -- Transaksi aktif tamu saat ini
  (
    '40000000-0000-4000-8000-000000000005',
    'SP-2026-0005',
    NULL,
    '10000000-0000-4000-8000-000000000004',
    'B 9021 TAM',
    NULL,
    now() - interval '25 minutes',
    NULL,
    '20000000-0000-4000-8000-000000000002',
    NULL,
    3000,
    0,
    0,
    'aktif'
  )
ON CONFLICT (id_transaksi) DO NOTHING;

INSERT INTO public.kunjungan_tamu (
  id_kunjungan,
  id_transaksi,
  plat_nomor,
  nama,
  tujuan,
  token_tiket,
  dicatat_oleh,
  biaya,
  status
)
VALUES (
  '50000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000005',
  'B 9021 TAM',
  'Andi Kurniawan (Orang Tua Mahasiswa)',
  'Administrasi Akademik Gedung Kemala',
  'TM-DEMO-UEU001',
  '20000000-0000-4000-8000-000000000002',
  3000,
  'aktif'
)
ON CONFLICT (id_kunjungan) DO NOTHING;

INSERT INTO public.pembayaran (
  id_pembayaran,
  id_kunjungan,
  id_transaksi,
  metode,
  jumlah,
  status,
  waktu,
  id_petugas_konfirmasi,
  referensi_sandbox
)
VALUES
  (
    '60000000-0000-4000-8000-000000000001',
    NULL,
    '40000000-0000-4000-8000-000000000001',
    'qris',
    3000,
    'lunas',
    now() - interval '3 days' + interval '6 hours',
    '20000000-0000-4000-8000-000000000002',
    'QRIS-SBX-DEMO0001'
  ),
  (
    '60000000-0000-4000-8000-000000000002',
    NULL,
    '40000000-0000-4000-8000-000000000002',
    'tunai',
    3000,
    'lunas',
    now() - interval '2 days' + interval '7 hours',
    '20000000-0000-4000-8000-000000000002',
    NULL
  ),
  (
    '60000000-0000-4000-8000-000000000003',
    NULL,
    '40000000-0000-4000-8000-000000000003',
    'eco_point',
    0,
    'lunas',
    now() - interval '1 day' + interval '5 hours',
    '20000000-0000-4000-8000-000000000002',
    NULL
  )
ON CONFLICT (id_pembayaran) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6. PELANGGARAN, SANKSI, INSIDEN, NOTIFIKASI & LOG AKTIVITAS DEMO
-- ----------------------------------------------------------------------------
INSERT INTO public.pelanggaran (
  id_pelanggaran,
  id_kendaraan,
  id_transaksi,
  jenis,
  lokasi,
  waktu,
  id_petugas,
  poin,
  keterangan
)
VALUES (
  '70000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000002',
  'parkir_zona_terlarang',
  'Jalur Akses Ambulans Gedung Utama',
  now() - interval '2 days' + interval '4 hours',
  '20000000-0000-4000-8000-000000000002',
  15,
  'Kendaraan diparkir melewati garis batas jalur evakuasi.'
)
ON CONFLICT (id_pelanggaran) DO NOTHING;

INSERT INTO public.sanksi (
  id_sanksi,
  id_kendaraan,
  jenis,
  mulai,
  berakhir,
  status,
  alasan,
  diterbitkan_oleh
)
VALUES (
  '80000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002',
  'peringatan',
  now() - interval '2 days' + interval '5 hours',
  now() + interval '5 days',
  'aktif',
  'Peringatan pertama karena parkir di jalur akses darurat.',
  '20000000-0000-4000-8000-000000000001'
)
ON CONFLICT (id_sanksi) DO NOTHING;

INSERT INTO public.insiden (
  id_insiden,
  id_pelapor,
  id_kendaraan,
  id_transaksi,
  jenis,
  deskripsi,
  status,
  catatan
)
VALUES (
  '90000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  'emergency_hp_mati',
  'Bantuan darurat ponsel kehabisan baterai saat hendak keluar zona EV.',
  'selesai',
  'STNK fisik cocok dengan data B 4128 UEU.'
)
ON CONFLICT (id_insiden) DO NOTHING;

INSERT INTO public.notifikasi (id_notifikasi, id_penerima, pesan, dibaca, waktu)
VALUES
  (
    'a0000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000004',
    'Selamat datang di SIPARKIR! Saldo Eco-Point Anda saat ini: 100 poin (siap ditukar parkir gratis).',
    false,
    now() - interval '2 hours'
  ),
  (
    'a0000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000005',
    'Tiket aktif SP-2026-0004 untuk kendaraan B 1745 KJB sedang berlangsung di Gedung Utama — Area Mobil B.',
    false,
    now() - interval '40 minutes'
  )
ON CONFLICT (id_notifikasi) DO NOTHING;

INSERT INTO public.log_aktivitas (id_log, id_pengguna, aksi, objek, detail, waktu)
VALUES
  (
    'b0000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'SEED_INISIALISASI',
    'pengaturan_sistem',
    '{"sumber":"seed.sql","kampus":"Universitas Esa Unggul Kebon Jeruk"}'::JSONB,
    now() - interval '3 days'
  ),
  (
    'b0000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'KENDARAAN_MASUK',
    'transaksi_parkir:40000000-0000-4000-8000-000000000004',
    '{"kode_tiket":"SP-2026-0004","plat_masuk":"B 1745 KJB"}'::JSONB,
    now() - interval '45 minutes'
  )
ON CONFLICT (id_log) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. SINKRONISASI SLOT_TERISI & SEQUENCE TIKET
-- ----------------------------------------------------------------------------
UPDATE public.area_parkir ap
SET slot_terisi = COALESCE((
  SELECT count(*)
  FROM public.transaksi_parkir tp
  WHERE tp.id_area = ap.id_area
    AND tp.status IN ('aktif', 'menunggu_pembayaran', 'lunas', 'anomali')
), 0);

SELECT setval(
  'public.transaksi_tiket_seq',
  GREATEST(
    5,
    COALESCE((
      SELECT MAX((regexp_match(kode_tiket, '([0-9]+)$'))[1]::BIGINT)
      FROM public.transaksi_parkir
      WHERE kode_tiket ~ '^SP-[0-9]{4}-[0-9]+$'
    ), 5)
  ),
  true
);
