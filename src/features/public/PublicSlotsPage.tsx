import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bike,
  Car,
  Clock,
  Layers,
  LogIn,
  ParkingSquare,
  RefreshCw,
  UserPlus,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { EmptyState } from '@/components/shared/EmptyState';
import { SlotAreaCard } from '@/components/shared/SlotAreaCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { formatRupiah, formatWaktuWIB } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { JenisAreaParkir } from '@/types/domain';

type VehicleFilter = 'semua' | JenisAreaParkir;

const FILTER_OPTIONS: Array<{
  value: VehicleFilter;
  label: string;
  icon: LucideIcon;
}> = [
  { value: 'semua', label: 'Semua', icon: ParkingSquare },
  { value: 'motor', label: 'Motor', icon: Bike },
  { value: 'mobil', label: 'Mobil', icon: Car },
  { value: 'ev', label: 'Kendaraan Listrik', icon: Zap },
  { value: 'campuran', label: 'Campuran', icon: Layers },
];

function isCampusParkingOpen(jamBuka: string, jamTutup: string): boolean {
  const nowStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

  const normalize = (val: string) => val.replace('.', ':').slice(0, 5);
  const current = normalize(nowStr);
  const open = normalize(jamBuka);
  const close = normalize(jamTutup);
  return current >= open && current <= close;
}

