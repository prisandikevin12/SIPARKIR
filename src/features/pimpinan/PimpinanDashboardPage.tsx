import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Coins,
  Download,
  FileSpreadsheet,
  ParkingSquare,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/EmptyState';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatViolationTypeLabel } from '@/features/petugas/PetugasViolationsPage';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import {
  exportReportToExcel,
  exportReportToPdf,
  type ExecutiveReportPayload,
} from '@/lib/exportUtils';
import {
  formatRupiah,
  formatTanggalWIB,
  getOccupancyPercentage,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_AREA_LABELS,
  STATUS_AREA_LABELS,
  STATUS_TRANSAKSI_LABELS,
  type MetodePembayaran,
  type StatusTransaksi,
} from '@/types/domain';

type PeriodKey = '7d' | '30d' | 'all';

const PERIOD_OPTIONS: Array<{ value: PeriodKey; label: string }> = [
  { value: '7d', label: '7 Hari Terakhir' },
  { value: '30d', label: '30 Hari Terakhir' },
  { value: 'all', label: 'Semua Waktu' },
];

interface ExecTransactionRow {
  id_transaksi: string;
  kode_tiket: string;
  plat_masuk: string;
  plat_keluar: string | null;
  waktu_masuk: string;
  waktu_keluar: string | null;
  tarif: number;
  poin_digunakan: number;
  poin_didapat: number;
  status: StatusTransaksi;
  area: {
    id_area: string;
    nama: string;
  } | null;
}

interface ExecPaymentRow {
  id_pembayaran: string;
  id_transaksi: string;
  metode: MetodePembayaran;
  jumlah: number;
  waktu: string;
}

interface ExecViolationRow {
  id_pelanggaran: string;
  jenis: string;
  lokasi: string;
  waktu: string;
  poin: number;
  keterangan: string | null;
  kendaraan: {
    plat_nomor: string;
  } | null;
  transaksi: {
    plat_masuk: string;
  } | null;
  petugas: {
    nama: string;
  } | null;
}

function toWibDayKey(isoDate: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(isoDate));
}

function toWibShortLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export default function PimpinanDashboardPage() {
  const [period, setPeriod] = useState<PeriodKey>('7d');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const { areas, summary, isLoading: isSlotsLoading } = useRealtimeSlots();

  const txQuery = useQuery<ExecTransactionRow[]>({
    queryKey: [...queryKeys.transaksi.all, 'executive'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transaksi_parkir')
        .select(
          `
          id_transaksi,
          kode_tiket,
          plat_masuk,
          plat_keluar,
          waktu_masuk,
          waktu_keluar,
          tarif,
          poin_digunakan,
          poin_didapat,
          status,
          area:area_parkir(id_area, nama)
        `,
        )
        .order('waktu_masuk', { ascending: false })
        .limit(1000);

      if (error) throw new Error(error.message);
      return (data as unknown as ExecTransactionRow[] | null) ?? [];
    },
  });

  const paymentsQuery = useQuery<ExecPaymentRow[]>({
    queryKey: queryKeys.pembayaran.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pembayaran')
        .select('id_pembayaran, id_transaksi, metode, jumlah, waktu')
        .eq('status', 'lunas')
        .order('waktu', { ascending: false })
        .limit(1000);

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const violationsQuery = useQuery<ExecViolationRow[]>({
    queryKey: [...queryKeys.pelanggaran.all, 'executive'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pelanggaran')
        .select(
          `
          id_pelanggaran,
          jenis,
          lokasi,
          waktu,
          poin,
          keterangan,
          kendaraan(plat_nomor),
          transaksi:transaksi_parkir(plat_masuk),
          petugas:pengguna!pelanggaran_id_petugas_fkey(nama)
        `,
        )
        .order('waktu', { ascending: false })
        .limit(500);

      if (error) throw new Error(error.message);
      return (data as unknown as ExecViolationRow[] | null) ?? [];
    },
  });

  const activeSanctionsQuery = useQuery<number>({
    queryKey: [...queryKeys.sanksi.all, 'active-count'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('sanksi')
        .select('id_sanksi', { count: 'exact', head: true })
        .eq('status', 'aktif');

      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });

  const cutoffMs = useMemo(() => {
    if (period === 'all') return null;
    const days = period === '7d' ? 7 : 30;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }, [period]);

  const filteredTx = useMemo(() => {
    const rows = txQuery.data ?? [];
    if (cutoffMs === null) return rows;
    return rows.filter((t) => new Date(t.waktu_masuk).getTime() >= cutoffMs);
  }, [cutoffMs, txQuery.data]);

  const filteredPayments = useMemo(() => {
    const rows = paymentsQuery.data ?? [];
    if (cutoffMs === null) return rows;
    return rows.filter((p) => new Date(p.waktu).getTime() >= cutoffMs);
  }, [cutoffMs, paymentsQuery.data]);

  const filteredViolations = useMemo(() => {
    const rows = violationsQuery.data ?? [];
    if (cutoffMs === null) return rows;
    return rows.filter((v) => new Date(v.waktu).getTime() >= cutoffMs);
  }, [cutoffMs, violationsQuery.data]);

  const metrics = useMemo(() => {
    let completed = 0;
    let anomalies = 0;
    for (const tx of filteredTx) {
      if (tx.status === 'selesai') completed += 1;
      if (tx.status === 'anomali') anomalies += 1;
    }

    let pendapatanQris = 0;
    let pendapatanTunai = 0;
    let ecoFreeCount = 0;
    for (const pay of filteredPayments) {
      if (pay.metode === 'qris') pendapatanQris += pay.jumlah;
      else if (pay.metode === 'tunai') pendapatanTunai += pay.jumlah;
      else if (pay.metode === 'eco_point') ecoFreeCount += 1;
    }

    return {
      completed,
      anomalies,
      pendapatanQris,
      pendapatanTunai,
      totalPendapatan: pendapatanQris + pendapatanTunai,
      ecoFreeCount,
    };
  }, [filteredPayments, filteredTx]);

  // Grafik 1: Tren Transaksi Harian (100% dari transaksi_parkir DB)
  const dailyTrendSeries = useMemo(() => {
    const map = new Map<string, { dayKey: string; tanggal: string; transaksi: number }>();
    for (const tx of filteredTx) {
      const dayKey = toWibDayKey(tx.waktu_masuk);
      const existing = map.get(dayKey);
      if (existing) {
        existing.transaksi += 1;
      } else {
        map.set(dayKey, {
          dayKey,
          tanggal: toWibShortLabel(dayKey),
          transaksi: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.dayKey.localeCompare(b.dayKey),
    );
  }, [filteredTx]);

  // Grafik 2: Komposisi Okupansi per Area (100% dari area_parkir DB)
  const areaChartSeries = useMemo(
    () =>
      areas.map((a) => ({
        namaPendek:
          a.nama.length > 22 ? `${a.nama.slice(0, 20)}...` : a.nama,
        namaPenuh: a.nama,
        terisi: a.slot_terisi,
        tersedia: Math.max(0, a.kapasitas - a.slot_terisi),
      })),
    [areas],
  );

  // Grafik 3: Pendapatan per Metode Pembayaran
  const revenuePieSeries = useMemo(() => {
    const list: Array<{ name: string; value: number; color: string }> = [];
    if (metrics.pendapatanQris > 0) {
      list.push({
        name: 'QRIS Sandbox',
        value: metrics.pendapatanQris,
        color: '#1D63DC',
      });
    }
    if (metrics.pendapatanTunai > 0) {
      list.push({
        name: 'Tunai',
        value: metrics.pendapatanTunai,
        color: '#0F294A',
      });
    }
    return list;
  }, [metrics.pendapatanQris, metrics.pendapatanTunai]);

  const periodLabel =
    PERIOD_OPTIONS.find((p) => p.value === period)?.label ?? '7 Hari Terakhir';

  const buildReportPayload = (): ExecutiveReportPayload => ({
    periodLabel,
    periodSlug: period,
    generatedAt: new Date(),
    kpi: {
      okupansiPersen: summary.okupansiPersen,
      totalTerisi: summary.totalTerisi,
      totalKapasitas: summary.totalKapasitas,
      totalTransaksi: filteredTx.length,
      transaksiSelesai: metrics.completed,
      transaksiAnomali: metrics.anomalies,
      totalPendapatan: metrics.totalPendapatan,
      pendapatanQris: metrics.pendapatanQris,
      pendapatanTunai: metrics.pendapatanTunai,
      transaksiGratisEcoPoint: metrics.ecoFreeCount,
      totalPelanggaran: filteredViolations.length,
      sanksiAktif: activeSanctionsQuery.data ?? 0,
    },
    areas: areas.map((a) => ({
      nama: a.nama,
      jenis: JENIS_AREA_LABELS[a.jenis_kendaraan],
      slotTerisi: a.slot_terisi,
      kapasitas: a.kapasitas,
      okupansiPersen: getOccupancyPercentage(a.slot_terisi, a.kapasitas),
      tarifFlat: a.tarif_flat,
      status: STATUS_AREA_LABELS[a.status],
    })),
    transactions: filteredTx.map((t) => ({
      kodeTiket: t.kode_tiket,
      platMasuk: t.plat_masuk,
      platKeluar: t.plat_keluar ?? '-',
      area: t.area?.nama ?? '-',
      waktuMasuk: formatTanggalWIB(t.waktu_masuk),
      waktuKeluar: t.waktu_keluar ? formatTanggalWIB(t.waktu_keluar) : 'Aktif',
      tarif: t.tarif,
      poinDigunakan: t.poin_digunakan,
      poinDidapat: t.poin_didapat,
      status: STATUS_TRANSAKSI_LABELS[t.status],
    })),
    violations: filteredViolations.map((v) => ({
      waktu: formatTanggalWIB(v.waktu),
      platNomor: v.kendaraan?.plat_nomor ?? v.transaksi?.plat_masuk ?? '-',
      jenis: formatViolationTypeLabel(v.jenis),
      lokasi: v.lokasi,
      poin: v.poin,
      petugas: v.petugas?.nama ?? '-',
      keterangan: v.keterangan ?? '-',
    })),
  });

  const handleExportPdf = () => {
    exportReportToPdf(buildReportPayload());
    toast.success(`Laporan PDF (${periodLabel}) berhasil diunduh.`);
  };

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportReportToExcel(buildReportPayload());
      toast.success(`Laporan Excel (.xlsx) (${periodLabel}) berhasil diunduh.`);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal menyiapkan file Excel (.xlsx).',
      );
    } finally {
      setIsExportingExcel(false);
    }
  };

  const isLoadingAny =
    isSlotsLoading ||
    txQuery.isLoading ||
    paymentsQuery.isLoading ||
    violationsQuery.isLoading;

  const hasError = txQuery.isError || paymentsQuery.isError || violationsQuery.isError;

  return (
    <div className="space-y-6">
      {/* Header & Ekspor */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Dashboard Eksekutif &amp; Laporan Terpadu
          </h1>
          <p className="text-sm text-muted-foreground">
            Rekapitulasi okupansi parkir, pendapatan non-tunai/tunai, dan
            kepatuhan berdasarkan data database aktual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter periode laporan"
            className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={period === opt.value}
                onClick={() => setPeriod(opt.value)}
                className={cn(
                  'min-h-9 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  period === opt.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={isLoadingAny}
            onClick={handleExportPdf}
            className="min-h-11"
          >
            <Download className="size-4 text-destructive" aria-hidden="true" />
            <span>Ekspor PDF</span>
          </Button>

          <Button
            type="button"
            variant="navy"
            disabled={isLoadingAny || isExportingExcel}
            onClick={() => {
              void handleExportExcel();
            }}
            className="min-h-11"
          >
            <FileSpreadsheet className="size-4" aria-hidden="true" />
            <span>
              {isExportingExcel ? 'Menyiapkan Excel...' : 'Ekspor Excel (.xlsx)'}
            </span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Muat ulang laporan"
            onClick={() => {
              void txQuery.refetch();
              void paymentsQuery.refetch();
              void violationsQuery.refetch();
              void activeSanctionsQuery.refetch();
            }}
            className="size-11"
          >
            <RefreshCw
              className={cn(
                'size-4',
                (txQuery.isFetching || paymentsQuery.isFetching) &&
                  'animate-spin',
              )}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      {hasError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Sebagian Data Laporan Gagal Dimuat</AlertTitle>
          <AlertDescription>
            Periksa koneksi Supabase dan coba muat ulang halaman.
          </AlertDescription>
        </Alert>
      )}

      {/* 4 KPI Cards dari Data Nyata */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Okupansi Kampus Saat Ini
              </p>
              <ParkingSquare
                className="size-4 text-campus-blue"
                aria-hidden="true"
              />
            </div>
            {isSlotsLoading ? (
              <Skeleton className="mt-2 h-8 w-24" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {summary.okupansiPersen}%
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {summary.totalTerisi} terisi dari {summary.totalKapasitas} kapasitas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Total Transaksi ({periodLabel})
              </p>
              <TrendingUp className="size-4 text-primary" aria-hidden="true" />
            </div>
            {txQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {filteredTx.length}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {metrics.completed} selesai · {metrics.anomalies} anomali
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Total Pendapatan ({periodLabel})
              </p>
              <Coins className="size-4 text-success" aria-hidden="true" />
            </div>
            {paymentsQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-28" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {formatRupiah(metrics.totalPendapatan)}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              QRIS {formatRupiah(metrics.pendapatanQris)} · Tunai{' '}
              {formatRupiah(metrics.pendapatanTunai)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Pelanggaran &amp; Sanksi
              </p>
              <ShieldAlert
                className="size-4 text-destructive"
                aria-hidden="true"
              />
            </div>
            {violationsQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 font-heading text-2xl font-bold text-primary tabular-nums">
                {filteredViolations.length}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {activeSanctionsQuery.data ?? 0} sanksi aktif ·{' '}
              {metrics.ecoFreeCount}x gratis Eco-Point
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Grafik 1 & 2 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <TrendingUp className="size-4 text-campus-blue" aria-hidden="true" />
              <span>Tren Transaksi Harian ({periodLabel})</span>
            </CardTitle>
            <CardDescription>
              Jumlah kendaraan masuk per hari berdasarkan waktu masuk (WIB).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {txQuery.isLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : dailyTrendSeries.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="Belum Ada Transaksi pada Periode Ini"
                description="Grafik tren harian akan terisi otomatis ketika transaksi parkir tercatat."
              />
            ) : (
              <div className="h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={dailyTrendSeries}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="tanggal"
                      tick={{ fontSize: 12, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 12, fill: '#475569' }}
                    />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="transaksi"
                      name="Transaksi"
                      stroke="#1D63DC"
                      strokeWidth={2}
                      fill="#1D63DC"
                      fillOpacity={0.14}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <Coins className="size-4 text-success" aria-hidden="true" />
              <span>Komposisi Pendapatan per Metode</span>
            </CardTitle>
            <CardDescription>
              Perbandingan nominal QRIS Sandbox vs Tunai ({periodLabel}).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {paymentsQuery.isLoading ? (
              <Skeleton className="h-56 w-full" />
            ) : revenuePieSeries.length === 0 ? (
              <EmptyState
                icon={Coins}
                title="Belum Ada Pendapatan Lunas"
                description="Belum terdapat pembayaran QRIS atau Tunai pada periode terpilih."
              />
            ) : (
              <>
                <div className="h-56 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={revenuePieSeries}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        {revenuePieSeries.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) =>
                          formatRupiah(typeof val === 'number' ? val : 0)
                        }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">
                      QRIS Sandbox
                    </span>
                    <span className="font-semibold text-campus-blue tabular-nums">
                      {formatRupiah(metrics.pendapatanQris)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">Tunai</span>
                    <span className="font-semibold text-primary tabular-nums">
                      {formatRupiah(metrics.pendapatanTunai)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2">
                    <span className="font-medium text-foreground">
                      Gratis Eco-Point (Rp0)
                    </span>
                    <Badge variant="success" className="tabular-nums">
                      {metrics.ecoFreeCount} kunjungan
                    </Badge>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Grafik 3: Komposisi Okupansi per Area */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-primary">
            Komposisi Slot Terpakai &amp; Tersedia per Area Parkir
          </CardTitle>
          <CardDescription>
            Data langsung dari status slot terkini setiap zona kampus.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isSlotsLoading ? (
            <Skeleton className="h-72 w-full" />
          ) : areaChartSeries.length === 0 ? (
            <EmptyState
              icon={ParkingSquare}
              title="Belum Ada Area Parkir"
              description="Tambahkan area parkir melalui menu Manajemen Area Admin."
            />
          ) : (
            <div className="h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={areaChartSeries}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="namaPendek"
                    width={160}
                    tick={{ fontSize: 11, fill: '#0F294A' }}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="terisi"
                    name="Slot Terisi"
                    stackId="a"
                    fill="#1D63DC"
                  />
                  <Bar
                    dataKey="tersedia"
                    name="Slot Tersedia"
                    stackId="a"
                    fill="#CBD5E1"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabel Pelanggaran & Anomali Terbaru */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-primary">
            <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
            <span>Pelanggaran &amp; Anomali Terbaru ({periodLabel})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {violationsQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : filteredViolations.length === 0 ? (
            <EmptyState
              icon={AlertTriangle}
              title="Tidak Ada Pelanggaran pada Periode Ini"
              description="Seluruh aktivitas parkir pada periode ini tercatat tertib."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Plat Nomor</TableHead>
                  <TableHead>Jenis Pelanggaran</TableHead>
                  <TableHead>Lokasi</TableHead>
                  <TableHead>Poin</TableHead>
                  <TableHead>Petugas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredViolations.slice(0, 10).map((v) => (
                  <TableRow key={v.id_pelanggaran}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatTanggalWIB(v.waktu)}
                    </TableCell>
                    <TableCell className="font-heading font-bold text-primary tabular-nums">
                      {v.kendaraan?.plat_nomor ?? v.transaksi?.plat_masuk ?? '-'}
                    </TableCell>
                    <TableCell className="text-xs font-medium">
                      {formatViolationTypeLabel(v.jenis)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {v.lokasi}
                    </TableCell>
                    <TableCell>
                      <Badge variant="destructive" className="tabular-nums">
                        +{v.poin}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {v.petugas?.nama ?? '-'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
