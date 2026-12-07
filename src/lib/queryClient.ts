import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  pengaturan: ['pengaturan_sistem'] as const,
  areaParkir: ['area_parkir'] as const,
  pengguna: {
    all: ['pengguna'] as const,
    me: (userId: string) => ['pengguna', 'me', userId] as const,
  },
  kendaraan: {
    all: ['kendaraan'] as const,
    mine: (userId: string) => ['kendaraan', 'mine', userId] as const,
    pending: ['kendaraan', 'pending'] as const,
    gateVehicles: ['kendaraan', 'gate-approved'] as const,
  },
  transaksi: {
    all: ['transaksi_parkir'] as const,
    active: ['transaksi_parkir', 'active'] as const,
    mine: (userId: string) => ['transaksi_parkir', 'mine', userId] as const,
    history: (userId: string) => ['transaksi_parkir', 'history', userId] as const,
    anomalies: ['transaksi_parkir', 'anomali'] as const,
    guestTicket: (token: string) => ['kunjungan_tamu', 'tiket', token] as const,
  },
  pembayaran: {
    all: ['pembayaran'] as const,
  },
  pelanggaran: {
    all: ['pelanggaran'] as const,
  },
  sanksi: {
    all: ['sanksi'] as const,
  },
  insiden: {
    all: ['insiden'] as const,
  },
  notifikasi: {
    mine: (userId: string) => ['notifikasi', userId] as const,
  },
  logAktivitas: {
    all: ['log_aktivitas'] as const,
  },
} as const;
