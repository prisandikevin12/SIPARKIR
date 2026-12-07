-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul
-- Migration 0002: Row Level Security (RLS) Policies (NKF-01 & NKF-02)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE SECURITY HELPER SCHEMA & FUNCTIONS
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS public.peran_pengguna
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT peran
  FROM public.pengguna
  WHERE id_pengguna = (SELECT auth.uid())
    AND status = 'aktif';
$$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.current_user_role()) = 'admin'::public.peran_pengguna;
$$;

CREATE OR REPLACE FUNCTION private.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.current_user_role()) IN ('petugas'::public.peran_pengguna, 'admin'::public.peran_pengguna);
$$;

CREATE OR REPLACE FUNCTION private.is_auditor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.current_user_role()) IN ('admin'::public.peran_pengguna, 'pimpinan'::public.peran_pengguna);
$$;

CREATE OR REPLACE FUNCTION private.is_ops_or_auditor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.current_user_role()) IN (
    'petugas'::public.peran_pengguna,
    'admin'::public.peran_pengguna,
    'pimpinan'::public.peran_pengguna
  );
$$;

CREATE OR REPLACE FUNCTION private.is_vehicle_owner(p_id_kendaraan UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.kendaraan k
    WHERE k.id_kendaraan = p_id_kendaraan
      AND k.id_pemilik = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.is_transaction_owner(p_id_transaksi UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.transaksi_parkir t
    JOIN public.kendaraan k ON k.id_kendaraan = t.id_kendaraan
    WHERE t.id_transaksi = p_id_transaksi
      AND k.id_pemilik = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_auditor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_ops_or_auditor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_vehicle_owner(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_transaction_owner(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_auditor() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_ops_or_auditor() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_vehicle_owner(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_transaction_owner(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. ENABLE RLS ON ALL 12 TABLES
-- ----------------------------------------------------------------------------
ALTER TABLE public.pengaturan_sistem ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengguna ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kendaraan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.area_parkir ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaksi_parkir ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kunjungan_tamu ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pembayaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pelanggaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sanksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insiden ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_aktivitas ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. POLICIES PER TABLE
-- ----------------------------------------------------------------------------

-- 3.1 pengaturan_sistem
DROP POLICY IF EXISTS pengaturan_select_public ON public.pengaturan_sistem;
CREATE POLICY pengaturan_select_public
  ON public.pengaturan_sistem
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS pengaturan_admin_insert ON public.pengaturan_sistem;
CREATE POLICY pengaturan_admin_insert
  ON public.pengaturan_sistem
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS pengaturan_admin_update ON public.pengaturan_sistem;
CREATE POLICY pengaturan_admin_update
  ON public.pengaturan_sistem
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS pengaturan_admin_delete ON public.pengaturan_sistem;
CREATE POLICY pengaturan_admin_delete
  ON public.pengaturan_sistem
  FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 3.2 pengguna
DROP POLICY IF EXISTS pengguna_select_self_or_ops ON public.pengguna;
CREATE POLICY pengguna_select_self_or_ops
  ON public.pengguna
  FOR SELECT
  TO authenticated
  USING (
    id_pengguna = (SELECT auth.uid())
    OR (SELECT private.is_ops_or_auditor())
  );

DROP POLICY IF EXISTS pengguna_admin_update ON public.pengguna;
CREATE POLICY pengguna_admin_update
  ON public.pengguna
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

-- 3.3 kendaraan
DROP POLICY IF EXISTS kendaraan_select_owner_or_ops ON public.kendaraan;
CREATE POLICY kendaraan_select_owner_or_ops
  ON public.kendaraan
  FOR SELECT
  TO authenticated
  USING (
    id_pemilik = (SELECT auth.uid())
    OR (SELECT private.is_ops_or_auditor())
  );

DROP POLICY IF EXISTS kendaraan_insert_owner ON public.kendaraan;
CREATE POLICY kendaraan_insert_owner
  ON public.kendaraan
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.current_user_role()) = 'civitas'::public.peran_pengguna
    AND id_pemilik = (SELECT auth.uid())
    AND status = 'menunggu'::public.status_kendaraan
    AND kode_qr IS NULL
    AND alasan_tolak IS NULL
  );

DROP POLICY IF EXISTS kendaraan_update_owner_pending ON public.kendaraan;
CREATE POLICY kendaraan_update_owner_pending
  ON public.kendaraan
  FOR UPDATE
  TO authenticated
  USING (
    id_pemilik = (SELECT auth.uid())
    AND status IN ('menunggu'::public.status_kendaraan, 'ditolak'::public.status_kendaraan)
  )
  WITH CHECK (
    id_pemilik = (SELECT auth.uid())
    AND status = 'menunggu'::public.status_kendaraan
    AND kode_qr IS NULL
    AND alasan_tolak IS NULL
  );

DROP POLICY IF EXISTS kendaraan_update_admin ON public.kendaraan;
CREATE POLICY kendaraan_update_admin
  ON public.kendaraan
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS kendaraan_delete_owner_or_admin ON public.kendaraan;
CREATE POLICY kendaraan_delete_owner_or_admin
  ON public.kendaraan
  FOR DELETE
  TO authenticated
  USING (
    (
      id_pemilik = (SELECT auth.uid())
      AND status IN ('menunggu'::public.status_kendaraan, 'ditolak'::public.status_kendaraan)
    )
    OR (SELECT private.is_admin())
  );

-- 3.4 area_parkir
DROP POLICY IF EXISTS area_parkir_select_public ON public.area_parkir;
CREATE POLICY area_parkir_select_public
  ON public.area_parkir
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS area_parkir_admin_insert ON public.area_parkir;
CREATE POLICY area_parkir_admin_insert
  ON public.area_parkir
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS area_parkir_admin_update ON public.area_parkir;
CREATE POLICY area_parkir_admin_update
  ON public.area_parkir
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS area_parkir_admin_delete ON public.area_parkir;
CREATE POLICY area_parkir_admin_delete
  ON public.area_parkir
  FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 3.5 transaksi_parkir (mutasi hanya via RPC atomik)
DROP POLICY IF EXISTS transaksi_select_owner_or_ops ON public.transaksi_parkir;
CREATE POLICY transaksi_select_owner_or_ops
  ON public.transaksi_parkir
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_transaction_owner(id_transaksi))
    OR (SELECT private.is_ops_or_auditor())
  );

-- 3.6 kunjungan_tamu (publik baca lewat rpc_get_guest_ticket)
DROP POLICY IF EXISTS kunjungan_tamu_select_ops ON public.kunjungan_tamu;
CREATE POLICY kunjungan_tamu_select_ops
  ON public.kunjungan_tamu
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_ops_or_auditor()));

