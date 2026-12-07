import type { Enums, Tables } from './database';

// ----------------------------------------------------------------------------
// 1. TABLE & ENUM ALIASES
// ----------------------------------------------------------------------------
export type PengaturanSistem = Tables<'pengaturan_sistem'>;
export type Pengguna = Tables<'pengguna'>;
export type Kendaraan = Tables<'kendaraan'>;
export type AreaParkir = Tables<'area_parkir'>;
export type TransaksiParkir = Tables<'transaksi_parkir'>;
export type KunjunganTamu = Tables<'kunjungan_tamu'>;
export type Pembayaran = Tables<'pembayaran'>;
export type Pelanggaran = Tables<'pelanggaran'>;
export type Sanksi = Tables<'sanksi'>;
export type Insiden = Tables<'insiden'>;
export type Notifikasi = Tables<'notifikasi'>;
export type LogAktivitas = Tables<'log_aktivitas'>;

export type PeranPengguna = Enums<'peran_pengguna'>;
export type StatusPengguna = Enums<'status_pengguna'>;
export type JenisKendaraan = Enums<'jenis_kendaraan'>;
export type StatusKendaraan = Enums<'status_kendaraan'>;
export type JenisAreaParkir = Enums<'jenis_area_parkir'>;
export type StatusAreaParkir = Enums<'status_area_parkir'>;
export type StatusTransaksi = Enums<'status_transaksi'>;
export type StatusKunjunganTamu = Enums<'status_kunjungan_tamu'>;
export type MetodePembayaran = Enums<'metode_pembayaran'>;
export type StatusPembayaran = Enums<'status_pembayaran'>;
export type JenisSanksi = Enums<'jenis_sanksi'>;
export type StatusSanksi = Enums<'status_sanksi'>;
export type JenisInsiden = Enums<'jenis_insiden'>;
export type StatusInsiden = Enums<'status_insiden'>;

// ----------------------------------------------------------------------------
// 2. STORAGE BUCKETS
// ----------------------------------------------------------------------------
export const STORAGE_BUCKETS = {
  STNK_DOCUMENTS: 'stnk-documents',
  ENTRY_CAPTURES: 'entry-captures',
  VIOLATION_EVIDENCE: 'violation-evidence',
} as const;

