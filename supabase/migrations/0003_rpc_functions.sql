-- ============================================================================
-- SIPARKIR — Universitas Esa Unggul
-- Migration 0003: Atomic PostgreSQL RPC Functions (NKF-05 & Audit Trail)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. AUTHENTICATION & LOCKOUT (5x Gagal Login -> Kunci 15 Menit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_check_login_lockout(p_username TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_identifier TEXT := lower(btrim(COALESCE(p_username, '')));
  v_user public.pengguna%ROWTYPE;
  v_max_attempts INTEGER := 5;
  v_raw_max TEXT;
  v_remaining INTEGER;
  v_retry_seconds INTEGER := 0;
BEGIN
  IF v_identifier = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'is_locked', false,
      'is_inactive', false,
      'email', null,
      'failed_attempts', 0,
      'remaining_attempts', v_max_attempts,
      'locked_until', null,
      'retry_after_seconds', 0
    );
  END IF;

  SELECT nilai INTO v_raw_max
  FROM public.pengaturan_sistem
  WHERE kunci = 'max_failed_login_attempts';

  IF v_raw_max IS NOT NULL AND v_raw_max ~ '^[0-9]+$' THEN
    v_max_attempts := v_raw_max::INTEGER;
  END IF;

  SELECT * INTO v_user
  FROM public.pengguna
  WHERE lower(username) = v_identifier
     OR lower(email) = v_identifier
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'is_locked', false,
      'is_inactive', false,
      'email', null,
      'failed_attempts', 0,
      'remaining_attempts', v_max_attempts,
      'locked_until', null,
      'retry_after_seconds', 0
    );
  END IF;

  -- Auto-unlock jika masa lockout sudah lewat
  IF v_user.status = 'terkunci' AND v_user.locked_until IS NOT NULL AND v_user.locked_until <= now() THEN
    UPDATE public.pengguna
    SET status = 'aktif',
        failed_login_attempts = 0,
        locked_until = NULL
    WHERE id_pengguna = v_user.id_pengguna
    RETURNING * INTO v_user;
  END IF;

  IF v_user.status = 'terkunci' THEN
    IF v_user.locked_until IS NOT NULL AND v_user.locked_until > now() THEN
      v_retry_seconds := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_user.locked_until - now())))::INTEGER);
    END IF;

    RETURN jsonb_build_object(
      'found', true,
      'is_locked', true,
      'is_inactive', false,
      'email', v_user.email,
      'failed_attempts', v_user.failed_login_attempts,
      'remaining_attempts', 0,
      'locked_until', v_user.locked_until,
      'retry_after_seconds', v_retry_seconds
    );
  END IF;

  IF v_user.status = 'nonaktif' THEN
    RETURN jsonb_build_object(
      'found', true,
      'is_locked', false,
      'is_inactive', true,
      'email', v_user.email,
      'failed_attempts', v_user.failed_login_attempts,
      'remaining_attempts', 0,
      'locked_until', null,
      'retry_after_seconds', 0
    );
  END IF;

  v_remaining := GREATEST(0, v_max_attempts - v_user.failed_login_attempts);

  RETURN jsonb_build_object(
    'found', true,
    'is_locked', false,
    'is_inactive', false,
    'email', v_user.email,
    'failed_attempts', v_user.failed_login_attempts,
    'remaining_attempts', v_remaining,
    'locked_until', null,
    'retry_after_seconds', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_record_login_attempt(
  p_username TEXT,
  p_success BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_identifier TEXT := lower(btrim(COALESCE(p_username, '')));
  v_user public.pengguna%ROWTYPE;
  v_max_attempts INTEGER := 5;
  v_lock_minutes INTEGER := 15;
  v_raw_val TEXT;
  v_new_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
  v_is_locked BOOLEAN := false;
BEGIN
  IF v_identifier = '' THEN
    RETURN jsonb_build_object(
      'recorded', false,
      'is_locked', false,
      'failed_attempts', 0,
      'remaining_attempts', v_max_attempts,
      'locked_until', null
    );
  END IF;

  SELECT nilai INTO v_raw_val FROM public.pengaturan_sistem WHERE kunci = 'max_failed_login_attempts';
  IF v_raw_val IS NOT NULL AND v_raw_val ~ '^[0-9]+$' THEN
    v_max_attempts := v_raw_val::INTEGER;
  END IF;

  SELECT nilai INTO v_raw_val FROM public.pengaturan_sistem WHERE kunci = 'lockout_duration_minutes';
  IF v_raw_val IS NOT NULL AND v_raw_val ~ '^[0-9]+$' THEN
    v_lock_minutes := v_raw_val::INTEGER;
  END IF;

  SELECT * INTO v_user
  FROM public.pengguna
  WHERE lower(username) = v_identifier
     OR lower(email) = v_identifier
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'recorded', false,
      'is_locked', false,
      'failed_attempts', 0,
      'remaining_attempts', v_max_attempts,
      'locked_until', null
    );
  END IF;

  IF p_success THEN
    IF auth.uid() IS DISTINCT FROM v_user.id_pengguna THEN
      RAISE EXCEPTION 'Autentikasi pengguna tidak valid untuk reset percobaan login.'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.pengguna
    SET failed_login_attempts = 0,
        locked_until = NULL,
        status = CASE WHEN status = 'terkunci' THEN 'aktif'::public.status_pengguna ELSE status END
    WHERE id_pengguna = v_user.id_pengguna
    RETURNING * INTO v_user;

    INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
    VALUES (
      v_user.id_pengguna,
      'LOGIN_BERHASIL',
      'pengguna:' || v_user.id_pengguna::TEXT,
      jsonb_build_object('username', v_user.username, 'peran', v_user.peran)
    );

    RETURN jsonb_build_object(
      'recorded', true,
      'is_locked', false,
      'failed_attempts', 0,
      'remaining_attempts', v_max_attempts,
      'locked_until', null
    );
  END IF;

  -- Gagal login
  IF v_user.status = 'terkunci' AND v_user.locked_until IS NOT NULL AND v_user.locked_until > now() THEN
    RETURN jsonb_build_object(
      'recorded', true,
      'is_locked', true,
      'failed_attempts', v_user.failed_login_attempts,
      'remaining_attempts', 0,
      'locked_until', v_user.locked_until
    );
  END IF;

  IF v_user.status = 'terkunci' AND (v_user.locked_until IS NULL OR v_user.locked_until <= now()) THEN
    v_new_attempts := 1;
  ELSE
    v_new_attempts := v_user.failed_login_attempts + 1;
  END IF;

  IF v_new_attempts >= v_max_attempts THEN
    v_is_locked := true;
    v_locked_until := now() + make_interval(mins => v_lock_minutes);

    UPDATE public.pengguna
    SET failed_login_attempts = v_new_attempts,
        status = 'terkunci',
        locked_until = v_locked_until
    WHERE id_pengguna = v_user.id_pengguna;

    INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
    VALUES (
      v_user.id_pengguna,
      'AKUN_TERKUNCI_5X',
      'pengguna:' || v_user.id_pengguna::TEXT,
      jsonb_build_object(
        'username', v_user.username,
        'failed_attempts', v_new_attempts,
        'locked_until', v_locked_until
      )
    );
  ELSE
    v_locked_until := NULL;

    UPDATE public.pengguna
    SET failed_login_attempts = v_new_attempts,
        locked_until = NULL
    WHERE id_pengguna = v_user.id_pengguna;
  END IF;

  RETURN jsonb_build_object(
    'recorded', true,
    'is_locked', v_is_locked,
    'failed_attempts', v_new_attempts,
    'remaining_attempts', GREATEST(0, v_max_attempts - v_new_attempts),
    'locked_until', v_locked_until
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. ENTRY ANPR & PENERBITAN KARCIS DIGITAL (KF-03 / REQ-10)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_vehicle_entry(
  p_plat TEXT,
  p_id_area UUID,
  p_foto_url TEXT DEFAULT NULL,
  p_nama_tamu TEXT DEFAULT NULL,
  p_tujuan TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_plat_norm TEXT;
  v_plat_key TEXT;
  v_area public.area_parkir%ROWTYPE;
  v_kendaraan public.kendaraan%ROWTYPE;
  v_sanksi public.sanksi%ROWTYPE;
  v_existing_tx_id UUID;
  v_seq_val BIGINT;
  v_kode_tiket TEXT;
  v_token_tiket TEXT := NULL;
  v_tx public.transaksi_parkir%ROWTYPE;
  v_tipe TEXT := 'tamu';
  v_is_ev BOOLEAN := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mencatat kendaraan masuk.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role NOT IN ('petugas', 'admin') THEN
    RAISE EXCEPTION 'Hanya petugas atau admin yang berwenang mengoperasikan gerbang masuk.'
      USING ERRCODE = '42501';
  END IF;

  v_plat_norm := public.normalize_plat_nomor(COALESCE(p_plat, ''));
  v_plat_key := public.plat_key(COALESCE(p_plat, ''));

  IF v_plat_key = '' OR length(v_plat_key) < 3 THEN
    RAISE EXCEPTION 'Format plat nomor kendaraan tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  -- 1) Cek duplikasi transaksi aktif / menunggu_pembayaran / anomali
  SELECT id_transaksi INTO v_existing_tx_id
  FROM public.transaksi_parkir
  WHERE public.plat_key(plat_masuk) = v_plat_key
    AND status IN ('aktif', 'menunggu_pembayaran', 'anomali')
  LIMIT 1;

  IF v_existing_tx_id IS NOT NULL THEN
    RAISE EXCEPTION 'Kendaraan dengan plat % masih memiliki transaksi parkir aktif.', v_plat_norm
      USING ERRCODE = 'P0001';
  END IF;

  -- 2) Lock area parkir secara atomik dan cek kapasitas/status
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
    RAISE EXCEPTION 'Kapasitas area parkir "%" sudah penuh (%/%).', v_area.nama, v_area.slot_terisi, v_area.kapasitas
      USING ERRCODE = 'P0001';
  END IF;

  -- 3) Cek apakah plat terdaftar sebagai kendaraan civitas yang disetujui
  SELECT * INTO v_kendaraan
  FROM public.kendaraan
  WHERE public.plat_key(plat_nomor) = v_plat_key
    AND status = 'disetujui'
  LIMIT 1;

  IF FOUND THEN
    -- Cek sanksi blokir aktif
    SELECT * INTO v_sanksi
    FROM public.sanksi
    WHERE id_kendaraan = v_kendaraan.id_kendaraan
      AND jenis = 'blokir'
      AND status = 'aktif'
      AND mulai <= now()
      AND (berakhir IS NULL OR berakhir > now())
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Akses kendaraan % diblokir karena sanksi aktif: %', v_plat_norm, v_sanksi.alasan
        USING ERRCODE = 'P0001';
    END IF;

    v_tipe := 'civitas';
    v_is_ev := v_kendaraan.is_ev;
  END IF;

  -- 4) Terbitkan kode tiket unik
  v_seq_val := nextval('public.transaksi_tiket_seq');
  v_kode_tiket := format('SP-%s-%s', to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY'), lpad(v_seq_val::TEXT, 4, '0'));

  INSERT INTO public.transaksi_parkir (
    kode_tiket,
    id_kendaraan,
    id_area,
    plat_masuk,
    foto_masuk_url,
    id_petugas_masuk,
    tarif,
    status
  )
  VALUES (
    v_kode_tiket,
    CASE WHEN v_tipe = 'civitas' THEN v_kendaraan.id_kendaraan ELSE NULL END,
    v_area.id_area,
    v_plat_norm,
    NULLIF(btrim(COALESCE(p_foto_url, '')), ''),
    v_actor,
    v_area.tarif_flat,
    'aktif'
  )
  RETURNING * INTO v_tx;

  -- 5) Jika tamu, catat kunjungan_tamu; jika civitas, kirim notifikasi
  IF v_tipe = 'tamu' THEN
    v_token_tiket := 'TM-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 10));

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
      COALESCE(NULLIF(btrim(p_nama_tamu), ''), 'Pengunjung Tamu'),
      COALESCE(NULLIF(btrim(p_tujuan), ''), 'Kunjungan Kampus UEU'),
      v_token_tiket,
      v_actor,
      v_area.tarif_flat,
      'aktif'
    );
  ELSE
    INSERT INTO public.notifikasi (id_penerima, pesan)
    VALUES (
      v_kendaraan.id_pemilik,
      format('Kendaraan %s masuk di %s. Karcis Digital %s aktif.', v_plat_norm, v_area.nama, v_kode_tiket)
    );
  END IF;

  -- 6) Tambah slot_terisi secara atomik (+1)
  UPDATE public.area_parkir
  SET slot_terisi = slot_terisi + 1
  WHERE id_area = v_area.id_area
  RETURNING * INTO v_area;

  -- 7) Audit log
  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'KENDARAAN_MASUK',
    'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
    jsonb_build_object(
      'kode_tiket', v_kode_tiket,
      'plat_masuk', v_plat_norm,
      'id_area', v_area.id_area,
      'nama_area', v_area.nama,
      'tipe_pengunjung', v_tipe,
      'is_ev', v_is_ev
    )
  );

  RETURN jsonb_build_object(
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'plat_masuk', v_tx.plat_masuk,
    'id_area', v_area.id_area,
    'nama_area', v_area.nama,
    'slot_terisi', v_area.slot_terisi,
    'kapasitas', v_area.kapasitas,
    'tarif', v_tx.tarif,
    'tipe_pengunjung', v_tipe,
    'token_tiket', v_token_tiket,
    'waktu_masuk', v_tx.waktu_masuk,
    'is_ev', v_is_ev
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. PENDAFTARAN & TIKET TAMU PUBLIK (KF-08)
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
  v_seq_val BIGINT;
  v_kode_tiket TEXT;
  v_token_tiket TEXT;
  v_tx public.transaksi_parkir%ROWTYPE;
  v_kunjungan public.kunjungan_tamu%ROWTYPE;
  v_actor UUID := auth.uid();
BEGIN
  v_plat_norm := public.normalize_plat_nomor(COALESCE(p_plat, ''));
  v_plat_key := public.plat_key(COALESCE(p_plat, ''));

  IF v_plat_key = '' OR length(v_plat_key) < 3 THEN
    RAISE EXCEPTION 'Format plat nomor kendaraan tamu tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF v_nama = '' OR v_tujuan = '' THEN
    RAISE EXCEPTION 'Nama tamu dan tujuan kunjungan wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  SELECT id_transaksi INTO v_existing_tx_id
  FROM public.transaksi_parkir
  WHERE public.plat_key(plat_masuk) = v_plat_key
    AND status IN ('aktif', 'menunggu_pembayaran', 'anomali')
  LIMIT 1;

  IF v_existing_tx_id IS NOT NULL THEN
    RAISE EXCEPTION 'Plat nomor % masih memiliki karcis parkir aktif.', v_plat_norm
      USING ERRCODE = 'P0001';
  END IF;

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
    v_actor,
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
    v_actor,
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
      'id_area', v_area.id_area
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

CREATE OR REPLACE FUNCTION public.rpc_get_guest_ticket(p_token_tiket TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token TEXT := upper(btrim(COALESCE(p_token_tiket, '')));
  v_rec RECORD;
  v_pay RECORD;
BEGIN
  IF v_token = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT
    kt.id_kunjungan,
    kt.id_transaksi,
    tp.kode_tiket,
    kt.token_tiket,
    kt.plat_nomor,
    kt.nama,
    kt.tujuan,
    ap.nama AS nama_area,
    tp.waktu_masuk,
    tp.waktu_keluar,
    kt.biaya,
    tp.tarif,
    kt.status AS status_kunjungan,
    tp.status AS status_transaksi
  INTO v_rec
  FROM public.kunjungan_tamu kt
  JOIN public.transaksi_parkir tp ON tp.id_transaksi = kt.id_transaksi
  JOIN public.area_parkir ap ON ap.id_area = tp.id_area
  WHERE upper(kt.token_tiket) = v_token
     OR upper(tp.kode_tiket) = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT metode, jumlah, status, waktu, referensi_sandbox
  INTO v_pay
  FROM public.pembayaran
  WHERE id_transaksi = v_rec.id_transaksi
  ORDER BY waktu DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'found', true,
    'id_kunjungan', v_rec.id_kunjungan,
    'id_transaksi', v_rec.id_transaksi,
    'kode_tiket', v_rec.kode_tiket,
    'token_tiket', v_rec.token_tiket,
    'plat_nomor', v_rec.plat_nomor,
    'nama', v_rec.nama,
    'tujuan', v_rec.tujuan,
    'nama_area', v_rec.nama_area,
    'waktu_masuk', v_rec.waktu_masuk,
    'waktu_keluar', v_rec.waktu_keluar,
    'biaya', v_rec.biaya,
    'tarif', v_rec.tarif,
    'status_kunjungan', v_rec.status_kunjungan,
    'status_transaksi', v_rec.status_transaksi,
    'pembayaran_terakhir', CASE
      WHEN v_pay.metode IS NOT NULL THEN jsonb_build_object(
        'metode', v_pay.metode,
        'jumlah', v_pay.jumlah,
        'status', v_pay.status,
        'waktu', v_pay.waktu,
        'referensi_sandbox', v_pay.referensi_sandbox
      )
      ELSE NULL
    END
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. VALIDASI KELUAR & ANTI-GHOST TICKET (KF-05 / REQ-11..12)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_validate_exit(
  p_kode_tiket TEXT,
  p_plat_anpr TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_kode TEXT := upper(btrim(COALESCE(p_kode_tiket, '')));
  v_plat_anpr_norm TEXT;
  v_plat_anpr_key TEXT;
  v_tx public.transaksi_parkir%ROWTYPE;
  v_area_nama TEXT;
  v_kendaraan public.kendaraan%ROWTYPE;
  v_has_vehicle BOOLEAN := false;
  v_owner_points INTEGER := 0;
  v_redeem_threshold INTEGER := 100;
  v_raw_threshold TEXT;
  v_id_pelanggaran UUID;
  v_id_insiden UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk validasi keluar.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role NOT IN ('petugas', 'admin') THEN
    RAISE EXCEPTION 'Hanya petugas atau admin yang berwenang memvalidasi keluar gerbang.'
      USING ERRCODE = '42501';
  END IF;

  IF v_kode = '' THEN
    RAISE EXCEPTION 'Kode tiket atau token QR wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  v_plat_anpr_norm := public.normalize_plat_nomor(COALESCE(p_plat_anpr, ''));
  v_plat_anpr_key := public.plat_key(COALESCE(p_plat_anpr, ''));

  IF v_plat_anpr_key = '' OR length(v_plat_anpr_key) < 3 THEN
    RAISE EXCEPTION 'Format plat nomor ANPR keluar tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  -- Cari dan lock transaksi berdasarkan kode_tiket atau token_tiket tamu
  SELECT tp.* INTO v_tx
  FROM public.transaksi_parkir tp
  LEFT JOIN public.kunjungan_tamu kt ON kt.id_transaksi = tp.id_transaksi
  WHERE upper(tp.kode_tiket) = v_kode
     OR upper(COALESCE(kt.token_tiket, '')) = v_kode
  LIMIT 1
  FOR UPDATE OF tp;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tiket parkir "%" tidak ditemukan.', v_kode
      USING ERRCODE = 'P0002';
  END IF;

  IF v_tx.status = 'selesai' THEN
    RAISE EXCEPTION 'Tiket % sudah berstatus selesai.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  SELECT nama INTO v_area_nama
  FROM public.area_parkir
  WHERE id_area = v_tx.id_area;

  IF v_tx.id_kendaraan IS NOT NULL THEN
    SELECT * INTO v_kendaraan
    FROM public.kendaraan
    WHERE id_kendaraan = v_tx.id_kendaraan;
    v_has_vehicle := FOUND;
  END IF;

  -- Cek Anti-Ghost Ticket Mismatch
  IF public.plat_key(v_tx.plat_masuk) <> v_plat_anpr_key THEN
    UPDATE public.transaksi_parkir
    SET status = 'anomali',
        plat_keluar = v_plat_anpr_norm,
        id_petugas_keluar = v_actor
    WHERE id_transaksi = v_tx.id_transaksi
    RETURNING * INTO v_tx;

    INSERT INTO public.pelanggaran (
      id_kendaraan,
      id_transaksi,
      jenis,
      lokasi,
      id_petugas,
      poin,
      keterangan
    )
    VALUES (
      v_tx.id_kendaraan,
      v_tx.id_transaksi,
      'anti_ghost_mismatch',
      COALESCE(v_area_nama, 'Gerbang Keluar'),
      v_actor,
      30,
      format('Mismatch Anti-Ghost Ticket: plat masuk %s vs plat ANPR keluar %s', v_tx.plat_masuk, v_plat_anpr_norm)
    )
    RETURNING id_pelanggaran INTO v_id_pelanggaran;

    INSERT INTO public.insiden (
      id_pelapor,
      id_kendaraan,
      id_transaksi,
      jenis,
      deskripsi,
      status,
      catatan
    )
    VALUES (
      v_actor,
      v_tx.id_kendaraan,
      v_tx.id_transaksi,
      'anti_ghost_mismatch',
      format('Deteksi Anti-Ghost Ticket pada tiket %s. Plat masuk: %s, Plat keluar ANPR: %s.', v_tx.kode_tiket, v_tx.plat_masuk, v_plat_anpr_norm),
      'terbuka',
      'Palang ditahan otomatis oleh sistem.'
    )
    RETURNING id_insiden INTO v_id_insiden;

    IF v_has_vehicle THEN
      INSERT INTO public.notifikasi (id_penerima, pesan)
      VALUES (
        v_kendaraan.id_pemilik,
        format('PERINGATAN ANOMALI: Tiket %s (%s) terdeteksi tidak cocok di gerbang keluar (%s). Hubungi petugas parkir.', v_tx.kode_tiket, v_tx.plat_masuk, v_plat_anpr_norm)
      );
    END IF;

    INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
    VALUES (
      v_actor,
      'ANTI_GHOST_MISMATCH',
      'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
      jsonb_build_object(
        'kode_tiket', v_tx.kode_tiket,
        'plat_masuk', v_tx.plat_masuk,
        'plat_keluar_anpr', v_plat_anpr_norm,
        'id_pelanggaran', v_id_pelanggaran,
        'id_insiden', v_id_insiden
      )
    );

    RETURN jsonb_build_object(
      'gate_action', 'HOLD_GATE',
      'is_mismatch', true,
      'id_transaksi', v_tx.id_transaksi,
      'kode_tiket', v_tx.kode_tiket,
      'plat_masuk', v_tx.plat_masuk,
      'plat_keluar', v_plat_anpr_norm,
      'status', v_tx.status,
      'id_pelanggaran', v_id_pelanggaran,
      'id_insiden', v_id_insiden,
      'pesan', format('ANOMALI ANTI-GHOST TICKET! Plat masuk (%s) tidak cocok dengan ANPR keluar (%s). Palang ditahan.', v_tx.plat_masuk, v_plat_anpr_norm)
    );
  END IF;

  -- Jika transaksi sebelumnya sudah anomali, wajib resolusi dulu
  IF v_tx.status = 'anomali' THEN
    RAISE EXCEPTION 'Transaksi % berstatus ANOMALI dan harus diselesaikan melalui resolusi anomali terlebih dahulu.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  -- Cocok -> lanjut ke menunggu_pembayaran
  UPDATE public.transaksi_parkir
  SET status = CASE WHEN status = 'lunas' THEN 'lunas'::public.status_transaksi ELSE 'menunggu_pembayaran'::public.status_transaksi END,
      plat_keluar = v_plat_anpr_norm,
      id_petugas_keluar = v_actor
  WHERE id_transaksi = v_tx.id_transaksi
  RETURNING * INTO v_tx;

  SELECT nilai INTO v_raw_threshold
  FROM public.pengaturan_sistem
  WHERE kunci = 'eco_point_redeem_threshold';

  IF v_raw_threshold IS NOT NULL AND v_raw_threshold ~ '^[0-9]+$' THEN
    v_redeem_threshold := v_raw_threshold::INTEGER;
  END IF;

  IF v_has_vehicle THEN
    SELECT eco_points INTO v_owner_points
    FROM public.pengguna
    WHERE id_pengguna = v_kendaraan.id_pemilik;
  END IF;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'VALIDASI_KELUAR_COCOK',
    'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
    jsonb_build_object(
      'kode_tiket', v_tx.kode_tiket,
      'plat_masuk', v_tx.plat_masuk,
      'plat_keluar', v_plat_anpr_norm,
      'tarif', v_tx.tarif
    )
  );

  RETURN jsonb_build_object(
    'gate_action', 'PROCEED_PAYMENT',
    'is_mismatch', false,
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'plat_masuk', v_tx.plat_masuk,
    'plat_keluar', v_plat_anpr_norm,
    'nama_area', COALESCE(v_area_nama, 'Area Parkir'),
    'waktu_masuk', v_tx.waktu_masuk,
    'tarif', v_tx.tarif,
    'status', v_tx.status,
    'is_ev', CASE WHEN v_has_vehicle THEN v_kendaraan.is_ev ELSE false END,
    'owner_eco_points', COALESCE(v_owner_points, 0),
    'eco_point_threshold', v_redeem_threshold,
    'can_redeem_eco_point', (v_has_vehicle AND COALESCE(v_owner_points, 0) >= v_redeem_threshold),
    'pesan', format('Plat %s cocok. Lanjutkan pembayaran sebesar Rp%s.', v_tx.plat_masuk, v_tx.tarif)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. KONFIRMASI PEMBAYARAN (QRIS SANDBOX / TUNAI / ECO-POINT)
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
  v_metode_norm TEXT := lower(btrim(COALESCE(p_metode, '')));
  v_pakai_poin BOOLEAN := COALESCE(p_pakai_eco_point, false);
  v_tx public.transaksi_parkir%ROWTYPE;
  v_area public.area_parkir%ROWTYPE;
  v_kunjungan public.kunjungan_tamu%ROWTYPE;
  v_has_kunjungan BOOLEAN := false;
  v_kendaraan public.kendaraan%ROWTYPE;
  v_has_vehicle BOOLEAN := false;
  v_owner public.pengguna%ROWTYPE;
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

  IF v_tx.status = 'selesai' THEN
    RAISE EXCEPTION 'Transaksi % sudah selesai dan lunas.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  IF v_tx.status = 'anomali' THEN
    RAISE EXCEPTION 'Transaksi % berstatus ANOMALI dan harus diselesaikan terlebih dahulu.', v_tx.kode_tiket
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

  -- Validasi otorisasi pemanggil berdasarkan metode pembayaran
  IF v_metode_norm = 'tunai' THEN
    IF v_actor_role NOT IN ('petugas', 'admin') THEN
      RAISE EXCEPTION 'Konfirmasi pembayaran tunai hanya boleh dilakukan oleh petugas atau admin.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_metode_norm = 'eco_point' THEN
    IF NOT (
      v_actor_role IN ('petugas', 'admin')
      OR (v_has_vehicle AND v_actor = v_kendaraan.id_pemilik)
    ) THEN
      RAISE EXCEPTION 'Penukaran Eco-Point hanya dapat dilakukan oleh pemilik kendaraan atau petugas.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- QRIS Sandbox: boleh oleh petugas/admin, pemilik kendaraan, atau tamu dengan token_tiket cocok
    IF NOT (
      v_actor_role IN ('petugas', 'admin')
      OR (v_has_vehicle AND v_actor = v_kendaraan.id_pemilik)
      OR (v_has_kunjungan AND upper(btrim(COALESCE(p_token_tiket, ''))) = upper(v_kunjungan.token_tiket))
    ) THEN
      RAISE EXCEPTION 'Anda tidak memiliki izin untuk menyelesaikan pembayaran QRIS transaksi ini.'
        USING ERRCODE = '42501';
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
    v_referensi := 'QRIS-SBX-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 12));
  END IF;

  -- Catat pembayaran (menghindari duplikat lunas)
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
    CASE WHEN v_actor_role IN ('petugas', 'admin') THEN v_actor ELSE NULL END,
    v_referensi
  )
  RETURNING id_pembayaran INTO v_id_pembayaran;

  -- Tutup transaksi parkir & kurangi slot terisi
  UPDATE public.transaksi_parkir
  SET status = 'selesai',
      waktu_keluar = now(),
      plat_keluar = COALESCE(plat_keluar, plat_masuk),
      id_petugas_keluar = COALESCE(id_petugas_keluar, CASE WHEN v_actor_role IN ('petugas', 'admin') THEN v_actor ELSE NULL END),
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
      'referensi_sandbox', v_referensi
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

-- ----------------------------------------------------------------------------
-- 6. EMERGENCY ASSISTANCE HP MATI / HILANG (KF-06 / UC-07 / T-04)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_emergency_exit(
  p_id_transaksi UUID,
  p_catatan_stnk TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_catatan TEXT := btrim(COALESCE(p_catatan_stnk, ''));
  v_tx public.transaksi_parkir%ROWTYPE;
  v_area public.area_parkir%ROWTYPE;
  v_kendaraan public.kendaraan%ROWTYPE;
  v_has_vehicle BOOLEAN := false;
  v_ev_bonus INTEGER := 20;
  v_raw_bonus TEXT;
  v_poin_didapat INTEGER := 0;
  v_id_insiden UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk akses bantuan darurat.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role NOT IN ('petugas', 'admin') THEN
    RAISE EXCEPTION 'Hanya petugas atau admin yang berwenang membuka palang darurat.'
      USING ERRCODE = '42501';
  END IF;

  IF v_catatan = '' THEN
    RAISE EXCEPTION 'Catatan verifikasi STNK fisik wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tx
  FROM public.transaksi_parkir
  WHERE id_transaksi = p_id_transaksi
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi parkir tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_tx.status = 'selesai' THEN
    RAISE EXCEPTION 'Transaksi % sudah berstatus selesai.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  IF v_tx.status = 'anomali' THEN
    RAISE EXCEPTION 'Transaksi % berstatus ANOMALI; selesaikan via resolusi anomali.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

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

  IF v_has_vehicle AND v_kendaraan.is_ev THEN
    SELECT nilai INTO v_raw_bonus FROM public.pengaturan_sistem WHERE kunci = 'eco_point_per_kunjungan';
    IF v_raw_bonus IS NOT NULL AND v_raw_bonus ~ '^[0-9]+$' THEN v_ev_bonus := v_raw_bonus::INTEGER; END IF;

    v_poin_didapat := v_ev_bonus;

    UPDATE public.pengguna
    SET eco_points = eco_points + v_poin_didapat
    WHERE id_pengguna = v_kendaraan.id_pemilik;
  END IF;

  UPDATE public.transaksi_parkir
  SET status = 'selesai',
      waktu_keluar = now(),
      plat_keluar = COALESCE(plat_keluar, plat_masuk),
      id_petugas_keluar = v_actor,
      poin_didapat = v_poin_didapat
  WHERE id_transaksi = v_tx.id_transaksi
  RETURNING * INTO v_tx;

  UPDATE public.kunjungan_tamu
  SET status = 'selesai'
  WHERE id_transaksi = v_tx.id_transaksi;

  UPDATE public.area_parkir
  SET slot_terisi = GREATEST(0, slot_terisi - 1)
  WHERE id_area = v_area.id_area
  RETURNING * INTO v_area;

  INSERT INTO public.insiden (
    id_pelapor,
    id_kendaraan,
    id_transaksi,
    jenis,
    deskripsi,
    status,
    catatan
  )
  VALUES (
    v_actor,
    v_tx.id_kendaraan,
    v_tx.id_transaksi,
    'emergency_hp_mati',
    format('Bantuan darurat HP mati/hilang untuk plat %s (tiket %s).', v_tx.plat_masuk, v_tx.kode_tiket),
    'selesai',
    v_catatan
  )
  RETURNING id_insiden INTO v_id_insiden;

  IF v_has_vehicle THEN
    INSERT INTO public.notifikasi (id_penerima, pesan)
    VALUES (
      v_kendaraan.id_pemilik,
      format('Bantuan darurat gerbang keluar untuk %s (%s) telah diverifikasi petugas.', v_tx.plat_masuk, v_tx.kode_tiket)
    );
  END IF;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'BUKA_PALANG_DARURAT',
    'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
    jsonb_build_object(
      'kode_tiket', v_tx.kode_tiket,
      'plat_masuk', v_tx.plat_masuk,
      'id_insiden', v_id_insiden,
      'catatan_stnk', v_catatan
    )
  );

  RETURN jsonb_build_object(
    'gate_action', 'OPEN_GATE',
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'id_insiden', v_id_insiden,
    'waktu_keluar', v_tx.waktu_keluar,
    'slot_terisi', v_area.slot_terisi,
    'poin_didapat', v_poin_didapat,
    'pesan', format('Palang darurat dibuka untuk %s (%s).', v_tx.plat_masuk, v_tx.kode_tiket)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. VERIFIKASI STNK KENDARAAN CIVITAS OLEH ADMIN (KF-02 / REQ-05..06)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_verify_vehicle(
  p_id_kendaraan UUID,
  p_keputusan TEXT,
  p_alasan TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_keputusan TEXT := lower(btrim(COALESCE(p_keputusan, '')));
  v_alasan TEXT := NULLIF(btrim(COALESCE(p_alasan, '')), '');
  v_kendaraan public.kendaraan%ROWTYPE;
  v_kode_qr TEXT := NULL;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi admin diperlukan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role <> 'admin' THEN
    RAISE EXCEPTION 'Hanya administrator yang berwenang memverifikasi STNK kendaraan.'
      USING ERRCODE = '42501';
  END IF;

  IF v_keputusan NOT IN ('disetujui', 'ditolak') THEN
    RAISE EXCEPTION 'Keputusan verifikasi harus disetujui atau ditolak.'
      USING ERRCODE = '22023';
  END IF;

  IF v_keputusan = 'ditolak' AND v_alasan IS NULL THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi saat menolak pengajuan kendaraan.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_kendaraan
  FROM public.kendaraan
  WHERE id_kendaraan = p_id_kendaraan
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data kendaraan tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_keputusan = 'disetujui' THEN
    v_kode_qr := COALESCE(
      v_kendaraan.kode_qr,
      'QR-UEU-' || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 12))
    );
    v_alasan := NULL;
  END IF;

  UPDATE public.kendaraan
  SET status = v_keputusan::public.status_kendaraan,
      kode_qr = CASE WHEN v_keputusan = 'disetujui' THEN v_kode_qr ELSE NULL END,
      alasan_tolak = v_alasan
  WHERE id_kendaraan = v_kendaraan.id_kendaraan
  RETURNING * INTO v_kendaraan;

  INSERT INTO public.notifikasi (id_penerima, pesan)
  VALUES (
    v_kendaraan.id_pemilik,
    CASE
      WHEN v_keputusan = 'disetujui' THEN
        format('Kendaraan %s telah disetujui. Kode QR kendaraan Anda siap digunakan.', v_kendaraan.plat_nomor)
      ELSE
        format('Pengajuan kendaraan %s ditolak: %s', v_kendaraan.plat_nomor, v_alasan)
    END
  );

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    CASE WHEN v_keputusan = 'disetujui' THEN 'VERIFIKASI_STNK_SETUJUI' ELSE 'VERIFIKASI_STNK_TOLAK' END,
    'kendaraan:' || v_kendaraan.id_kendaraan::TEXT,
    jsonb_build_object(
      'plat_nomor', v_kendaraan.plat_nomor,
      'status', v_kendaraan.status,
      'kode_qr', v_kendaraan.kode_qr,
      'alasan_tolak', v_kendaraan.alasan_tolak
    )
  );

  RETURN jsonb_build_object(
    'id_kendaraan', v_kendaraan.id_kendaraan,
    'plat_nomor', v_kendaraan.plat_nomor,
    'status', v_kendaraan.status,
    'kode_qr', v_kendaraan.kode_qr,
    'alasan_tolak', v_kendaraan.alasan_tolak
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. RESOLUSI ANOMALI ANTI-GHOST & BUKA KUNCI AKUN ADMIN
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_resolve_anomaly(
  p_id_transaksi UUID,
  p_catatan_resolusi TEXT,
  p_tutup_transaksi BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_catatan TEXT := btrim(COALESCE(p_catatan_resolusi, ''));
  v_tx public.transaksi_parkir%ROWTYPE;
  v_area public.area_parkir%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role NOT IN ('petugas', 'admin') THEN
    RAISE EXCEPTION 'Hanya petugas atau admin yang berwenang menyelesaikan anomali.'
      USING ERRCODE = '42501';
  END IF;

  IF v_catatan = '' THEN
    RAISE EXCEPTION 'Catatan resolusi anomali wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tx
  FROM public.transaksi_parkir
  WHERE id_transaksi = p_id_transaksi
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_tx.status <> 'anomali' THEN
    RAISE EXCEPTION 'Transaksi % tidak berada dalam status anomali.', v_tx.kode_tiket
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_area
  FROM public.area_parkir
  WHERE id_area = v_tx.id_area
  FOR UPDATE;

  UPDATE public.insiden
  SET status = 'selesai',
      catatan = v_catatan
  WHERE id_transaksi = v_tx.id_transaksi
    AND jenis = 'anti_ghost_mismatch'
    AND status <> 'selesai';

  IF COALESCE(p_tutup_transaksi, false) THEN
    UPDATE public.transaksi_parkir
    SET status = 'selesai',
        waktu_keluar = now(),
        id_petugas_keluar = v_actor
    WHERE id_transaksi = v_tx.id_transaksi
    RETURNING * INTO v_tx;

    UPDATE public.kunjungan_tamu
    SET status = 'selesai'
    WHERE id_transaksi = v_tx.id_transaksi;

    UPDATE public.area_parkir
    SET slot_terisi = GREATEST(0, slot_terisi - 1)
    WHERE id_area = v_area.id_area
    RETURNING * INTO v_area;
  ELSE
    UPDATE public.transaksi_parkir
    SET status = 'menunggu_pembayaran',
        id_petugas_keluar = v_actor
    WHERE id_transaksi = v_tx.id_transaksi
    RETURNING * INTO v_tx;
  END IF;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'RESOLUSI_ANOMALI',
    'transaksi_parkir:' || v_tx.id_transaksi::TEXT,
    jsonb_build_object(
      'kode_tiket', v_tx.kode_tiket,
      'status_baru', v_tx.status,
      'tutup_transaksi', COALESCE(p_tutup_transaksi, false),
      'catatan_resolusi', v_catatan
    )
  );

  RETURN jsonb_build_object(
    'id_transaksi', v_tx.id_transaksi,
    'kode_tiket', v_tx.kode_tiket,
    'status_baru', v_tx.status,
    'slot_terisi', v_area.slot_terisi,
    'pesan', format('Anomali tiket %s berhasil diselesaikan.', v_tx.kode_tiket)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_unlock_user(p_id_pengguna UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_role public.peran_pengguna;
  v_target public.pengguna%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Autentikasi admin diperlukan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT peran INTO v_actor_role
  FROM public.pengguna
  WHERE id_pengguna = v_actor AND status = 'aktif';

  IF v_actor_role <> 'admin' THEN
    RAISE EXCEPTION 'Hanya administrator yang dapat membuka kunci akun pengguna.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.pengguna
  SET status = 'aktif',
      failed_login_attempts = 0,
      locked_until = NULL
  WHERE id_pengguna = p_id_pengguna
  RETURNING * INTO v_target;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.log_aktivitas (id_pengguna, aksi, objek, detail)
  VALUES (
    v_actor,
    'BUKA_KUNCI_AKUN',
    'pengguna:' || v_target.id_pengguna::TEXT,
    jsonb_build_object('username', v_target.username, 'status', v_target.status)
  );

  RETURN jsonb_build_object(
    'id_pengguna', v_target.id_pengguna,
    'username', v_target.username,
    'status', v_target.status
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. LEAST-PRIVILEGE RPC GRANTS
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.rpc_check_login_lockout(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_record_login_attempt(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_vehicle_entry(TEXT, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_register_guest_visit(TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_get_guest_ticket(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_validate_exit(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_confirm_payment(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_emergency_exit(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_verify_vehicle(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_resolve_anomaly(UUID, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_admin_unlock_user(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_check_login_lockout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_login_attempt(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_register_guest_visit(TEXT, TEXT, TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_guest_ticket(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_confirm_payment(UUID, TEXT, BOOLEAN, TEXT) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rpc_vehicle_entry(TEXT, UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_validate_exit(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_emergency_exit(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_verify_vehicle(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_anomaly(UUID, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_unlock_user(UUID) TO authenticated;
