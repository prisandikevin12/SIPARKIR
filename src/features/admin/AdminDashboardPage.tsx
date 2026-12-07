import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Car,
  ClipboardCheck,
  ParkingSquare,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { JENIS_KENDARAAN_LABELS, type KendaraanWithOwner } from '@/types/domain';

export default function AdminDashboardPage() {
  const { summary, isLoading: isSlotsLoading } = useRealtimeSlots();

  const pendingVehiclesQuery = useQuery<KendaraanWithOwner[]>({
    queryKey: [...queryKeys.kendaraan.pending, 'preview'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('kendaraan')
        .select(
          `
          *,
          pemilik:pengguna!kendaraan_id_pemilik_fkey(id_pengguna, nama, username, email)
        `,
        )
        .eq('status', 'menunggu')
        .order('created_at', { ascending: true })
        .limit(5);

      if (error) throw new Error(error.message);
      return (data as unknown as KendaraanWithOwner[] | null) ?? [];
    },
  });

  const opsStatsQuery = useQuery({
    queryKey: ['admin', 'overview-counts'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const [pendingRes, activeTxRes, anomalyRes, lockedUsersRes] =
        await Promise.all([
          supabase
            .from('kendaraan')
            .select('id_kendaraan', { count: 'exact', head: true })
            .eq('status', 'menunggu'),
          supabase
            .from('transaksi_parkir')
            .select('id_transaksi', { count: 'exact', head: true })
            .in('status', ['aktif', 'menunggu_pembayaran']),
          supabase
            .from('transaksi_parkir')
            .select('id_transaksi', { count: 'exact', head: true })
            .eq('status', 'anomali'),
          supabase
            .from('pengguna')
            .select('id_pengguna', { count: 'exact', head: true })
            .eq('status', 'terkunci'),
        ]);

      return {
        pendingStnk: pendingRes.count ?? 0,
        activeTransactions: activeTxRes.count ?? 0,
        anomalies: anomalyRes.count ?? 0,
        lockedUsers: lockedUsersRes.count ?? 0,
      };
    },
  });

  const stats = opsStatsQuery.data;
  const pendingList = pendingVehiclesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Ringkasan Operasional Administrator
          </h1>
          <p className="text-sm text-muted-foreground">
            Pantau antrean verifikasi STNK civitas, okupansi area kampus, dan status
            keamanan akun.
          </p>
        </div>

        <Button
          asChild
          className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
        >
          <Link to="/admin/verifikasi">
            <ClipboardCheck className="size-4" aria-hidden="true" />
            <span>Buka Antrean Verifikasi STNK</span>
          </Link>
        </Button>
      </div>

      {/* Ringkasan KPI Real */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Antrean Verifikasi STNK
              </p>
              <ClipboardCheck className="size-4 text-warning" aria-hidden="true" />
            </div>
            {opsStatsQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {stats?.pendingStnk ?? 0}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Menunggu pemeriksaan STNK Admin
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Okupansi Parkir Kampus
              </p>
              <ParkingSquare className="size-4 text-campus-blue" aria-hidden="true" />
            </div>
            {isSlotsLoading ? (
              <Skeleton className="mt-2 h-8 w-24" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {summary.totalTerisi} / {summary.totalKapasitas}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {summary.totalTersedia} slot tersedia ({summary.okupansiPersen}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Anomali Anti-Ghost Aktif
              </p>
              <ShieldAlert className="size-4 text-destructive" aria-hidden="true" />
            </div>
            {opsStatsQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {stats?.anomalies ?? 0}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {stats?.activeTransactions ?? 0} transaksi aktif berjalan
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Akun Terkunci (5x Gagal)
              </p>
              <Users className="size-4 text-primary" aria-hidden="true" />
            </div>
            {opsStatsQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {stats?.lockedUsers ?? 0}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Akun dalam masa penguncian 15 menit
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Antrean Verifikasi STNK Prioritas */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base text-primary">
              Antrean Pengajuan Kendaraan Terbaru
            </CardTitle>
            <CardDescription>
              Pengajuan civitas yang menunggu persetujuan dan penerbitan QR Code.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link to="/admin/verifikasi">
              <span>Proses Semua</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </CardHeader>

        <CardContent>
          {pendingVehiclesQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Gagal Memuat Antrean STNK</AlertTitle>
              <AlertDescription>
                {pendingVehiclesQuery.error instanceof Error
                  ? pendingVehiclesQuery.error.message
                  : 'Terjadi kesalahan saat memuat daftar pengajuan.'}
              </AlertDescription>
            </Alert>
          ) : pendingVehiclesQuery.isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : pendingList.length === 0 ? (
            <EmptyState
              icon={Car}
              title="Antrean Verifikasi STNK Kosong"
              description="Seluruh pengajuan kendaraan civitas saat ini telah diproses."
            />
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {pendingList.map((item) => (
                <li
                  key={item.id_kendaraan}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-sm font-bold text-primary tabular-nums">
                        {item.plat_nomor}
                      </span>
                      <StatusBadge kind="kendaraan" value={item.status} />
                    </div>
                    <p className="text-sm text-foreground">
                      {item.pemilik?.nama ?? 'Pemilik'} (
                      <span className="tabular-nums">
                        {item.pemilik?.username ?? '-'}
                      </span>
                      )
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {JENIS_KENDARAAN_LABELS[item.jenis]} · {item.merek} (
                      {item.warna}) · Diajukan {formatTanggalWIB(item.created_at)}
                    </p>
                  </div>

                  <Button asChild variant="navy" size="sm" className="min-h-10 shrink-0">
                    <Link to="/admin/verifikasi">Tinjau STNK</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
