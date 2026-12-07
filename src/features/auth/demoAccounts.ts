import type { PeranPengguna } from '@/types/domain';

export interface DemoAccountPreset {
  peran: Exclude<PeranPengguna, 'tamu'>;
  label: string;
  username: string;
  email: string;
  password: string;
  catatan: string;
}

export const DEMO_ACCOUNTS: DemoAccountPreset[] = [
  {
    peran: 'admin',
    label: 'Administrator Parkir',
    username: 'admin.ueu',
    email: 'admin@esaunggul.ac.id',
    password: 'Siparkir2026!',
    catatan: 'Verifikasi STNK, manajemen area, pengguna, dan sanksi',
  },
  {
    peran: 'petugas',
    label: 'Petugas Gerbang',
    username: 'petugas.gerbang1',
    email: 'petugas@esaunggul.ac.id',
    password: 'Siparkir2026!',
    catatan: 'Operasional gerbang ANPR masuk/keluar dan bantuan darurat',
  },
  {
    peran: 'civitas',
    label: 'Civitas (Nadia · 100 Eco-Point)',
    username: '20230801001',
    email: 'nadia.civitas@student.esaunggul.ac.id',
    password: 'Siparkir2026!',
    catatan: 'Kendaraan listrik disetujui (QR aktif) dan 100 Eco-Point',
  },
  {
    peran: 'civitas',
    label: 'Civitas (Dimas · 40 Eco-Point)',
    username: '20230801002',
    email: 'dimas.civitas@student.esaunggul.ac.id',
    password: 'Siparkir2026!',
    catatan: '1 kendaraan disetujui dan 1 kendaraan menunggu verifikasi STNK',
  },
  {
    peran: 'pimpinan',
    label: 'Pimpinan Kampus',
    username: 'pimpinan.ueu',
    email: 'pimpinan@esaunggul.ac.id',
    password: 'Siparkir2026!',
    catatan: 'Dashboard eksekutif baca-saja dan ekspor laporan',
  },
];
