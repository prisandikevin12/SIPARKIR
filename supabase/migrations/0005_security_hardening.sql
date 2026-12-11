-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul
-- Migration 0005: Security Hardening (Anti-Spam Tamu & Validasi Kepemilikan QRIS)
-- Idempoten: aman dijalankan ulang di Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. INDEKS PENDUKUNG RATE LIMIT & KEUNIKAN REFERENSI PEMBAYARAN
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_kunjungan_tamu_public_burst
  ON public.kunjungan_tamu (created_at DESC)
  WHERE dicatat_oleh IS NULL;

CREATE INDEX IF NOT EXISTS idx_kunjungan_tamu_plat_created
  ON public.kunjungan_tamu (public.plat_key(plat_nomor), created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pembayaran_referensi_sandbox_unique
  ON public.pembayaran (referensi_sandbox)
  WHERE referensi_sandbox IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. HARDENING: PENDAFTARAN KUNJUNGAN TAMU (ANTI-SPAM, COOLDOWN & RATE LIMIT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_register_guest_visit(
  p_plat TEXT,
  p_nama TEXT,
  p_tujuan TEXT,
  p_id_area UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plat_norm TEXT;
  v_plat_key TEXT;
  v_nama TEXT := btrim(COALESCE(p_nama, ''));
  v_tujuan TEXT := btrim(COALESCE(p_tujuan, ''));
  v_area public.area_parkir%ROWTYPE;
  v_existing_tx_id UUID;
  v_blocked_reason TEXT;
  v_last_guest_at TIMESTAMPTZ;
  v_wait_seconds INTEGER;
  v_recent_public_count INTEGER := 0;
  v_seq_val BIGINT;
  v_kode_tiket TEXT;
  v_token_tiket TEXT;
  v_tx public.transaksi_parkir%ROWTYPE;
  v_kunjungan public.kunjungan_tamu%ROWTYPE;
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna := NULL;
  v_is_staff BOOLEAN := false;
BEGIN
  IF v_actor IS NOT NULL THEN
    SELECT peran INTO v_actor_role
    FROM public.pengguna
    WHERE id_pengguna = v_actor AND status = 'aktif';

    v_is_staff := COALESCE(v_actor_role IN ('petugas', 'admin'), false);
  END IF;

  v_plat_norm := public.normalize_plat_nomor(COALESCE(p_plat, ''));
  v_plat_key := public.plat_key(COALESCE(p_plat, ''));

  -- 1. Validasi format plat nomor Indonesia yang sah
  IF v_plat_key = '' OR v_plat_key !~ '^[A-Z]{1,2}[0-9]{1,4}[A-Z]{0,3}$' THEN
    RAISE EXCEPTION 'Format plat nomor Indonesia tidak valid. Contoh yang benar: B 9021 TAM.'
      USING ERRCODE = '22023';
  END IF;

  IF length(v_nama) < 2 OR length(v_nama) > 120 THEN
    RAISE EXCEPTION 'Nama pengunjung tamu wajib diisi (2 hingga 120 karakter).'
      USING ERRCODE = '22023';
  END IF;

  IF length(v_tujuan) < 3 OR length(v_tujuan) > 200 THEN
    RAISE EXCEPTION 'Tujuan kunjungan tamu wajib diisi (3 hingga 200 karakter).'
      USING ERRCODE = '22023';
  END IF;

  -- 2. Tolak jika plat masih memiliki transaksi aktif/menunggu pembayaran/anomali
  SELECT id_transaksi INTO v_existing_tx_id
  FROM public.transaksi_parkir
  WHERE public.plat_key(plat_masuk) = v_plat_key
    AND status IN ('aktif', 'menunggu_pembayaran', 'anomali')
  LIMIT 1;

  IF v_existing_tx_id IS NOT NULL THEN
    RAISE EXCEPTION 'Plat nomor % masih memiliki karcis parkir aktif. Selesaikan atau gunakan cek tiket untuk membukanya.', v_plat_norm
      USING ERRCODE = 'P0001';
  END IF;

  -- 3. Tolak jika plat terdaftar memiliki sanksi blokir aktif
  SELECT s.alasan INTO v_blocked_reason
  FROM public.kendaraan k
  JOIN public.sanksi s ON s.id_kendaraan = k.id_kendaraan
  WHERE public.plat_key(k.plat_nomor) = v_plat_key
    AND s.jenis = 'blokir'
    AND s.status = 'aktif'
    AND s.mulai <= now()
    AND (s.berakhir IS NULL OR s.berakhir > now())
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_blocked_reason IS NOT NULL THEN
    RAISE EXCEPTION 'Kendaraan % sedang dalam sanksi blokir akses parkir: %', v_plat_norm, v_blocked_reason
      USING ERRCODE = 'P0001';
  END IF;

  -- 4. Cooldown 2 menit per plat nomor untuk mencegah spam pendaftaran berulang
  SELECT kt.created_at INTO v_last_guest_at
  FROM public.kunjungan_tamu kt
  WHERE public.plat_key(kt.plat_nomor) = v_plat_key
    AND kt.created_at >= now() - INTERVAL '2 minutes'
  ORDER BY kt.created_at DESC
  LIMIT 1;

  IF v_last_guest_at IS NOT NULL THEN
    v_wait_seconds := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM ((v_last_guest_at + INTERVAL '2 minutes') - now())))::INTEGER
    );
    RAISE EXCEPTION 'Plat nomor % baru saja didaftarkan. Mohon tunggu % detik sebelum mendaftar ulang.', v_plat_norm, v_wait_seconds
      USING ERRCODE = 'P0001';
  END IF;

  -- 5. Anti-burst global untuk pendaftaran publik (maks 10 pendaftaran / menit di luar petugas)
  IF NOT v_is_staff THEN
    SELECT COUNT(*)::INTEGER INTO v_recent_public_count
    FROM public.kunjungan_tamu kt
    WHERE kt.dicatat_oleh IS NULL
      AND kt.created_at >= now() - INTERVAL '1 minute';

    IF v_recent_public_count >= 10 THEN
      RAISE EXCEPTION 'Sistem sedang menerima banyak pendaftaran tamu sekaligus. Mohon coba kembali dalam 1 menit.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 6. Lock area parkir & cek ketersediaan slot
  SELECT * INTO v_area
  FROM public.area_parkir
  WHERE id_area = p_id_area
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Area parkir tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_area.status = 'tutup' THEN
    RAISE EXCEPTION 'Area parkir "%" sedang ditutup.', v_area.nama
      USING ERRCODE = 'P0001';
  END IF;

  IF v_area.slot_terisi >= v_area.kapasitas THEN
    RAISE EXCEPTION 'Area parkir "%" sudah penuh.', v_area.nama
      USING ERRCODE = 'P0001';
  END IF;

  v_seq_val := nextval('public.transaksi_tiket_seq');
  v_kode_tiket := format('SP-%s-%s', to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY'), lpad(v_seq_val::TEXT, 4, '0'));
  v_token_tiket := 'TM-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 10));

  INSERT INTO public.transaksi_parkir (
    kode_tiket,
    id_kendaraan,
    id_area,
    plat_masuk,
    id_petugas_masuk,
    tarif,
    status
  )
  VALUES (
    v_kode_tiket,
    NULL,
    v_area.id_area,
    v_plat_norm,
    CASE WHEN v_is_staff THEN v_actor ELSE NULL END,
    v_area.tarif_flat,
    'aktif'
  )
  RETURNING * INTO v_tx;

  INSERT INTO public.kunjungan_tamu (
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
    v_tx.id_transaksi,
    v_plat_norm,
    v_nama,
    v_tujuan,
    v_token_tiket,
    CASE WHEN v_is_staff THEN v_actor ELSE NULL END,
    v_area.tarif_flat,
    'aktif'
  )
  RETURNING * INTO v_kunjungan;

  UPDATE public.area_parkir
  SET slot_terisi = slot_terisi + 1
  WHERE id_area = v_area.id_area
  RETURNING * INTO v_area;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'KUNJUNGAN_TAMU_DAFTAR',
    'kunjungan_tamu:' || v_kunjungan.id_kunjungan::TEXT,
    jsonb_build_object(
      'kode_tiket', v_kode_tiket,
      'token_tiket', v_token_tiket,
      'plat_nomor', v_plat_norm,
      'nama_tamu', v_nama,
      'id_area', v_area.id_area,
      'sumber', CASE WHEN v_is_staff THEN 'petugas' ELSE 'publik_anon' END
    )
  );

  RETURN jsonb_build_object(
    'id_kunjungan', v_kunjungan.id_kunjungan,
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'token_tiket', v_kunjungan.token_tiket,
    'plat_nomor', v_kunjungan.plat_nomor,
    'nama', v_kunjungan.nama,
    'tujuan', v_kunjungan.tujuan,
    'id_area', v_area.id_area,
    'nama_area', v_area.nama,
    'biaya', v_kunjungan.biaya,
    'waktu_masuk', v_tx.waktu_masuk,
    'slot_terisi', v_area.slot_terisi,
    'kapasitas', v_area.kapasitas
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. HARDENING: VALIDASI KEPEMILIKAN & ROLE PADA KONFIRMASI PEMBAYARAN
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_confirm_payment(
  p_id_transaksi UUID,
  p_metode TEXT,
  p_pakai_eco_point BOOLEAN DEFAULT FALSE,
  p_token_tiket TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna := NULL;
  v_is_staff BOOLEAN := false;
  v_is_owner BOOLEAN := false;
  v_is_valid_guest_token BOOLEAN := false;
  v_token_norm TEXT := upper(btrim(COALESCE(p_token_tiket, '')));
  v_metode_norm TEXT := lower(btrim(COALESCE(p_metode, '')));
  v_pakai_poin BOOLEAN := COALESCE(p_pakai_eco_point, false);
  v_tx public.transaksi_parkir%ROWTYPE;
  v_area public.area_parkir%ROWTYPE;
  v_kunjungan public.kunjungan_tamu%ROWTYPE;
  v_has_kunjungan BOOLEAN := false;
  v_kendaraan public.kendaraan%ROWTYPE;
  v_has_vehicle BOOLEAN := false;
  v_owner public.pengguna%ROWTYPE;
  v_existing_paid_id UUID;
  v_redeem_threshold INTEGER := 100;
  v_redeem_value INTEGER := 3000;
  v_ev_bonus INTEGER := 20;
  v_raw_val TEXT;
  v_poin_digunakan INTEGER := 0;
  v_poin_didapat INTEGER := 0;
  v_jumlah_bayar INTEGER;
  v_saldo_baru INTEGER := 0;
  v_referensi TEXT := NULL;
  v_id_pembayaran UUID;
  v_metode_enum public.metode_pembayaran;
  v_verifikasi_sumber TEXT;
BEGIN
  IF v_metode_norm NOT IN ('qris', 'tunai', 'eco_point') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak valid. Gunakan qris, tunai, atau eco_point.'
      USING ERRCODE = '22023';
  END IF;

  IF v_metode_norm = 'eco_point' THEN
    v_pakai_poin := true;
  END IF;

  IF v_actor IS NOT NULL THEN
    SELECT peran INTO v_actor_role
    FROM public.pengguna
    WHERE id_pengguna = v_actor AND status = 'aktif';

    v_is_staff := COALESCE(v_actor_role IN ('petugas', 'admin'), false);
  END IF;

  -- Lock transaksi terlebih dahulu
  SELECT * INTO v_tx
  FROM public.transaksi_parkir
  WHERE id_transaksi = p_id_transaksi
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi parkir tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Guard status transaksi: hanya boleh dibayar saat aktif / menunggu_pembayaran
  IF v_tx.status = 'anomali' THEN
    RAISE EXCEPTION 'Transaksi % berstatus ANOMALI dan harus diselesaikan petugas terlebih dahulu.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  IF v_tx.status NOT IN ('aktif', 'menunggu_pembayaran') THEN
    RAISE EXCEPTION 'Transaksi % sudah lunas atau selesai dan tidak dapat dibayar ulang.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  -- Idempotent guard terhadap double-payment pada tabel pembayaran
  SELECT id_pembayaran INTO v_existing_paid_id
  FROM public.pembayaran
  WHERE id_transaksi = v_tx.id_transaksi
    AND status = 'lunas'
  LIMIT 1;

  IF v_existing_paid_id IS NOT NULL THEN
    RAISE EXCEPTION 'Transaksi % sudah memiliki pembayaran lunas.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock area_parkir sesuai urutan konsisten (transaksi -> area -> pengguna)
  SELECT * INTO v_area
  FROM public.area_parkir
  WHERE id_area = v_tx.id_area
  FOR UPDATE;

  IF v_tx.id_kendaraan IS NOT NULL THEN
    SELECT * INTO v_kendaraan
    FROM public.kendaraan
    WHERE id_kendaraan = v_tx.id_kendaraan;
    v_has_vehicle := FOUND;
  END IF;

  SELECT * INTO v_kunjungan
  FROM public.kunjungan_tamu
  WHERE id_transaksi = v_tx.id_transaksi;
  v_has_kunjungan := FOUND;

  v_is_owner := (
    v_actor IS NOT NULL
    AND v_actor_role = 'civitas'
    AND v_has_vehicle
    AND v_actor = v_kendaraan.id_pemilik
  );

  v_is_valid_guest_token := (
    v_has_kunjungan
    AND v_token_norm <> ''
    AND v_token_norm = upper(v_kunjungan.token_tiket)
  );

  -- Matriks otorisasi ketat berdasarkan peran & kepemilikan transaksi
  IF v_metode_norm = 'tunai' THEN
    IF NOT v_is_staff THEN
      RAISE EXCEPTION 'Konfirmasi pembayaran tunai hanya diperbolehkan untuk petugas atau administrator.'
        USING ERRCODE = '42501';
    END IF;
    v_verifikasi_sumber := 'pos_petugas_tunai';

  ELSIF v_metode_norm = 'eco_point' OR v_pakai_poin THEN
    IF NOT (v_is_staff OR v_is_owner) THEN
      RAISE EXCEPTION 'Penukaran Eco-Point hanya dapat dilakukan oleh pemilik kendaraan atau petugas.'
        USING ERRCODE = '42501';
    END IF;
    v_verifikasi_sumber := CASE WHEN v_is_staff THEN 'pos_petugas_ecopoint' ELSE 'pemilik_civitas_ecopoint' END;

  ELSE
    -- Metode QRIS Sandbox
    IF v_actor IS NULL THEN
      -- Pemanggil anonim wajib menyertakan token_tiket kunjungan_tamu yang persis cocok
      IF NOT v_is_valid_guest_token THEN
        RAISE EXCEPTION 'Token tiket tamu wajib disertakan dan harus cocok dengan transaksi ini.'
          USING ERRCODE = '42501';
      END IF;
      v_verifikasi_sumber := 'tamu_anon_token_qris';
    ELSIF v_is_staff THEN
      v_verifikasi_sumber := 'pos_petugas_qris';
    ELSIF v_actor_role = 'civitas' THEN
      IF NOT v_is_owner THEN
        RAISE EXCEPTION 'Anda hanya dapat membayar transaksi milik kendaraan Anda sendiri.'
          USING ERRCODE = '42501';
      END IF;
      v_verifikasi_sumber := 'pemilik_civitas_qris';
    ELSE
      IF NOT v_is_valid_guest_token THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menyelesaikan pembayaran QRIS transaksi ini.'
          USING ERRCODE = '42501';
      END IF;
      v_verifikasi_sumber := 'token_tamu_qris';
    END IF;
  END IF;

  -- Baca pengaturan Eco-Point
  SELECT nilai INTO v_raw_val FROM public.pengaturan_sistem WHERE kunci = 'eco_point_redeem_threshold';
  IF v_raw_val IS NOT NULL AND v_raw_val ~ '^[0-9]+$' THEN v_redeem_threshold := v_raw_val::INTEGER; END IF;

  SELECT nilai INTO v_raw_val FROM public.pengaturan_sistem WHERE kunci = 'eco_point_redeem_value';
  IF v_raw_val IS NOT NULL AND v_raw_val ~ '^[0-9]+$' THEN v_redeem_value := v_raw_val::INTEGER; END IF;

  SELECT nilai INTO v_raw_val FROM public.pengaturan_sistem WHERE kunci = 'eco_point_per_kunjungan';
  IF v_raw_val IS NOT NULL AND v_raw_val ~ '^[0-9]+$' THEN v_ev_bonus := v_raw_val::INTEGER; END IF;

  v_jumlah_bayar := v_tx.tarif;

  IF v_has_vehicle THEN
    SELECT * INTO v_owner
    FROM public.pengguna
    WHERE id_pengguna = v_kendaraan.id_pemilik
    FOR UPDATE;

    v_saldo_baru := v_owner.eco_points;

    IF v_pakai_poin THEN
      IF v_owner.eco_points < v_redeem_threshold THEN
        RAISE EXCEPTION 'Saldo Eco-Point tidak mencukupi (% dari % poin yang dibutuhkan).', v_owner.eco_points, v_redeem_threshold
          USING ERRCODE = 'P0001';
      END IF;

      v_poin_digunakan := v_redeem_threshold;
      v_jumlah_bayar := GREATEST(0, v_tx.tarif - v_redeem_value);
      v_saldo_baru := v_saldo_baru - v_poin_digunakan;
    END IF;

    -- Tambah +20 Eco-Point jika kendaraan EV civitas dan kunjungan tidak menukar poin
    IF v_kendaraan.is_ev AND NOT v_pakai_poin THEN
      v_poin_didapat := v_ev_bonus;
      v_saldo_baru := v_saldo_baru + v_poin_didapat;
    END IF;

    IF v_poin_digunakan > 0 OR v_poin_didapat > 0 THEN
      UPDATE public.pengguna
      SET eco_points = v_saldo_baru
      WHERE id_pengguna = v_owner.id_pengguna;
    END IF;
  ELSIF v_pakai_poin THEN
    RAISE EXCEPTION 'Penukaran Eco-Point hanya berlaku untuk kendaraan civitas terdaftar.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_jumlah_bayar = 0 AND v_pakai_poin THEN
    v_metode_enum := 'eco_point'::public.metode_pembayaran;
  ELSE
    v_metode_enum := v_metode_norm::public.metode_pembayaran;
  END IF;

  IF v_metode_enum = 'qris'::public.metode_pembayaran THEN
    v_referensi :=
      'QRIS-SBX-'
      || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDDHH24MISS')
      || '-'
      || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8));
  END IF;

  INSERT INTO public.pembayaran (
    id_kunjungan,
    id_transaksi,
    metode,
    jumlah,
    status,
    id_petugas_konfirmasi,
    referensi_sandbox
  )
  VALUES (
    CASE WHEN v_has_kunjungan THEN v_kunjungan.id_kunjungan ELSE NULL END,
    v_tx.id_transaksi,
    v_metode_enum,
    v_jumlah_bayar,
    'lunas',
    CASE WHEN v_is_staff THEN v_actor ELSE NULL END,
    v_referensi
  )
  RETURNING id_pembayaran INTO v_id_pembayaran;

  UPDATE public.transaksi_parkir
  SET status = 'selesai',
      waktu_keluar = now(),
      plat_keluar = COALESCE(plat_keluar, plat_masuk),
      id_petugas_keluar = COALESCE(id_petugas_keluar, CASE WHEN v_is_staff THEN v_actor ELSE NULL END),
      poin_digunakan = v_poin_digunakan,
      poin_didapat = v_poin_didapat
  WHERE id_transaksi = v_tx.id_transaksi
  RETURNING * INTO v_tx;

  IF v_has_kunjungan THEN
    UPDATE public.kunjungan_tamu
    SET status = 'selesai'
    WHERE id_kunjungan = v_kunjungan.id_kunjungan;
  END IF;

  UPDATE public.area_parkir
  SET slot_terisi = GREATEST(0, slot_terisi - 1)
  WHERE id_area = v_area.id_area
  RETURNING * INTO v_area;

  IF v_has_vehicle THEN
    INSERT INTO public.notifikasi (id_penerima, pesan)
    VALUES (
      v_kendaraan.id_pemilik,
      CASE
        WHEN v_poin_digunakan > 0 THEN
          format('Tiket %s selesai dengan penukaran %s Eco-Point (Gratis Rp0). Sisa saldo: %s poin.', v_tx.kode_tiket, v_poin_digunakan, v_saldo_baru)
        WHEN v_poin_didapat > 0 THEN
          format('Tiket %s lunas (Rp%s). Anda memperoleh +%s Eco-Point EV! Saldo: %s poin.', v_tx.kode_tiket, v_jumlah_bayar, v_poin_didapat, v_saldo_baru)
        ELSE
          format('Tiket %s selesai dan lunas (Rp%s via %s).', v_tx.kode_tiket, v_jumlah_bayar, upper(v_metode_enum::TEXT))
      END
    );
  END IF;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'PEMBAYARAN_LUNAS',
    'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
    jsonb_build_object(
      'id_pembayaran', v_id_pembayaran,
      'kode_tiket', v_tx.kode_tiket,
      'metode', v_metode_enum,
      'jumlah_dibayar', v_jumlah_bayar,
      'poin_digunakan', v_poin_digunakan,
      'poin_didapat', v_poin_didapat,
      'referensi_sandbox', v_referensi,
      'verifikasi_sumber', v_verifikasi_sumber
    )
  );

  RETURN jsonb_build_object(
    'gate_action', 'OPEN_GATE',
    'id_pembayaran', v_id_pembayaran,
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'metode', v_metode_enum,
    'jumlah_dibayar', v_jumlah_bayar,
    'poin_digunakan', v_poin_digunakan,
    'poin_didapat', v_poin_didapat,
    'saldo_eco_points_baru', v_saldo_baru,
    'referensi_sandbox', v_referensi,
    'status_transaksi', v_tx.status,
    'waktu_keluar', v_tx.waktu_keluar,
    'slot_terisi', v_area.slot_terisi
  );
END;
$$;

-- Pastikan least-privilege execute grants tetap terjaga
REVOKE ALL ON FUNCTION public.rpc_register_guest_visit(TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_register_guest_visit(TEXT, TEXT, TEXT, UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_confirm_payment(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_payment(UUID, TEXT, BOOLEAN, TEXT) TO anon, authenticated;
