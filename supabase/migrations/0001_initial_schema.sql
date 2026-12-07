-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul (Kampus Kebon Jeruk, Jakarta Barat)
-- Migration 0001: Initial Schema (11 Entitas ERD + pengaturan_sistem + Enums)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. ENUM TYPES (14 enums in public schema)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'peran_pengguna' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.peran_pengguna AS ENUM ('civitas', 'tamu', 'petugas', 'admin', 'pimpinan');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_pengguna' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_pengguna AS ENUM ('aktif', 'nonaktif', 'terkunci');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_kendaraan' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.jenis_kendaraan AS ENUM ('motor', 'mobil', 'motor_listrik', 'mobil_listrik');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_kendaraan' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_kendaraan AS ENUM ('menunggu', 'disetujui', 'ditolak');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_area_parkir' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.jenis_area_parkir AS ENUM ('motor', 'mobil', 'ev', 'campuran');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_area_parkir' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_area_parkir AS ENUM ('aktif', 'penuh', 'tutup');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_transaksi' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_transaksi AS ENUM ('aktif', 'menunggu_pembayaran', 'lunas', 'selesai', 'anomali');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_kunjungan_tamu' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_kunjungan_tamu AS ENUM ('aktif', 'lunas', 'selesai');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'metode_pembayaran' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.metode_pembayaran AS ENUM ('qris', 'tunai', 'eco_point');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_pembayaran' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_pembayaran AS ENUM ('menunggu', 'lunas', 'gagal');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_sanksi' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.jenis_sanksi AS ENUM ('peringatan', 'denda', 'blokir');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_sanksi' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_sanksi AS ENUM ('aktif', 'selesai', 'dicabut');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_insiden' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.jenis_insiden AS ENUM ('emergency_hp_mati', 'anti_ghost_mismatch', 'kehilangan', 'lainnya');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_insiden' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.status_insiden AS ENUM ('terbuka', 'diproses', 'selesai');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. UTILITY FUNCTIONS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.plat_key(p_plat TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT upper(regexp_replace(btrim(p_plat), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.normalize_plat_nomor(p_plat TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
DECLARE
  v_compact TEXT;
  v_parts TEXT[];
BEGIN
  v_compact := upper(regexp_replace(btrim(p_plat), '[^A-Za-z0-9]', '', 'g'));
  v_parts := regexp_match(v_compact, '^([A-Z]{1,2})([0-9]{1,4})([A-Z]{0,3})$');
  IF v_parts IS NOT NULL THEN
    IF v_parts[3] <> '' THEN
      RETURN v_parts[1] || ' ' || v_parts[2] || ' ' || v_parts[3];
    END IF;
    RETURN v_parts[1] || ' ' || v_parts[2];
  END IF;
  RETURN upper(regexp_replace(btrim(p_plat), '\s+', ' ', 'g'));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. TABLES (pengaturan_sistem + 11 ERD Tables)
-- ----------------------------------------------------------------------------

-- 0) pengaturan_sistem
CREATE TABLE IF NOT EXISTS public.pengaturan_sistem (
  kunci TEXT PRIMARY KEY,
  nilai TEXT NOT NULL,
  deskripsi TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1) pengguna
CREATE TABLE IF NOT EXISTS public.pengguna (
  id_pengguna UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nama TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  peran public.peran_pengguna NOT NULL DEFAULT 'civitas',
  status public.status_pengguna NOT NULL DEFAULT 'aktif',
  eco_points INTEGER NOT NULL DEFAULT 0 CHECK (eco_points >= 0),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pengguna_username_lower
  ON public.pengguna (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_pengguna_email_lower
  ON public.pengguna (lower(email));
CREATE INDEX IF NOT EXISTS idx_pengguna_peran
  ON public.pengguna (peran);
CREATE INDEX IF NOT EXISTS idx_pengguna_status
  ON public.pengguna (status);

-- 2) kendaraan
CREATE TABLE IF NOT EXISTS public.kendaraan (
  id_kendaraan UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_pemilik UUID NOT NULL REFERENCES public.pengguna(id_pengguna) ON DELETE CASCADE,
  plat_nomor TEXT NOT NULL UNIQUE,
  jenis public.jenis_kendaraan NOT NULL,
  is_ev BOOLEAN GENERATED ALWAYS AS (jenis IN ('motor_listrik', 'mobil_listrik')) STORED,
  merek TEXT NOT NULL,
  warna TEXT NOT NULL,
  foto_stnk TEXT,
  status public.status_kendaraan NOT NULL DEFAULT 'menunggu',
  alasan_tolak TEXT,
  kode_qr TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kendaraan_id_pemilik
  ON public.kendaraan (id_pemilik);
CREATE INDEX IF NOT EXISTS idx_kendaraan_status
  ON public.kendaraan (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_kendaraan_plat_key_unique
  ON public.kendaraan (public.plat_key(plat_nomor));

-- 3) area_parkir
CREATE TABLE IF NOT EXISTS public.area_parkir (
  id_area UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL UNIQUE,
  jenis_kendaraan public.jenis_area_parkir NOT NULL,
  kapasitas INTEGER NOT NULL CHECK (kapasitas > 0),
  slot_terisi INTEGER NOT NULL DEFAULT 0 CHECK (slot_terisi >= 0),
  tarif_flat INTEGER NOT NULL DEFAULT 3000 CHECK (tarif_flat >= 0),
  status public.status_area_parkir NOT NULL DEFAULT 'aktif',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_area_slot_le_kapasitas CHECK (slot_terisi <= kapasitas)
);

-- 4) transaksi_parkir
CREATE SEQUENCE IF NOT EXISTS public.transaksi_tiket_seq START 1;

CREATE TABLE IF NOT EXISTS public.transaksi_parkir (
  id_transaksi UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode_tiket TEXT NOT NULL UNIQUE,
  id_kendaraan UUID REFERENCES public.kendaraan(id_kendaraan) ON DELETE SET NULL,
  id_area UUID NOT NULL REFERENCES public.area_parkir(id_area) ON DELETE RESTRICT,
  plat_masuk TEXT NOT NULL,
  plat_keluar TEXT,
  foto_masuk_url TEXT,
  waktu_masuk TIMESTAMPTZ NOT NULL DEFAULT now(),
  waktu_keluar TIMESTAMPTZ,
  id_petugas_masuk UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  id_petugas_keluar UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  tarif INTEGER NOT NULL DEFAULT 3000 CHECK (tarif >= 0),
  poin_digunakan INTEGER NOT NULL DEFAULT 0 CHECK (poin_digunakan >= 0),
  poin_didapat INTEGER NOT NULL DEFAULT 0 CHECK (poin_didapat >= 0),
  status public.status_transaksi NOT NULL DEFAULT 'aktif'
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transaksi_active_plat_unique
  ON public.transaksi_parkir (public.plat_key(plat_masuk))
  WHERE status IN ('aktif', 'menunggu_pembayaran', 'anomali');

CREATE INDEX IF NOT EXISTS idx_transaksi_id_kendaraan
  ON public.transaksi_parkir (id_kendaraan);
CREATE INDEX IF NOT EXISTS idx_transaksi_id_area
  ON public.transaksi_parkir (id_area);
CREATE INDEX IF NOT EXISTS idx_transaksi_id_petugas_masuk
  ON public.transaksi_parkir (id_petugas_masuk);
CREATE INDEX IF NOT EXISTS idx_transaksi_id_petugas_keluar
  ON public.transaksi_parkir (id_petugas_keluar);
CREATE INDEX IF NOT EXISTS idx_transaksi_status_waktu
  ON public.transaksi_parkir (status, waktu_masuk DESC);
CREATE INDEX IF NOT EXISTS idx_transaksi_waktu_masuk
  ON public.transaksi_parkir (waktu_masuk DESC);

-- 5) kunjungan_tamu
CREATE TABLE IF NOT EXISTS public.kunjungan_tamu (
  id_kunjungan UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_transaksi UUID NOT NULL UNIQUE REFERENCES public.transaksi_parkir(id_transaksi) ON DELETE CASCADE,
  plat_nomor TEXT NOT NULL,
  nama TEXT NOT NULL,
  tujuan TEXT NOT NULL,
  token_tiket TEXT NOT NULL UNIQUE,
  dicatat_oleh UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  biaya INTEGER NOT NULL DEFAULT 3000 CHECK (biaya >= 0),
  status public.status_kunjungan_tamu NOT NULL DEFAULT 'aktif',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kunjungan_tamu_dicatat_oleh
  ON public.kunjungan_tamu (dicatat_oleh);
CREATE INDEX IF NOT EXISTS idx_kunjungan_tamu_status
  ON public.kunjungan_tamu (status);

-- 6) pembayaran
CREATE TABLE IF NOT EXISTS public.pembayaran (
  id_pembayaran UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_kunjungan UUID REFERENCES public.kunjungan_tamu(id_kunjungan) ON DELETE SET NULL,
  id_transaksi UUID NOT NULL REFERENCES public.transaksi_parkir(id_transaksi) ON DELETE CASCADE,
  metode public.metode_pembayaran NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah >= 0),
  status public.status_pembayaran NOT NULL DEFAULT 'menunggu',
  waktu TIMESTAMPTZ NOT NULL DEFAULT now(),
  id_petugas_konfirmasi UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  referensi_sandbox TEXT
);

CREATE INDEX IF NOT EXISTS idx_pembayaran_id_transaksi
  ON public.pembayaran (id_transaksi);
CREATE INDEX IF NOT EXISTS idx_pembayaran_id_kunjungan
  ON public.pembayaran (id_kunjungan);
CREATE INDEX IF NOT EXISTS idx_pembayaran_id_petugas
  ON public.pembayaran (id_petugas_konfirmasi);
CREATE INDEX IF NOT EXISTS idx_pembayaran_waktu
  ON public.pembayaran (waktu DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pembayaran_lunas_transaksi_unique
  ON public.pembayaran (id_transaksi)
  WHERE status = 'lunas';

-- 7) pelanggaran
CREATE TABLE IF NOT EXISTS public.pelanggaran (
  id_pelanggaran UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_kendaraan UUID REFERENCES public.kendaraan(id_kendaraan) ON DELETE SET NULL,
  id_transaksi UUID REFERENCES public.transaksi_parkir(id_transaksi) ON DELETE SET NULL,
  jenis TEXT NOT NULL,
  lokasi TEXT NOT NULL,
  foto TEXT,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now(),
  id_petugas UUID NOT NULL REFERENCES public.pengguna(id_pengguna) ON DELETE RESTRICT,
  poin INTEGER NOT NULL DEFAULT 10 CHECK (poin >= 0),
  keterangan TEXT
);

CREATE INDEX IF NOT EXISTS idx_pelanggaran_id_kendaraan
  ON public.pelanggaran (id_kendaraan);
CREATE INDEX IF NOT EXISTS idx_pelanggaran_id_transaksi
  ON public.pelanggaran (id_transaksi);
CREATE INDEX IF NOT EXISTS idx_pelanggaran_id_petugas
  ON public.pelanggaran (id_petugas);
CREATE INDEX IF NOT EXISTS idx_pelanggaran_waktu
  ON public.pelanggaran (waktu DESC);

-- 8) sanksi
CREATE TABLE IF NOT EXISTS public.sanksi (
  id_sanksi UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_kendaraan UUID NOT NULL REFERENCES public.kendaraan(id_kendaraan) ON DELETE CASCADE,
  jenis public.jenis_sanksi NOT NULL,
  mulai TIMESTAMPTZ NOT NULL DEFAULT now(),
  berakhir TIMESTAMPTZ,
  status public.status_sanksi NOT NULL DEFAULT 'aktif',
  alasan TEXT NOT NULL,
  diterbitkan_oleh UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_sanksi_rentang CHECK (berakhir IS NULL OR berakhir >= mulai)
);

CREATE INDEX IF NOT EXISTS idx_sanksi_kendaraan_status
  ON public.sanksi (id_kendaraan, status);
CREATE INDEX IF NOT EXISTS idx_sanksi_diterbitkan_oleh
  ON public.sanksi (diterbitkan_oleh);

-- 9) insiden
CREATE TABLE IF NOT EXISTS public.insiden (
  id_insiden UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_pelapor UUID NOT NULL REFERENCES public.pengguna(id_pengguna) ON DELETE RESTRICT,
  id_kendaraan UUID REFERENCES public.kendaraan(id_kendaraan) ON DELETE SET NULL,
  id_transaksi UUID REFERENCES public.transaksi_parkir(id_transaksi) ON DELETE SET NULL,
  jenis public.jenis_insiden NOT NULL,
  deskripsi TEXT NOT NULL,
  status public.status_insiden NOT NULL DEFAULT 'terbuka',
  catatan TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_insiden_id_pelapor
  ON public.insiden (id_pelapor);
CREATE INDEX IF NOT EXISTS idx_insiden_id_kendaraan
  ON public.insiden (id_kendaraan);
CREATE INDEX IF NOT EXISTS idx_insiden_id_transaksi
  ON public.insiden (id_transaksi);
CREATE INDEX IF NOT EXISTS idx_insiden_status_created
  ON public.insiden (status, created_at DESC);

-- 10) notifikasi
CREATE TABLE IF NOT EXISTS public.notifikasi (
  id_notifikasi UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_penerima UUID NOT NULL REFERENCES public.pengguna(id_pengguna) ON DELETE CASCADE,
  pesan TEXT NOT NULL,
  dibaca BOOLEAN NOT NULL DEFAULT false,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifikasi_penerima_waktu
  ON public.notifikasi (id_penerima, waktu DESC);
CREATE INDEX IF NOT EXISTS idx_notifikasi_unread
  ON public.notifikasi (id_penerima)
  WHERE dibaca = false;

-- 11) log_aktivitas
CREATE TABLE IF NOT EXISTS public.log_aktivitas (
  id_log UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_pengguna UUID REFERENCES public.pengguna(id_pengguna) ON DELETE SET NULL,
  aksi TEXT NOT NULL,
  objek TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_log_aktivitas_id_pengguna
  ON public.log_aktivitas (id_pengguna);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_waktu
  ON public.log_aktivitas (waktu DESC);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_aksi
  ON public.log_aktivitas (aksi);

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS & BUSINESS CONSTRAINTS
-- ----------------------------------------------------------------------------

-- Updated_at triggers
DROP TRIGGER IF EXISTS trg_pengaturan_updated_at ON public.pengaturan_sistem;
CREATE TRIGGER trg_pengaturan_updated_at
  BEFORE UPDATE ON public.pengaturan_sistem
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_pengguna_updated_at ON public.pengguna;
CREATE TRIGGER trg_pengguna_updated_at
  BEFORE UPDATE ON public.pengguna
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_insiden_updated_at ON public.insiden;
CREATE TRIGGER trg_insiden_updated_at
  BEFORE UPDATE ON public.insiden
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Kendaraan: normalize plat_nomor + enforce max active vehicles per civitas
CREATE OR REPLACE FUNCTION public.kendaraan_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_max_kendaraan INTEGER := 2;
  v_raw_limit TEXT;
  v_existing_count INTEGER;
BEGIN
  NEW.plat_nomor := public.normalize_plat_nomor(NEW.plat_nomor);
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    SELECT nilai INTO v_raw_limit
    FROM public.pengaturan_sistem
    WHERE kunci = 'max_kendaraan_civitas';

    IF v_raw_limit IS NOT NULL AND v_raw_limit ~ '^[0-9]+$' THEN
      v_max_kendaraan := v_raw_limit::INTEGER;
    END IF;

    -- Lock owner row to prevent concurrent insert races exceeding vehicle limit
    PERFORM 1 FROM public.pengguna WHERE id_pengguna = NEW.id_pemilik FOR UPDATE;

    SELECT count(*) INTO v_existing_count
    FROM public.kendaraan
    WHERE id_pemilik = NEW.id_pemilik
      AND status IN ('menunggu', 'disetujui');

    IF v_existing_count >= v_max_kendaraan THEN
      RAISE EXCEPTION 'Batas maksimal kendaraan aktif civitas (% unit) telah tercapai.', v_max_kendaraan
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kendaraan_before_write ON public.kendaraan;
CREATE TRIGGER trg_kendaraan_before_write
  BEFORE INSERT OR UPDATE ON public.kendaraan
  FOR EACH ROW EXECUTE FUNCTION public.kendaraan_before_write();

-- Area Parkir: auto-sync status aktif / penuh based on slot_terisi vs kapasitas (preserve 'tutup')
CREATE OR REPLACE FUNCTION public.area_parkir_sync_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status <> 'tutup' THEN
    IF NEW.slot_terisi >= NEW.kapasitas THEN
      NEW.status := 'penuh';
    ELSE
      NEW.status := 'aktif';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_area_parkir_sync_status ON public.area_parkir;
CREATE TRIGGER trg_area_parkir_sync_status
  BEFORE INSERT OR UPDATE ON public.area_parkir
  FOR EACH ROW EXECUTE FUNCTION public.area_parkir_sync_status();

-- Auth signup sync trigger: always hardcode peran = 'civitas'
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email TEXT;
  v_username TEXT;
  v_nama TEXT;
BEGIN
  v_email := COALESCE(NEW.email, NEW.id::TEXT || '@esaunggul.ac.id');
  v_username := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    split_part(v_email, '@', 1)
  );
  v_nama := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'nama'), ''),
    v_username
  );

  INSERT INTO public.pengguna (
    id_pengguna,
    nama,
    username,
    email,
    peran,
    status
  )
  VALUES (
    NEW.id,
    v_nama,
    v_username,
    v_email,
    'civitas',
    'aktif'
  )
  ON CONFLICT (id_pengguna) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY['area_parkir', 'transaksi_parkir', 'notifikasi', 'insiden'];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY v_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END $$;