export type StorageBucketName =
  (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

// ----------------------------------------------------------------------------
// 3. RPC PAYLOAD & RESPONSE TYPES (Selaras dengan 0003_rpc_functions.sql)
// ----------------------------------------------------------------------------
export interface LoginLockoutCheckResult {
  found: boolean;
  is_locked: boolean;
  is_inactive: boolean;
  email: string | null;
  failed_attempts: number;
  remaining_attempts: number;
  locked_until: string | null;
  retry_after_seconds: number;
}

export interface LoginAttemptRecordResult {
  recorded: boolean;
  is_locked: boolean;
  failed_attempts: number;
  remaining_attempts: number;
  locked_until: string | null;
}

export interface VehicleEntryResult {
  id_transaksi: string;
  kode_tiket: string;
  plat_masuk: string;
  id_area: string;
  nama_area: string;
  slot_terisi: number;
  kapasitas: number;
  tarif: number;
  tipe_pengunjung: 'civitas' | 'tamu';
  token_tiket: string | null;
  waktu_masuk: string;
  is_ev: boolean;
}

export interface GuestVisitRegistrationResult {
  id_kunjungan: string;
  id_transaksi: string;
  kode_tiket: string;
  token_tiket: string;
  plat_nomor: string;
  nama: string;
  tujuan: string;
  id_area: string;
  nama_area: string;
  biaya: number;
  waktu_masuk: string;
  slot_terisi: number;
  kapasitas: number;
}

export interface GuestTicketPaymentSummary {
  metode: MetodePembayaran;
  jumlah: number;
  status: StatusPembayaran;
  waktu: string;
  referensi_sandbox: string | null;
}

export type GuestTicketResult =
  | { found: false }
  | {
      found: true;
      id_kunjungan: string;
      id_transaksi: string;
      kode_tiket: string;
      token_tiket: string;
      plat_nomor: string;
      nama: string;
      tujuan: string;
      nama_area: string;
      waktu_masuk: string;
      waktu_keluar: string | null;
      biaya: number;
      tarif: number;
      status_kunjungan: StatusKunjunganTamu;
      status_transaksi: StatusTransaksi;
      pembayaran_terakhir: GuestTicketPaymentSummary | null;
    };

export interface ValidateExitHoldResult {
  gate_action: 'HOLD_GATE';
  is_mismatch: true;
  id_transaksi: string;
  kode_tiket: string;
  plat_masuk: string;
  plat_keluar: string;
  status: 'anomali';
  id_pelanggaran: string;
  id_insiden: string;
  pesan: string;
}

export interface ValidateExitProceedResult {
  gate_action: 'PROCEED_PAYMENT';
  is_mismatch: false;
  id_transaksi: string;
  kode_tiket: string;
  plat_masuk: string;
  plat_keluar: string;
  nama_area: string;
  waktu_masuk: string;
  tarif: number;
  status: StatusTransaksi;
  is_ev: boolean;
  owner_eco_points: number;
  eco_point_threshold: number;
  can_redeem_eco_point: boolean;
  pesan: string;
}

export type ValidateExitResult = ValidateExitHoldResult | ValidateExitProceedResult;

export interface ConfirmPaymentResult {
  gate_action: 'OPEN_GATE';
  id_pembayaran: string;
  id_transaksi: string;
  kode_tiket: string;
  metode: MetodePembayaran;
  jumlah_dibayar: number;
  poin_digunakan: number;
  poin_didapat: number;
  saldo_eco_points_baru: number;
  referensi_sandbox: string | null;
  status_transaksi: StatusTransaksi;
  waktu_keluar: string;
  slot_terisi: number;
}

export interface EmergencyExitResult {
  gate_action: 'OPEN_GATE';
  id_transaksi: string;
  kode_tiket: string;
  id_insiden: string;
  waktu_keluar: string;
  slot_terisi: number;
  poin_didapat: number;
  pesan: string;
}

export interface VerifyVehicleResult {
  id_kendaraan: string;
  plat_nomor: string;
  status: StatusKendaraan;
  kode_qr: string | null;
  alasan_tolak: string | null;
}

export interface ResolveAnomalyResult {
  id_transaksi: string;
  kode_tiket: string;
  status_baru: StatusTransaksi;
  slot_terisi: number;
  pesan: string;
}

export interface AdminUnlockUserResult {
  id_pengguna: string;
  username: string;
  status: StatusPengguna;
}

// ----------------------------------------------------------------------------
// 4. VIEW MODELS & OCCUPANCY HELPERS
// ----------------------------------------------------------------------------
export type OccupancyLevel = 'tersedia' | 'hampir_penuh' | 'penuh' | 'tutup';

export interface KendaraanWithOwner extends Kendaraan {
  pemilik?: Pick<Pengguna, 'id_pengguna' | 'nama' | 'username' | 'email'> | null;
}

export interface TransaksiWithRelations extends TransaksiParkir {
  area?: Pick<AreaParkir, 'id_area' | 'nama' | 'jenis_kendaraan'> | null;
  kendaraan?: Pick<
    Kendaraan,
    'id_kendaraan' | 'plat_nomor' | 'jenis' | 'is_ev' | 'merek' | 'warna' | 'id_pemilik'
  > | null;
  kunjungan_tamu?: Pick<
    KunjunganTamu,
    'id_kunjungan' | 'nama' | 'tujuan' | 'token_tiket' | 'status'
  > | null;
}

// ----------------------------------------------------------------------------
// 5. LABEL BAHASA INDONESIA BAKU (Sesuai agent.md & spec.md)
// ----------------------------------------------------------------------------
export const PERAN_LABELS: Record<PeranPengguna, string> = {
  civitas: 'Civitas Akademika',
  tamu: 'Tamu Kampus',
  petugas: 'Petugas Parkir',
  admin: 'Administrator',
  pimpinan: 'Pimpinan',
};

export const STATUS_PENGGUNA_LABELS: Record<StatusPengguna, string> = {
  aktif: 'Aktif',
  nonaktif: 'Nonaktif',
  terkunci: 'Terkunci',
};

export const JENIS_KENDARAAN_LABELS: Record<JenisKendaraan, string> = {
  motor: 'Sepeda Motor',
  mobil: 'Mobil',
  motor_listrik: 'Motor Listrik (EV)',
  mobil_listrik: 'Mobil Listrik (EV)',
};

export const STATUS_KENDARAAN_LABELS: Record<StatusKendaraan, string> = {
  menunggu: 'Menunggu Verifikasi',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};

export const JENIS_AREA_LABELS: Record<JenisAreaParkir, string> = {
  motor: 'Motor',
  mobil: 'Mobil',
  ev: 'Kendaraan Listrik',
  campuran: 'Campuran',
};

export const STATUS_AREA_LABELS: Record<StatusAreaParkir, string> = {
  aktif: 'Tersedia',
  penuh: 'Penuh',
  tutup: 'Tutup',
};

export const STATUS_TRANSAKSI_LABELS: Record<StatusTransaksi, string> = {
  aktif: 'Parkir Aktif',
  menunggu_pembayaran: 'Menunggu Pembayaran',
  lunas: 'Lunas',
  selesai: 'Selesai',
  anomali: 'Anomali (Anti-Ghost)',
};

export const METODE_PEMBAYARAN_LABELS: Record<MetodePembayaran, string> = {
  qris: 'QRIS Sandbox',
  tunai: 'Tunai',
  eco_point: 'Eco-Point',
};

export const STATUS_PEMBAYARAN_LABELS: Record<StatusPembayaran, string> = {
  menunggu: 'Menunggu',
  lunas: 'Lunas',
  gagal: 'Gagal',
};

export const JENIS_SANKSI_LABELS: Record<JenisSanksi, string> = {
  peringatan: 'Peringatan',
  denda: 'Denda',
  blokir: 'Blokir Akses',
};

export const STATUS_SANKSI_LABELS: Record<StatusSanksi, string> = {
  aktif: 'Aktif',
  selesai: 'Selesai',
  dicabut: 'Dicabut',
};

export const JENIS_INSIDEN_LABELS: Record<JenisInsiden, string> = {
  emergency_hp_mati: 'Bantuan Darurat HP Mati',
  anti_ghost_mismatch: 'Anomali Anti-Ghost Ticket',
  kehilangan: 'Kehilangan',
  lainnya: 'Lainnya',
};

export const STATUS_INSIDEN_LABELS: Record<StatusInsiden, string> = {
  terbuka: 'Terbuka',
  diproses: 'Diproses',
  selesai: 'Selesai',
};

export const OCCUPANCY_LABELS: Record<OccupancyLevel, string> = {
  tersedia: 'Tersedia',
  hampir_penuh: 'Hampir Penuh',
  penuh: 'Penuh',
  tutup: 'Tutup',
};