-- 3.7 pembayaran (mutasi hanya via RPC atomik)
DROP POLICY IF EXISTS pembayaran_select_owner_or_ops ON public.pembayaran;
CREATE POLICY pembayaran_select_owner_or_ops
  ON public.pembayaran
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_transaction_owner(id_transaksi))
    OR (SELECT private.is_ops_or_auditor())
  );

-- 3.8 pelanggaran
DROP POLICY IF EXISTS pelanggaran_select_owner_or_ops ON public.pelanggaran;
CREATE POLICY pelanggaran_select_owner_or_ops
  ON public.pelanggaran
  FOR SELECT
  TO authenticated
  USING (
    (id_kendaraan IS NOT NULL AND (SELECT private.is_vehicle_owner(id_kendaraan)))
    OR (id_transaksi IS NOT NULL AND (SELECT private.is_transaction_owner(id_transaksi)))
    OR (SELECT private.is_ops_or_auditor())
  );

DROP POLICY IF EXISTS pelanggaran_insert_staff ON public.pelanggaran;
CREATE POLICY pelanggaran_insert_staff
  ON public.pelanggaran
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.is_staff())
    AND id_petugas = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS pelanggaran_update_admin ON public.pelanggaran;
CREATE POLICY pelanggaran_update_admin
  ON public.pelanggaran
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS pelanggaran_delete_admin ON public.pelanggaran;
CREATE POLICY pelanggaran_delete_admin
  ON public.pelanggaran
  FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 3.9 sanksi
DROP POLICY IF EXISTS sanksi_select_owner_or_ops ON public.sanksi;
CREATE POLICY sanksi_select_owner_or_ops
  ON public.sanksi
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.is_vehicle_owner(id_kendaraan))
    OR (SELECT private.is_ops_or_auditor())
  );

