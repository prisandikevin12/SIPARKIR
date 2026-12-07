import {
  Activity,
  AlertTriangle,
  BarChart3,
  Car,
  ClipboardCheck,
  FileText,
  History,
  LayoutDashboard,
  Leaf,
  LifeBuoy,
  MapPinned,
  Radio,
  ScanLine,
  ShieldBan,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { PeranPengguna } from '@/types/domain';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  badgePhase?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export function getDefaultRouteForRole(peran: PeranPengguna): string {
  switch (peran) {
    case 'civitas':
      return '/civitas';
    case 'petugas':
      return '/petugas/gerbang';
    case 'admin':
      return '/admin';
    case 'pimpinan':
      return '/pimpinan';
    case 'tamu':
      return '/tamu/daftar';
  }
}

export function getNavGroupsForRole(peran: PeranPengguna): NavGroup[] {
  switch (peran) {
    case 'civitas':
      return [
        {
          title: 'Utama',
          items: [
            { label: 'Beranda Civitas', to: '/civitas', icon: LayoutDashboard },
            { label: 'Kendaraan Saya', to: '/civitas/kendaraan', icon: Car },
          ],
        },
        {
          title: 'Layanan Parkir',
          items: [
            { label: 'Tiket & Riwayat', to: '/civitas/tiket', icon: History },
            { label: 'Eco-Point', to: '/civitas/eco-point', icon: Leaf, badgePhase: 'Fase 4' },
            { label: 'Slot Kampus', to: '/', icon: Radio },
          ],
        },
      ];
    case 'petugas':
      return [
        {
          title: 'Operasional Gerbang',
          items: [
            { label: 'Gerbang ANPR', to: '/petugas/gerbang', icon: ScanLine },
            { label: 'Bantuan Darurat', to: '/petugas/darurat', icon: LifeBuoy, badgePhase: 'Fase 4' },
            { label: 'Pelanggaran', to: '/petugas/pelanggaran', icon: AlertTriangle, badgePhase: 'Fase 5' },
          ],
        },
        {
          title: 'Pemantauan',
          items: [{ label: 'Slot Kampus', to: '/', icon: Radio }],
        },
      ];
    case 'admin':
      return [
        {
          title: 'Operasional',
          items: [
            { label: 'Ringkasan Admin', to: '/admin', icon: LayoutDashboard },
            { label: 'Verifikasi STNK', to: '/admin/verifikasi', icon: ClipboardCheck },
          ],
        },
        {
          title: 'Manajemen',
          items: [
            { label: 'Area & Tarif', to: '/admin/area', icon: MapPinned, badgePhase: 'Fase 5' },
            { label: 'Pengguna', to: '/admin/pengguna', icon: Users, badgePhase: 'Fase 5' },
            { label: 'Sanksi', to: '/admin/sanksi', icon: ShieldBan, badgePhase: 'Fase 5' },
            { label: 'Transaksi', to: '/admin/transaksi', icon: FileText, badgePhase: 'Fase 5' },
            { label: 'Log Aktivitas', to: '/admin/log', icon: Activity, badgePhase: 'Fase 5' },
          ],
        },
        {
          title: 'Eksekutif & Publik',
          items: [
            { label: 'Dashboard Pimpinan', to: '/pimpinan', icon: BarChart3, badgePhase: 'Fase 5' },
            { label: 'Slot Kampus', to: '/', icon: Radio },
          ],
        },
      ];
    case 'pimpinan':
      return [
        {
          title: 'Eksekutif',
          items: [
            { label: 'Dashboard Eksekutif', to: '/pimpinan', icon: BarChart3, badgePhase: 'Fase 5' },
            { label: 'Slot Kampus', to: '/', icon: Radio },
          ],
        },
      ];
    case 'tamu':
      return [
        {
          title: 'Kunjungan Tamu',
          items: [
            { label: 'Daftar Kunjungan', to: '/tamu/daftar', icon: Car, badgePhase: 'Fase 5' },
            { label: 'Slot Kampus', to: '/', icon: Radio },
          ],
        },
      ];
  }
}

export function getPageTitleByPath(pathname: string): string {
  const titles: Array<[string, string]> = [
    ['/civitas/kendaraan', 'Kendaraan Saya'],
    ['/civitas/tiket', 'Tiket & Riwayat Parkir'],
    ['/civitas/eco-point', 'Eco-Point'],
    ['/civitas', 'Beranda Civitas'],
    ['/petugas/gerbang', 'Konsol Gerbang ANPR'],
    ['/petugas/darurat', 'Bantuan Darurat HP Mati'],
    ['/petugas/pelanggaran', 'Pelanggaran & Insiden'],
    ['/admin/verifikasi', 'Verifikasi STNK Kendaraan'],
    ['/admin/area', 'Manajemen Area & Tarif'],
    ['/admin/pengguna', 'Manajemen Pengguna'],
    ['/admin/sanksi', 'Pelanggaran & Sanksi'],
    ['/admin/transaksi', 'Riwayat Transaksi'],
    ['/admin/log', 'Log Aktivitas Sistem'],
    ['/admin', 'Ringkasan Administrator'],
    ['/pimpinan', 'Dashboard Eksekutif Pimpinan'],
  ];

  const match = titles.find(([prefix]) => pathname.startsWith(prefix));
  return match ? match[1] : 'SIPARKIR Universitas Esa Unggul';
}
