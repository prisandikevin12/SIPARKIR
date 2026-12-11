import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Car,
  Leaf,
  ParkingSquare,
  Plus,
  QrCode,
} from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { formatRupiah, formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  JENIS_KENDARAAN_LABELS,
  type Kendaraan,
  type TransaksiWithRelations,
} from '@/types/domain';

export default function CivitasDashboardPage() {
  const { user, profile } = useAuth();
  const { summary, isLoading: isSlotsLoading } = useRealtimeSlots();
  const { settings } = useSystemSettings();

  const userId = user?.id ?? '';

  const vehiclesQuery = useQuery<Kendaraan[]>({
    queryKey: queryKeys.kendaraan.mine(userId || 'anon'),
    enabled: isSupabaseConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('kendaraan')
        .select('*')
        .eq('id_pemilik', userId)
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const activeTicketQuery = useQuery<TransaksiWithRelations | null>({
    queryKey: queryKeys.transaksi.mine(userId || 'anon'),
    enabled: isSupabaseConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transaksi_parkir')
        .select(
          `
          *,
          area:area_parkir(id_area, nama, jenis_kendaraan),
          kendaraan!inner(id_kendaraan, plat_nomor, jenis, is_ev, merek, warna, id_pemilik)
        `,
        )
        .eq('kendaraan.id_pemilik', userId)
        .in('status', ['aktif', 'menunggu_pembayaran', 'lunas', 'anomali'])
        .order('waktu_masuk', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw new Error(error.message);
      return (data as unknown as TransaksiWithRelations | null) ?? null;
    },
  });

  const vehicles = vehiclesQuery.data ?? [];
  const activeVehicleCount = vehicles.filter(
    (v) => v.status === 'menunggu' || v.status === 'disetujui',
  ).length;
  const approvedVehicleCount = vehicles.filter(
    (v) => v.status === 'disetujui',
  ).length;
  const ecoPoints = profile?.eco_points ?? 0;
  const ecoThreshold = settings.ecoPointRedeemThreshold;
  const ecoProgress = Math.min(100, Math.round((ecoPoints / ecoThreshold) * 100));
  const activeTicket = activeTicketQuery.data;

  return (
    <div className="space-y-6">
      {/* Header Sambutan */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Halo, {profile?.nama ?? 'Civitas Akademika'}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            NIM/NIP: {profile?.username ?? '-'} · Ringkasan parkir dan Eco-Point
            Anda.
          </p>
        </div>

        <Button
          asChild
          className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
        >
          <Link to="/civitas/kendaraan">
            <Plus className="size-4" aria-hidden="true" />
            <span>Kelola Kendaraan</span>
          </Link>
        </Button>
      </div>

      {/* 3 Kartu KPI Ringkas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Saldo Eco-Point
              </p>
              <Leaf className="size-4 text-success" aria-hidden="true" />
            </div>
            <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
              {ecoPoints} poin
            </p>
            <div
              role="progressbar"
              aria-label="Progres penukaran Eco-Point"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ecoProgress}
              className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200"
            >
              <div
                className="h-full rounded-full bg-success"
                style={{ width: `${ecoProgress}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {ecoPoints >= ecoThreshold
                ? `Siap ditukar gratis ${formatRupiah(settings.ecoPointRedeemValue)}`
                : `${Math.max(0, ecoThreshold - ecoPoints)} poin lagi untuk parkir gratis`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Kendaraan Terdaftar
              </p>
              <Car className="size-4 text-campus-blue" aria-hidden="true" />
            </div>
            {vehiclesQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {activeVehicleCount} / {settings.maxKendaraanCivitas}
              </p>
            )}
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {approvedVehicleCount} kendaraan disetujui ber-QR
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Slot Kampus Tersedia
              </p>
              <ParkingSquare
                className="size-4 text-primary"
                aria-hidden="true"
              />
            </div>
            {isSlotsLoading ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {summary.totalTersedia}
              </p>
            )}
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {summary.okupansiPersen}% okupansi dari {summary.totalKapasitas}{' '}
              slot
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Blok Utama: Karcis Digital Aktif atau Status Singkat */}
      {activeTicketQuery.isError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Tiket Aktif</AlertTitle>
          <AlertDescription>
            {activeTicketQuery.error instanceof Error
              ? activeTicketQuery.error.message
              : 'Terjadi kesalahan saat membaca transaksi aktif.'}
          </AlertDescription>
        </Alert>
      ) : activeTicketQuery.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : activeTicket ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <QrTicketCard
              title="Karcis Digital Aktif"
              subtitle="Tunjukkan QR ini di gerbang keluar"
              code={activeTicket.kode_tiket}
              downloadFileName={`tiket-${activeTicket.kode_tiket}`}
              metadata={[
                { label: 'Plat Nomor', value: activeTicket.plat_masuk },
                {
                  label: 'Area Parkir',
                  value: activeTicket.area?.nama ?? 'Area Kampus',
                },
                {
                  label: 'Waktu Masuk',
                  value: formatTanggalWIB(activeTicket.waktu_masuk),
                },
                { label: 'Tarif Flat', value: formatRupiah(activeTicket.tarif) },
              ]}
            />
          </div>

          <Card className="lg:col-span-7">
            <CardHeader className="border-b border-border pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base text-primary">
                    Sesi Parkir Sedang Berlangsung
                  </CardTitle>
                  <CardDescription>
                    Selesaikan pembayaran QRIS Sandbox atau tukar Eco-Point
                    sebelum keluar gerbang.
                  </CardDescription>
                </div>
                <StatusBadge kind="transaksi" value={activeTicket.status} />
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="flex flex-wrap gap-2.5">
                <Button
                  asChild
                  className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
                >
                  <Link to="/civitas/tiket">Buka Karcis &amp; Pembayaran</Link>
                </Button>
                <Button asChild variant="outline" className="min-h-11">
                  <Link to="/civitas/eco-point">Kelola Eco-Point</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-4">
            <div>
              <CardTitle className="text-base text-primary">
                Tidak Ada Sesi Parkir Aktif
              </CardTitle>
              <CardDescription>
                Karcis Digital QR akan muncul otomatis saat kendaraan Anda masuk
                gerbang.
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm" className="min-h-10">
              <Link to="/civitas/kendaraan">Lihat QR Kendaraan</Link>
            </Button>
          </CardHeader>

          <CardContent>
            {vehiclesQuery.isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : vehicles.length === 0 ? (
              <EmptyState
                icon={QrCode}
                title="Belum Ada Kendaraan Terdaftar"
                description="Ajukan kendaraan dan foto STNK untuk mendapatkan QR parkir civitas."
                action={
                  <Button
                    asChild
                    className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
                  >
                    <Link to="/civitas/kendaraan">Ajukan Kendaraan</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {vehicles.map((vehicle) => (
                  <li
                    key={vehicle.id_kendaraan}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-bold text-primary tabular-nums">
                          {vehicle.plat_nomor}
                        </span>
                        {vehicle.is_ev && (
                          <Badge variant="success">EV +20 Poin</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {JENIS_KENDARAAN_LABELS[vehicle.jenis]} · {vehicle.merek}{' '}
                        ({vehicle.warna})
                      </p>
                    </div>
                    <StatusBadge kind="kendaraan" value={vehicle.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