DROP POLICY IF EXISTS sanksi_insert_admin ON public.sanksi;
CREATE POLICY sanksi_insert_admin
  ON public.sanksi
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS sanksi_update_admin ON public.sanksi;
CREATE POLICY sanksi_update_admin
  ON public.sanksi
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS sanksi_delete_admin ON public.sanksi;
CREATE POLICY sanksi_delete_admin
  ON public.sanksi
  FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 3.10 insiden
DROP POLICY IF EXISTS insiden_select_reporter_owner_or_ops ON public.insiden;
CREATE POLICY insiden_select_reporter_owner_or_ops
  ON public.insiden
  FOR SELECT
  TO authenticated
  USING (
    id_pelapor = (SELECT auth.uid())
    OR (id_kendaraan IS NOT NULL AND (SELECT private.is_vehicle_owner(id_kendaraan)))
    OR (id_transaksi IS NOT NULL AND (SELECT private.is_transaction_owner(id_transaksi)))
    OR (SELECT private.is_ops_or_auditor())
  );

DROP POLICY IF EXISTS insiden_insert_authenticated ON public.insiden;
CREATE POLICY insiden_insert_authenticated
  ON public.insiden
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT private.current_user_role()) IN (
      'civitas'::public.peran_pengguna,
      'petugas'::public.peran_pengguna,
      'admin'::public.peran_pengguna
    )
    AND id_pelapor = (SELECT auth.uid())
    AND status = 'terbuka'::public.status_insiden
  );

DROP POLICY IF EXISTS insiden_update_staff ON public.insiden;
CREATE POLICY insiden_update_staff
  ON public.insiden
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_staff()))
  WITH CHECK ((SELECT private.is_staff()));

DROP POLICY IF EXISTS insiden_delete_admin ON public.insiden;
CREATE POLICY insiden_delete_admin
  ON public.insiden
  FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 3.11 notifikasi (non-admin update dibatasi hanya kolom dibaca via trigger)
CREATE OR REPLACE FUNCTION public.notifikasi_guard_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT COALESCE(private.is_admin(), false) THEN
    IF NEW.id_notifikasi IS DISTINCT FROM OLD.id_notifikasi
       OR NEW.id_penerima IS DISTINCT FROM OLD.id_penerima
       OR NEW.pesan IS DISTINCT FROM OLD.pesan
       OR NEW.waktu IS DISTINCT FROM OLD.waktu THEN
      RAISE EXCEPTION 'Hanya status dibaca notifikasi yang dapat diubah oleh penerima.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifikasi_guard_update ON public.notifikasi;
CREATE TRIGGER trg_notifikasi_guard_update
  BEFORE UPDATE ON public.notifikasi
  FOR EACH ROW EXECUTE FUNCTION public.notifikasi_guard_update();

DROP POLICY IF EXISTS notifikasi_select_owner_or_admin ON public.notifikasi;
CREATE POLICY notifikasi_select_owner_or_admin
  ON public.notifikasi
  FOR SELECT
  TO authenticated
  USING (
    id_penerima = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

DROP POLICY IF EXISTS notifikasi_insert_admin ON public.notifikasi;
CREATE POLICY notifikasi_insert_admin
  ON public.notifikasi
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.is_admin()));

DROP POLICY IF EXISTS notifikasi_update_owner_or_admin ON public.notifikasi;
CREATE POLICY notifikasi_update_owner_or_admin
  ON public.notifikasi
  FOR UPDATE
  TO authenticated
  USING (
    id_penerima = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  )
  WITH CHECK (
    id_penerima = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

DROP POLICY IF EXISTS notifikasi_delete_owner_or_admin ON public.notifikasi;
CREATE POLICY notifikasi_delete_owner_or_admin
  ON public.notifikasi
  FOR DELETE
  TO authenticated
  USING (
    id_penerima = (SELECT auth.uid())
    OR (SELECT private.is_admin())
  );

-- 3.12 log_aktivitas (read-only bagi admin & pimpinan)
DROP POLICY IF EXISTS log_aktivitas_select_auditor ON public.log_aktivitas;
CREATE POLICY log_aktivitas_select_auditor
  ON public.log_aktivitas
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_auditor()));

-- ----------------------------------------------------------------------------
-- 4. SCHEMA, TABLE, SEQUENCE & FUNCTION GRANTS
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.area_parkir, public.pengaturan_sistem TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;
