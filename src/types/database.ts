export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
      pengaturan_sistem: {
        Row: {
          kunci: string;
          nilai: string;
          deskripsi: string | null;
          updated_at: string;
        };
        Insert: {
          kunci: string;
          nilai: string;
          deskripsi?: string | null;
          updated_at?: string;
        };
        Update: {
          kunci?: string;
          nilai?: string;
          deskripsi?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      pengguna: {
        Row: {
          id_pengguna: string;
          nama: string;
          username: string;
          email: string;
          peran: Database['public']['Enums']['peran_pengguna'];
          status: Database['public']['Enums']['status_pengguna'];
          eco_points: number;
          failed_login_attempts: number;
          locked_until: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id_pengguna: string;
          nama: string;
          username: string;
          email: string;
          peran?: Database['public']['Enums']['peran_pengguna'];
          status?: Database['public']['Enums']['status_pengguna'];
          eco_points?: number;
          failed_login_attempts?: number;
          locked_until?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id_pengguna?: string;
          nama?: string;
          username?: string;
          email?: string;
          peran?: Database['public']['Enums']['peran_pengguna'];
          status?: Database['public']['Enums']['status_pengguna'];
          eco_points?: number;
          failed_login_attempts?: number;
          locked_until?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      kendaraan: {
        Row: {
          id_kendaraan: string;
          id_pemilik: string;
          plat_nomor: string;
          jenis: Database['public']['Enums']['jenis_kendaraan'];
          is_ev: boolean;
          merek: string;
          warna: string;
          foto_stnk: string | null;
          status: Database['public']['Enums']['status_kendaraan'];
          alasan_tolak: string | null;
          kode_qr: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id_kendaraan?: string;
          id_pemilik: string;
          plat_nomor: string;
          jenis: Database['public']['Enums']['jenis_kendaraan'];
          merek: string;
          warna: string;
          foto_stnk?: string | null;
          status?: Database['public']['Enums']['status_kendaraan'];
          alasan_tolak?: string | null;
          kode_qr?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id_kendaraan?: string;
          id_pemilik?: string;
          plat_nomor?: string;
          jenis?: Database['public']['Enums']['jenis_kendaraan'];
          merek?: string;
          warna?: string;
          foto_stnk?: string | null;
          status?: Database['public']['Enums']['status_kendaraan'];
          alasan_tolak?: string | null;
          kode_qr?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kendaraan_id_pemilik_fkey';
            columns: ['id_pemilik'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      area_parkir: {
        Row: {
          id_area: string;
          nama: string;
          jenis_kendaraan: Database['public']['Enums']['jenis_area_parkir'];
          kapasitas: number;
          slot_terisi: number;
          tarif_flat: number;
          status: Database['public']['Enums']['status_area_parkir'];
          updated_at: string;
        };
        Insert: {
          id_area?: string;
          nama: string;
          jenis_kendaraan: Database['public']['Enums']['jenis_area_parkir'];
          kapasitas: number;
          slot_terisi?: number;
          tarif_flat?: number;
          status?: Database['public']['Enums']['status_area_parkir'];
          updated_at?: string;
        };
        Update: {
          id_area?: string;
          nama?: string;
          jenis_kendaraan?: Database['public']['Enums']['jenis_area_parkir'];
          kapasitas?: number;
          slot_terisi?: number;
          tarif_flat?: number;
          status?: Database['public']['Enums']['status_area_parkir'];
          updated_at?: string;
        };
        Relationships: [];
      };
      transaksi_parkir: {
        Row: {
          id_transaksi: string;
          kode_tiket: string;
          id_kendaraan: string | null;
          id_area: string;
          plat_masuk: string;
          plat_keluar: string | null;
          foto_masuk_url: string | null;
          waktu_masuk: string;
          waktu_keluar: string | null;
          id_petugas_masuk: string | null;
          id_petugas_keluar: string | null;
          tarif: number;
          poin_digunakan: number;
          poin_didapat: number;
          status: Database['public']['Enums']['status_transaksi'];
        };
        Insert: {
          id_transaksi?: string;
          kode_tiket: string;
          id_kendaraan?: string | null;
          id_area: string;
          plat_masuk: string;
          plat_keluar?: string | null;
          foto_masuk_url?: string | null;
          waktu_masuk?: string;
          waktu_keluar?: string | null;
          id_petugas_masuk?: string | null;
          id_petugas_keluar?: string | null;
          tarif?: number;
          poin_digunakan?: number;
          poin_didapat?: number;
          status?: Database['public']['Enums']['status_transaksi'];
        };
        Update: {
          id_transaksi?: string;
          kode_tiket?: string;
          id_kendaraan?: string | null;
          id_area?: string;
          plat_masuk?: string;
          plat_keluar?: string | null;
          foto_masuk_url?: string | null;
          waktu_masuk?: string;
          waktu_keluar?: string | null;
          id_petugas_masuk?: string | null;
          id_petugas_keluar?: string | null;
          tarif?: number;
          poin_digunakan?: number;
          poin_didapat?: number;
          status?: Database['public']['Enums']['status_transaksi'];
        };
        Relationships: [
          {
            foreignKeyName: 'transaksi_parkir_id_kendaraan_fkey';
            columns: ['id_kendaraan'];
            isOneToOne: false;
            referencedRelation: 'kendaraan';
            referencedColumns: ['id_kendaraan'];
          },
          {
            foreignKeyName: 'transaksi_parkir_id_area_fkey';
            columns: ['id_area'];
            isOneToOne: false;
            referencedRelation: 'area_parkir';
            referencedColumns: ['id_area'];
          },
          {
            foreignKeyName: 'transaksi_parkir_id_petugas_masuk_fkey';
            columns: ['id_petugas_masuk'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
          {
            foreignKeyName: 'transaksi_parkir_id_petugas_keluar_fkey';
            columns: ['id_petugas_keluar'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      kunjungan_tamu: {
        Row: {
          id_kunjungan: string;
          id_transaksi: string;
          plat_nomor: string;
          nama: string;
          tujuan: string;
          token_tiket: string;
          dicatat_oleh: string | null;
          biaya: number;
          status: Database['public']['Enums']['status_kunjungan_tamu'];
          created_at: string;
        };
        Insert: {
          id_kunjungan?: string;
          id_transaksi: string;
          plat_nomor: string;
          nama: string;
          tujuan: string;
          token_tiket: string;
          dicatat_oleh?: string | null;
          biaya?: number;
          status?: Database['public']['Enums']['status_kunjungan_tamu'];
          created_at?: string;
        };
        Update: {
          id_kunjungan?: string;
          id_transaksi?: string;
          plat_nomor?: string;
          nama?: string;
          tujuan?: string;
          token_tiket?: string;
          dicatat_oleh?: string | null;
          biaya?: number;
          status?: Database['public']['Enums']['status_kunjungan_tamu'];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kunjungan_tamu_id_transaksi_fkey';
            columns: ['id_transaksi'];
            isOneToOne: true;
            referencedRelation: 'transaksi_parkir';
            referencedColumns: ['id_transaksi'];
          },
          {
            foreignKeyName: 'kunjungan_tamu_dicatat_oleh_fkey';
            columns: ['dicatat_oleh'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      pembayaran: {
        Row: {
          id_pembayaran: string;
          id_kunjungan: string | null;
          id_transaksi: string;
          metode: Database['public']['Enums']['metode_pembayaran'];
          jumlah: number;
          status: Database['public']['Enums']['status_pembayaran'];
          waktu: string;
          id_petugas_konfirmasi: string | null;
          referensi_sandbox: string | null;
        };
        Insert: {
          id_pembayaran?: string;
          id_kunjungan?: string | null;
          id_transaksi: string;
          metode: Database['public']['Enums']['metode_pembayaran'];
          jumlah: number;
          status?: Database['public']['Enums']['status_pembayaran'];
          waktu?: string;
          id_petugas_konfirmasi?: string | null;
          referensi_sandbox?: string | null;
        };
        Update: {
          id_pembayaran?: string;
          id_kunjungan?: string | null;
          id_transaksi?: string;
          metode?: Database['public']['Enums']['metode_pembayaran'];
          jumlah?: number;
          status?: Database['public']['Enums']['status_pembayaran'];
          waktu?: string;
          id_petugas_konfirmasi?: string | null;
          referensi_sandbox?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'pembayaran_id_kunjungan_fkey';
            columns: ['id_kunjungan'];
            isOneToOne: false;
            referencedRelation: 'kunjungan_tamu';
            referencedColumns: ['id_kunjungan'];
          },
          {
            foreignKeyName: 'pembayaran_id_transaksi_fkey';
            columns: ['id_transaksi'];
            isOneToOne: false;
            referencedRelation: 'transaksi_parkir';
            referencedColumns: ['id_transaksi'];
          },
          {
            foreignKeyName: 'pembayaran_id_petugas_konfirmasi_fkey';
            columns: ['id_petugas_konfirmasi'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      pelanggaran: {
        Row: {
          id_pelanggaran: string;
          id_kendaraan: string | null;
          id_transaksi: string | null;
          jenis: string;
          lokasi: string;
          foto: string | null;
          waktu: string;
          id_petugas: string;
          poin: number;
          keterangan: string | null;
        };
        Insert: {
          id_pelanggaran?: string;
          id_kendaraan?: string | null;
          id_transaksi?: string | null;
          jenis: string;
          lokasi: string;
          foto?: string | null;
          waktu?: string;
          id_petugas: string;
          poin?: number;
          keterangan?: string | null;
        };
        Update: {
          id_pelanggaran?: string;
          id_kendaraan?: string | null;
          id_transaksi?: string | null;
          jenis?: string;
          lokasi?: string;
          foto?: string | null;
          waktu?: string;
          id_petugas?: string;
          poin?: number;
          keterangan?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'pelanggaran_id_kendaraan_fkey';
            columns: ['id_kendaraan'];
            isOneToOne: false;
            referencedRelation: 'kendaraan';
            referencedColumns: ['id_kendaraan'];
          },
          {
            foreignKeyName: 'pelanggaran_id_transaksi_fkey';
            columns: ['id_transaksi'];
            isOneToOne: false;
            referencedRelation: 'transaksi_parkir';
            referencedColumns: ['id_transaksi'];
          },
          {
            foreignKeyName: 'pelanggaran_id_petugas_fkey';
            columns: ['id_petugas'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      sanksi: {
        Row: {
          id_sanksi: string;
          id_kendaraan: string;
          jenis: Database['public']['Enums']['jenis_sanksi'];
          mulai: string;
          berakhir: string | null;
          status: Database['public']['Enums']['status_sanksi'];
          alasan: string;
          diterbitkan_oleh: string | null;
          created_at: string;
        };
        Insert: {
          id_sanksi?: string;
          id_kendaraan: string;
          jenis: Database['public']['Enums']['jenis_sanksi'];
          mulai?: string;
          berakhir?: string | null;
          status?: Database['public']['Enums']['status_sanksi'];
          alasan: string;
          diterbitkan_oleh?: string | null;
          created_at?: string;
        };
        Update: {
          id_sanksi?: string;
          id_kendaraan?: string;
          jenis?: Database['public']['Enums']['jenis_sanksi'];
          mulai?: string;
          berakhir?: string | null;
          status?: Database['public']['Enums']['status_sanksi'];
          alasan?: string;
          diterbitkan_oleh?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sanksi_id_kendaraan_fkey';
            columns: ['id_kendaraan'];
            isOneToOne: false;
            referencedRelation: 'kendaraan';
            referencedColumns: ['id_kendaraan'];
          },
          {
            foreignKeyName: 'sanksi_diterbitkan_oleh_fkey';
            columns: ['diterbitkan_oleh'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      insiden: {
        Row: {
          id_insiden: string;
          id_pelapor: string;
          id_kendaraan: string | null;
          id_transaksi: string | null;
          jenis: Database['public']['Enums']['jenis_insiden'];
          deskripsi: string;
          status: Database['public']['Enums']['status_insiden'];
          catatan: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id_insiden?: string;
          id_pelapor: string;
          id_kendaraan?: string | null;
          id_transaksi?: string | null;
          jenis: Database['public']['Enums']['jenis_insiden'];
          deskripsi: string;
          status?: Database['public']['Enums']['status_insiden'];
          catatan?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id_insiden?: string;
          id_pelapor?: string;
          id_kendaraan?: string | null;
          id_transaksi?: string | null;
          jenis?: Database['public']['Enums']['jenis_insiden'];
          deskripsi?: string;
          status?: Database['public']['Enums']['status_insiden'];
          catatan?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'insiden_id_pelapor_fkey';
            columns: ['id_pelapor'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
          {
            foreignKeyName: 'insiden_id_kendaraan_fkey';
            columns: ['id_kendaraan'];
            isOneToOne: false;
            referencedRelation: 'kendaraan';
            referencedColumns: ['id_kendaraan'];
          },
          {
            foreignKeyName: 'insiden_id_transaksi_fkey';
            columns: ['id_transaksi'];
            isOneToOne: false;
            referencedRelation: 'transaksi_parkir';
            referencedColumns: ['id_transaksi'];
          },
        ];
      };
      notifikasi: {
        Row: {
          id_notifikasi: string;
          id_penerima: string;
          pesan: string;
          dibaca: boolean;
          waktu: string;
        };
        Insert: {
          id_notifikasi?: string;
          id_penerima: string;
          pesan: string;
          dibaca?: boolean;
          waktu?: string;
        };
        Update: {
          id_notifikasi?: string;
          id_penerima?: string;
          pesan?: string;
          dibaca?: boolean;
          waktu?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifikasi_id_penerima_fkey';
            columns: ['id_penerima'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
      log_aktivitas: {
        Row: {
          id_log: string;
          id_pengguna: string | null;
          aksi: string;
          objek: string;
          detail: Json;
          waktu: string;
        };
        Insert: {
          id_log?: string;
          id_pengguna?: string | null;
          aksi: string;
          objek: string;
          detail?: Json;
          waktu?: string;
        };
        Update: {
          id_log?: string;
          id_pengguna?: string | null;
          aksi?: string;
          objek?: string;
          detail?: Json;
          waktu?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'log_aktivitas_id_pengguna_fkey';
            columns: ['id_pengguna'];
            isOneToOne: false;
            referencedRelation: 'pengguna';
            referencedColumns: ['id_pengguna'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      normalize_plat_nomor: {
        Args: { p_plat: string };
        Returns: string;
      };
      plat_key: {
        Args: { p_plat: string };
        Returns: string;
      };
      rpc_check_login_lockout: {
        Args: { p_username: string };
        Returns: Json;
      };
      rpc_record_login_attempt: {
        Args: { p_username: string; p_success: boolean };
        Returns: Json;
      };
      rpc_vehicle_entry: {
        Args: {
          p_plat: string;
          p_id_area: string;
          p_foto_url?: string | null;
          p_nama_tamu?: string | null;
          p_tujuan?: string | null;
        };
        Returns: Json;
      };
      rpc_register_guest_visit: {
        Args: {
          p_plat: string;
          p_nama: string;
          p_tujuan: string;
          p_id_area: string;
        };
        Returns: Json;
      };
      rpc_get_guest_ticket: {
        Args: { p_token_tiket: string };
        Returns: Json;
      };
      rpc_validate_exit: {
        Args: {
          p_kode_tiket: string;
          p_plat_anpr: string;
        };
        Returns: Json;
      };
      rpc_confirm_payment: {
        Args: {
          p_id_transaksi: string;
          p_metode: string;
          p_pakai_eco_point?: boolean;
          p_token_tiket?: string | null;
        };
        Returns: Json;
      };
      rpc_emergency_exit: {
        Args: {
          p_id_transaksi: string;
          p_catatan_stnk: string;
        };
        Returns: Json;
      };
      rpc_verify_vehicle: {
        Args: {
          p_id_kendaraan: string;
          p_keputusan: string;
          p_alasan?: string | null;
        };
        Returns: Json;
      };
      rpc_resolve_anomaly: {
        Args: {
          p_id_transaksi: string;
          p_catatan_resolusi: string;
          p_tutup_transaksi?: boolean;
        };
        Returns: Json;
      };
      rpc_admin_unlock_user: {
        Args: { p_id_pengguna: string };
        Returns: Json;
      };
    };
    Enums: {
      peran_pengguna: 'civitas' | 'tamu' | 'petugas' | 'admin' | 'pimpinan';
      status_pengguna: 'aktif' | 'nonaktif' | 'terkunci';
      jenis_kendaraan: 'motor' | 'mobil' | 'motor_listrik' | 'mobil_listrik';
      status_kendaraan: 'menunggu' | 'disetujui' | 'ditolak';
      jenis_area_parkir: 'motor' | 'mobil' | 'ev' | 'campuran';
      status_area_parkir: 'aktif' | 'penuh' | 'tutup';
      status_transaksi: 'aktif' | 'menunggu_pembayaran' | 'lunas' | 'selesai' | 'anomali';
      status_kunjungan_tamu: 'aktif' | 'lunas' | 'selesai';
      metode_pembayaran: 'qris' | 'tunai' | 'eco_point';
      status_pembayaran: 'menunggu' | 'lunas' | 'gagal';
      jenis_sanksi: 'peringatan' | 'denda' | 'blokir';
      status_sanksi: 'aktif' | 'selesai' | 'dicabut';
      jenis_insiden: 'emergency_hp_mati' | 'anti_ghost_mismatch' | 'kehilangan' | 'lainnya';
      status_insiden: 'terbuka' | 'diproses' | 'selesai';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];

export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];

export type Enums<T extends keyof Database['public']['Enums']> =
  Database['public']['Enums'][T];
