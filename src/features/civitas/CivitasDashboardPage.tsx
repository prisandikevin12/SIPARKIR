import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Bell,
  Car,
  CheckCheck,
  Leaf,
  ParkingSquare,
  Plus,
  QrCode,
  Ticket,
} from 'lucide-react';
import { toast } from 'sonner';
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
  type Notifikasi,
  type TransaksiWithRelations,
} from '@/types/domain';

export default function CivitasDashboardPage() {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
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

  const notificationsQuery = useQuery<Notifikasi[]>({
    queryKey: queryKeys.notifikasi.mine(userId || 'anon'),
    enabled: isSupabaseConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifikasi')
        .select('*')
        .eq('id_penerima', userId)
        .order('waktu', { ascending: false })
        .limit(5);

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from('notifikasi')
        .update({ dibaca: true })
        .eq('id_notifikasi', notificationId);

      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi.mine(userId) });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui notifikasi.');
    },
  });

  const vehicles = vehiclesQuery.data ?? [];
  const activeVehicleCount = vehicles.filter(
    (v) => v.status === 'menunggu' || v.status === 'disetujui',
  ).length;
  const approvedVehicleCount = vehicles.filter((v) => v.status === 'disetujui').length;
  const ecoPoints = profile?.eco_points ?? 0;
  const ecoThreshold = settings.ecoPointRedeemThreshold;
  const ecoProgress = Math.min(100, Math.round((ecoPoints / ecoThreshold) * 100));
  const activeTicket = activeTicketQuery.data;
  const notifications = notificationsQuery.data ?? [];

  return (
    <div className="space-y-6">
      {/* Header Sambutan */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Halo, {profile?.nama ?? 'Civitas Akademika'}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            NIM/NIP: {profile?.username ?? '-'} · Ringkasan kendaraan, tiket aktif,
            dan Eco-Point Anda.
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

      {/* Ringkasan Metrik Real */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
              <ParkingSquare className="size-4 text-primary" aria-hidden="true" />
            </div>
            {isSlotsLoading ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {summary.totalTersedia}
              </p>
            )}
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              {summary.okupansiPersen}% okupansi dari {summary.totalKapasitas} slot
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Karcis Parkir Aktif
              </p>
              <Ticket className="size-4 text-warning" aria-hidden="true" />
            </div>
            {activeTicketQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-28" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {activeTicket ? activeTicket.kode_tiket : 'Tidak Ada'}
              </p>
            )}
            <p className="mt-1.5 truncate text-xs text-muted-foreground">
              {activeTicket
                ? `${activeTicket.plat_masuk} · ${activeTicket.area?.nama ?? 'Area Kampus'}`
                : 'Belum ada sesi parkir berlangsung'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Konten Utama: Tiket Aktif & Kendaraan + Notifikasi */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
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
            <Card className="p-5">
              <Skeleton className="h-64 w-full" />
            </Card>
          ) : activeTicket ? (
            <QrTicketCard
              title="Karcis Digital Aktif"
              subtitle="Tunjukkan QR ini kepada petugas di gerbang keluar"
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
          ) : (
            <EmptyState
              icon={QrCode}
              title="Belum Ada Karcis Aktif"
              description="Saat kendaraan Anda dipindai di gerbang masuk oleh petugas, Karcis Digital QR akan muncul otomatis di sini."
              action={
                <Button asChild variant="outline" className="min-h-11">
                  <Link to="/civitas/kendaraan">Lihat QR Kendaraan Saya</Link>
                </Button>
              }
            />
          )}
        </div>

        <div className="space-y-6 lg:col-span-7">
          {/* Daftar Ringkas Kendaraan */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base text-primary">
                  Kendaraan Saya
                </CardTitle>
                <CardDescription>
                  Status pengajuan STNK dan kepemilikan QR kendaraan.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm" className="min-h-10">
                <Link to="/civitas/kendaraan">Lihat Semua</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {vehiclesQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : vehicles.length === 0 ? (
                <EmptyState
                  icon={Car}
                  title="Belum Ada Kendaraan Terdaftar"
                  description="Daftarkan kendaraan Anda dengan foto STNK agar mendapatkan QR Code parkir civitas."
                  action={
                    <Button
                      asChild
                      className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
                    >
                      <Link to="/civitas/kendaraan">Daftarkan Kendaraan</Link>
                    </Button>
                  }
                />
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {vehicles.map((vehicle) => (
                    <li
                      key={vehicle.id_kendaraan}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5"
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
                          {JENIS_KENDARAAN_LABELS[vehicle.jenis]} · {vehicle.merek} (
                          {vehicle.warna})
                        </p>
                      </div>
                      <StatusBadge kind="kendaraan" value={vehicle.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Notifikasi Terbaru */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-primary">
                <Bell className="size-4 text-campus-blue" aria-hidden="true" />
                <span>Notifikasi Terbaru</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {notificationsQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : notifications.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  Belum ada notifikasi aktivitas parkir atau verifikasi STNK.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {notifications.map((notif) => (
                    <li
                      key={notif.id_notifikasi}
                      className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p
                          className={
                            notif.dibaca
                              ? 'text-sm text-muted-foreground'
                              : 'text-sm font-medium text-foreground'
                          }
                        >
                          {notif.pesan}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          {formatTanggalWIB(notif.waktu)}
                        </p>
                      </div>
                      {!notif.dibaca && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={markReadMutation.isPending}
                          onClick={() => markReadMutation.mutate(notif.id_notifikasi)}
                          className="min-h-9 shrink-0"
                        >
                          <CheckCheck className="size-3.5" aria-hidden="true" />
                          <span>Tandai Dibaca</span>
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
