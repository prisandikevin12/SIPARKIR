-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul
-- Migration 0004: Private Storage Buckets & Storage RLS Policies (NKF-02)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'stnk-documents',
    'stnk-documents',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'entry-captures',
    'entry-captures',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'violation-evidence',
    'violation-evidence',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 1. BUCKET: stnk-documents (Pemilik & Admin saja — dilarang akses petugas/anon)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS stnk_select_owner_or_admin ON storage.objects;
CREATE POLICY stnk_select_owner_or_admin
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'stnk-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      OR (SELECT private.is_admin())
    )
  );

DROP POLICY IF EXISTS stnk_insert_civitas_own_folder ON storage.objects;
CREATE POLICY stnk_insert_civitas_own_folder
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'stnk-documents'
    AND (SELECT private.current_user_role()) = 'civitas'::public.peran_pengguna
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
  );

DROP POLICY IF EXISTS stnk_update_owner_or_admin ON storage.objects;
CREATE POLICY stnk_update_owner_or_admin
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'stnk-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      OR (SELECT private.is_admin())
    )
  )
  WITH CHECK (
    bucket_id = 'stnk-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      OR (SELECT private.is_admin())
    )
  );

DROP POLICY IF EXISTS stnk_delete_owner_or_admin ON storage.objects;
CREATE POLICY stnk_delete_owner_or_admin
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'stnk-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
      OR (SELECT private.is_admin())
    )
  );

-- ----------------------------------------------------------------------------
-- 2. BUCKET: entry-captures (Petugas, Admin, & Pemilik Transaksi Terkait)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS entry_captures_select_staff_or_owner ON storage.objects;
CREATE POLICY entry_captures_select_staff_or_owner
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'entry-captures'
    AND (
      (SELECT private.is_staff())
      OR EXISTS (
        SELECT 1
        FROM public.transaksi_parkir tp
        JOIN public.kendaraan k ON k.id_kendaraan = tp.id_kendaraan
        WHERE tp.foto_masuk_url = name
          AND k.id_pemilik = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS entry_captures_insert_staff ON storage.objects;
CREATE POLICY entry_captures_insert_staff
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'entry-captures'
    AND (SELECT private.is_staff())
  );

DROP POLICY IF EXISTS entry_captures_update_admin ON storage.objects;
CREATE POLICY entry_captures_update_admin
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'entry-captures'
    AND (SELECT private.is_admin())
  )
  WITH CHECK (
    bucket_id = 'entry-captures'
    AND (SELECT private.is_admin())
  );

DROP POLICY IF EXISTS entry_captures_delete_admin ON storage.objects;
CREATE POLICY entry_captures_delete_admin
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'entry-captures'
    AND (SELECT private.is_admin())
  );

-- ----------------------------------------------------------------------------
-- 3. BUCKET: violation-evidence (Petugas, Admin, Pimpinan, & Pemilik Terkait)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS violation_select_ops_or_owner ON storage.objects;
CREATE POLICY violation_select_ops_or_owner
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'violation-evidence'
    AND (
      (SELECT private.is_ops_or_auditor())
      OR EXISTS (
        SELECT 1
        FROM public.pelanggaran p
        JOIN public.kendaraan k ON k.id_kendaraan = p.id_kendaraan
        WHERE p.foto = name
          AND k.id_pemilik = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS violation_insert_staff ON storage.objects;
CREATE POLICY violation_insert_staff
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'violation-evidence'
    AND (SELECT private.is_staff())
  );

DROP POLICY IF EXISTS violation_update_admin ON storage.objects;
CREATE POLICY violation_update_admin
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'violation-evidence'
    AND (SELECT private.is_admin())
  )
  WITH CHECK (
    bucket_id = 'violation-evidence'
    AND (SELECT private.is_admin())
  );

DROP POLICY IF EXISTS violation_delete_admin ON storage.objects;
CREATE POLICY violation_delete_admin
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'violation-evidence'
    AND (SELECT private.is_admin())
  );