export default function PublicSlotsPage() {
  const { profile } = useAuth();
  const { settings } = useSystemSettings();
  const {
    areas,
    isLoading,
    isFetching,
    error,
    refetch,
    realtimeStatus,
    lastSyncedAt,
    summary,
  } = useRealtimeSlots();

  const [filter, setFilter] = useState<VehicleFilter>('semua');

  const isOperationalOpen = isCampusParkingOpen(
    settings.jamBuka,
    settings.jamTutup,
  );

  const filteredAreas = useMemo(() => {
    if (filter === 'semua') return areas;
    return areas.filter((area) => area.jenis_kendaraan === filter);
  }, [areas, filter]);

  const countsByType = useMemo(() => {
    const counts: Record<VehicleFilter, number> = {
      semua: areas.length,
      motor: 0,
      mobil: 0,
      ev: 0,
      campuran: 0,
    };

    for (const area of areas) {
      counts[area.jenis_kendaraan] += 1;
    }

    return counts;
  }, [areas]);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      {/* Ringkasan Operasional Kampus */}
      <section className="border-b border-slate-800/30 bg-primary text-primary-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium',
                    realtimeStatus === 'live'
                      ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-100'
                      : realtimeStatus === 'connecting'
                        ? 'border-amber-400/30 bg-amber-500/15 text-amber-100'
                        : 'border-slate-400/30 bg-white/10 text-slate-200',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2 rounded-full',
                      realtimeStatus === 'live'
                        ? 'bg-emerald-400'
                        : realtimeStatus === 'connecting'
                          ? 'bg-amber-400'
                          : 'bg-slate-400',
                    )}
                  />
                  <span>
                    {realtimeStatus === 'live'
                      ? 'Live Real-Time'
                      : realtimeStatus === 'connecting'
                        ? 'Menghubungkan Real-Time...'
                        : 'Mode Sinkronisasi Manual'}
                  </span>
                </span>

                <Badge
                  variant={isOperationalOpen ? 'success' : 'secondary'}
                  className="border-0"
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  <span>
                    Operasional {settings.jamBuka} - {settings.jamTutup} WIB (
                    {isOperationalOpen ? 'Buka' : 'Di Luar Jam Layanan'})
                  </span>
                </Badge>
              </div>

              <h1 className="font-heading text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Pemantauan Ketersediaan Slot Parkir Kampus
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
                Informasi kapasitas parkir Universitas Esa Unggul Kampus Kebon Jeruk
                secara langsung. Civitas dan tamu dapat memantau slot tersedia
                sebelum memasuki area gerbang.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!profile && (
                  <>
                    <Button
                      asChild
                      size="lg"
                      className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
                    >
                      <Link to="/login">
                        <LogIn className="size-4" aria-hidden="true" />
                        <span>Masuk Civitas / Petugas</span>
                      </Link>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="lg"
                      className="min-h-11 border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                    >
                      <Link to="/tamu/daftar">
                        <UserPlus className="size-4" aria-hidden="true" />
                        <span>Daftar Kunjungan Tamu</span>
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Ringkasan Angka Real DB */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-2">
              <Card className="border-white/15 bg-white/10 text-white shadow-none">
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-slate-300">
                    Total Slot Tersedia
                  </p>
                  {isLoading ? (
                    <Skeleton className="mt-2 h-8 w-20 bg-white/20" />
                  ) : (
                    <p className="mt-1 font-heading text-3xl font-bold tabular-nums">
                      {summary.totalTersedia}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-300 tabular-nums">
                    Dari {summary.totalKapasitas} kapasitas kampus
                  </p>
                </CardContent>
              </Card>

              <Card className="border-white/15 bg-white/10 text-white shadow-none">
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-slate-300">
                    Okupansi Saat Ini
                  </p>
                  {isLoading ? (
                    <Skeleton className="mt-2 h-8 w-20 bg-white/20" />
                  ) : (
                    <p className="mt-1 font-heading text-3xl font-bold tabular-nums">
                      {summary.okupansiPersen}%
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-300 tabular-nums">
                    {summary.totalTerisi} kendaraan terparkir
                  </p>
                </CardContent>
              </Card>

              <Card className="col-span-2 border-white/15 bg-white/10 text-white shadow-none sm:col-span-1 lg:col-span-2">
                <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div>
                    <p className="text-xs font-medium text-slate-300">
                      Tarif Flat &amp; Area Aktif
                    </p>
                    <p className="mt-0.5 font-heading text-base font-semibold tabular-nums">
                      {formatRupiah(settings.tarifFlatDefault)} ·{' '}
                      {summary.jumlahAreaAktif} dari {summary.jumlahAreaTotal} area
                      aktif
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isFetching}
                    onClick={() => {
                      void refetch();
                    }}
                    className="min-h-10 border border-white/20 text-white hover:bg-white/15 hover:text-white"
                  >
                    <RefreshCw
                      className={cn('size-4', isFetching && 'animate-spin')}
                      aria-hidden="true"
                    />
                    <span>Muat Ulang</span>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Daftar Area Parkir & Filter */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-primary sm:text-xl">
              Ketersediaan per Area Parkir
            </h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {lastSyncedAt
                ? `Terakhir tersinkron pada ${formatWaktuWIB(lastSyncedAt)}`
                : 'Memuat data area parkir terbaru...'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter jenis kendaraan"
            className="flex flex-wrap items-center gap-2"
          >
            {FILTER_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isSelected = filter === option.value;
              const count = countsByType[option.value];

              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setFilter(option.value)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:bg-muted',
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{option.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="mb-6">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>Gagal Memuat Data Slot Parkir</AlertTitle>
            <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <span>
                {error instanceof Error
                  ? error.message
                  : 'Terjadi kesalahan saat menghubungi server Supabase.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void refetch();
                }}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Card key={idx} className="p-5">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <Skeleton className="h-10 w-48" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                  <div className="flex items-end justify-between">
                    <Skeleton className="h-9 w-16" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                  <Skeleton className="h-2.5 w-full rounded-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </Card>
            ))}
          </div>
        ) : filteredAreas.length === 0 ? (
          <EmptyState
            icon={ParkingSquare}
            title="Tidak ada area parkir pada kategori ini"
            description="Belum ada area parkir yang cocok dengan filter jenis kendaraan yang dipilih."
            action={
              filter !== 'semua' ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setFilter('semua')}
                >
                  Tampilkan Semua Area
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredAreas.map((area) => (
              <SlotAreaCard key={area.id_area} area={area} />
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-border bg-card py-5 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            SIPARKIR · Sistem Pengelolaan Parkir Kampus Universitas Esa Unggul
            (Kampus Kebon Jeruk, Jakarta Barat)
          </p>
          <p className="tabular-nums">
            Jam layanan {settings.jamBuka} - {settings.jamTutup} WIB · 100%
            Paperless Digital Ticketing
          </p>
        </div>
      </footer>
    </div>
  );
}
