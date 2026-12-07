import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Gift,
  Leaf,
  LockOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  Ticket,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { formatRupiah, formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_KENDARAAN_LABELS,
  type ConfirmPaymentResult,
  type Kendaraan,
  type TransaksiWithRelations,
} from '@/types/domain';

type EcoHistoryFilter = 'semua' | 'perolehan' | 'penukaran';

export default function CivitasEcoPointPage() {
  const { user, profile, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const { settings } = useSystemSettings();
  const userId = user?.id ?? '';

  const [historyFilter, setHistoryFilter] = useState<EcoHistoryFilter>('semua');
  const [confirmRedeemOpen, setConfirmRedeemOpen] = useState(false);
  const [redeemReceipt, setRedeemReceipt] =
    useState<ConfirmPaymentResult | null>(null);

  const meQuery = useQuery({
    queryKey: queryKeys.pengguna.me(userId || 'anon'),
    enabled: isSupabaseConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pengguna')
        .select('id_pengguna, eco_points')
        .eq('id_pengguna', userId)
        .single();

      if (error) throw new Error(error.message);
      return data;
    },
  });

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

  const historyQuery = useQuery<TransaksiWithRelations[]>({
    queryKey: queryKeys.transaksi.history(userId || 'anon'),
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
        .order('waktu_masuk', { ascending: false });

      if (error) throw new Error(error.message);
      return (data as unknown as TransaksiWithRelations[] | null) ?? [];
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;

    const channel = supabase
      .channel(`siparkir-civitas-ecopoint-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi_parkir' },
        () => {
          void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
          void qc.invalidateQueries({ queryKey: queryKeys.pengguna.me(userId) });
          void refreshProfile();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc, refreshProfile, userId]);

  const transactions = historyQuery.data ?? [];
  const activeRedeemableTx = useMemo(
    () =>
      transactions.find(
        (tx) => tx.status === 'aktif' || tx.status === 'menunggu_pembayaran',
      ) ?? null,
    [transactions],
  );
  const anomalyTx = useMemo(
    () => transactions.find((tx) => tx.status === 'anomali') ?? null,
    [transactions],
  );

  const redeemMutation = useMutation({
    mutationFn: async (idTransaksi: string) => {
      const { data, error } = await supabase.rpc('rpc_confirm_payment', {
        p_id_transaksi: idTransaksi,
        p_metode: 'eco_point',
        p_pakai_eco_point: true,
      });

      if (error) throw new Error(error.message);
      return data as unknown as ConfirmPaymentResult;
    },
    onSuccess: (receipt) => {
      setConfirmRedeemOpen(false);
      setRedeemReceipt(receipt);
      toast.success(
        `Berhasil menukar ${receipt.poin_digunakan} Eco-Point. Tagihan menjadi Rp0.`,
      );
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
      void qc.invalidateQueries({ queryKey: queryKeys.pengguna.me(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.notifikasi.mine(userId) });
      void refreshProfile();
    },
    onError: (err) => {
      setConfirmRedeemOpen(false);
      toast.error(
        err instanceof Error ? err.message : 'Gagal menukar Eco-Point.',
      );
    },
  });

  const ecoPoints = meQuery.data?.eco_points ?? profile?.eco_points ?? 0;
  const threshold = settings.ecoPointRedeemThreshold;
  const perVisit = settings.ecoPointPerKunjungan;
  const redeemValue = settings.ecoPointRedeemValue;
  const progressPct = Math.min(100, Math.round((ecoPoints / threshold) * 100));
  const pointsNeeded = Math.max(0, threshold - ecoPoints);
  const visitsNeeded = Math.ceil(pointsNeeded / Math.max(1, perVisit));
  const freeTicketCount = Math.floor(ecoPoints / Math.max(1, threshold));

  const evVehicles = useMemo(
    () => (vehiclesQuery.data ?? []).filter((v) => v.is_ev),
    [vehiclesQuery.data],
  );

  const ecoTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) => tx.poin_didapat > 0 || tx.poin_digunakan > 0,
      ),
    [transactions],
  );

  const ecoStats = useMemo(() => {
    let totalEarned = 0;
    let totalRedeemed = 0;
    for (const tx of ecoTransactions) {
      totalEarned += tx.poin_didapat;
      totalRedeemed += tx.poin_digunakan;
    }
    return {
      totalEarned,
      totalRedeemed,
      semua: ecoTransactions.length,
      perolehan: ecoTransactions.filter((tx) => tx.poin_didapat > 0).length,
      penukaran: ecoTransactions.filter((tx) => tx.poin_digunakan > 0).length,
    };
  }, [ecoTransactions]);

  const filteredEcoHistory = useMemo(() => {
    if (historyFilter === 'perolehan') {
      return ecoTransactions.filter((tx) => tx.poin_didapat > 0);
    }
    if (historyFilter === 'penukaran') {
      return ecoTransactions.filter((tx) => tx.poin_digunakan > 0);
    }
    return ecoTransactions;
  }, [ecoTransactions, historyFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Program Eco-Point Kampus
          </h1>
          <p className="text-sm text-muted-foreground">
            Insentif kendaraan listrik Universitas Esa Unggul: kumpulkan poin
            setiap kunjungan dan tukar parkir gratis.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={meQuery.isFetching || historyQuery.isFetching}
          onClick={() => {
            void meQuery.refetch();
            void historyQuery.refetch();
            void vehiclesQuery.refetch();
            void refreshProfile();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn(
              'size-4',
              (meQuery.isFetching || historyQuery.isFetching) && 'animate-spin',
            )}
            aria-hidden="true"
          />
          <span>Segarkan Saldo</span>
        </Button>
      </div>

      {redeemReceipt && (
        <Alert variant="success">
          <LockOpen className="size-4" aria-hidden="true" />
          <AlertTitle>
            Penukaran Eco-Point Berhasil ({redeemReceipt.gate_action})
          </AlertTitle>
          <AlertDescription className="mt-1 space-y-1 tabular-nums">
            <p>
              Tiket <strong>{redeemReceipt.kode_tiket}</strong> selesai dengan
              penukaran <strong>{redeemReceipt.poin_digunakan} Eco-Point</strong>{' '}
              (Total bayar: <strong>{formatRupiah(redeemReceipt.jumlah_dibayar)}</strong>
              ).
            </p>
            <p className="text-xs">
              Sisa saldo Eco-Point Anda: {redeemReceipt.saldo_eco_points_baru}{' '}
              poin · Palang keluar diizinkan terbuka.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Ringkasan Saldo & Penukaran Aktif */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Kartu Saldo & Progres */}
        <Card className="border-emerald-200 bg-card lg:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base text-primary">
                  <Leaf className="size-5 text-success" aria-hidden="true" />
                  <span>Saldo Eco-Point Anda</span>
                </CardTitle>
                <CardDescription>
                  +{perVisit} poin tiap transaksi keluar selesai dengan kendaraan
                  listrik · {threshold} poin = 1x parkir gratis (
                  {formatRupiah(redeemValue)}).
                </CardDescription>
              </div>
              <Badge variant={ecoPoints >= threshold ? 'success' : 'secondary'}>
                {ecoPoints >= threshold
                  ? `${freeTicketCount}x Tukar Tersedia`
                  : 'Mengumpulkan Poin'}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Total Saldo Aktif
                </p>
                {meQuery.isLoading && !profile ? (
                  <Skeleton className="mt-1 h-10 w-28" />
                ) : (
                  <p className="font-heading text-4xl font-bold text-primary tabular-nums">
                    {ecoPoints}{' '}
                    <span className="text-base font-semibold text-muted-foreground">
                      poin
                    </span>
                  </p>
                )}
              </div>

              <div className="text-right text-xs text-muted-foreground tabular-nums">
                <p>Total diperoleh: +{ecoStats.totalEarned} poin</p>
                <p>Total ditukar: -{ecoStats.totalRedeemed} poin</p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                <span className="text-foreground">
                  Progres Menuju {threshold} Poin
                </span>
                <span className="text-success">{progressPct}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Progres saldo Eco-Point menuju 100 poin"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPct}
                className="h-3 w-full overflow-hidden rounded-full bg-slate-200"
              >
                <div
                  className="h-full rounded-full bg-success transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {pointsNeeded === 0
                  ? `Saldo Anda memenuhi syarat untuk menukar ${threshold} poin menjadi parkir gratis (${formatRupiah(redeemValue)}).`
                  : `Butuh ${pointsNeeded} poin lagi (sekitar ${visitsNeeded}x kunjungan EV selesai) untuk parkir gratis.`}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Panel Tukar Poin pada Transaksi Aktif (T-05) */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <Gift className="size-4 text-campus-blue" aria-hidden="true" />
              <span>Penukaran Parkir Gratis</span>
            </CardTitle>
            <CardDescription>
              Tukarkan {threshold} Eco-Point untuk melunasi sesi parkir yang
              sedang berlangsung.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {anomalyTx ? (
              <Alert variant="destructive">
                <ShieldAlert className="size-4" aria-hidden="true" />
                <AlertTitle>Tiket Aktif Berstatus Anomali</AlertTitle>
                <AlertDescription>
                  Tiket <strong>{anomalyTx.kode_tiket}</strong> sedang tertahan
                  di gerbang. Selesaikan pemeriksaan petugas terlebih dahulu
                  sebelum menukar poin.
                </AlertDescription>
              </Alert>
            ) : !activeRedeemableTx ? (
              <EmptyState
                icon={Ticket}
                title="Belum Ada Transaksi Aktif"
                description={
                  ecoPoints >= threshold
                    ? `Saldo ${ecoPoints} poin Anda siap digunakan! Masuklah ke area parkir kampus lalu klik tombol tukar poin saat hendak keluar.`
                    : 'Penukaran poin hanya berlaku saat Anda memiliki sesi parkir aktif.'
                }
              />
            ) : (
              <div className="space-y-4">
                <dl className="space-y-2 rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">Tiket Aktif</dt>
                    <dd className="font-mono font-bold text-primary tabular-nums">
                      {activeRedeemableTx.kode_tiket}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">Plat &amp; Area</dt>
                    <dd className="text-right font-medium text-foreground tabular-nums">
                      {activeRedeemableTx.plat_masuk} ·{' '}
                      {activeRedeemableTx.area?.nama ?? 'Area Kampus'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">Tarif Normal</dt>
                    <dd className="font-semibold text-foreground tabular-nums">
                      {formatRupiah(activeRedeemableTx.tarif)}
                    </dd>
                  </div>
                </dl>

                {ecoPoints >= threshold ? (
                  <Button
                    type="button"
                    variant="success"
                    disabled={redeemMutation.isPending}
                    onClick={() => setConfirmRedeemOpen(true)}
                    className="min-h-11 w-full"
                  >
                    <Gift className="size-4" aria-hidden="true" />
                    <span>
                      Tukar {threshold} Eco-Point untuk Parkir Gratis (Rp0)
                    </span>
                  </Button>
                ) : (
                  <Alert variant="warning">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    <AlertTitle>Saldo Poin Belum Cukup</AlertTitle>
                    <AlertDescription className="tabular-nums">
                      Dibutuhkan minimal {threshold} poin (saldo Anda saat ini:{' '}
                      {ecoPoints} poin).
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daftar Kendaraan Listrik Civitas */}
      <Card>
        <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <Zap className="size-4 text-success" aria-hidden="true" />
              <span>Kendaraan Listrik (EV) Terdaftar</span>
            </CardTitle>
            <CardDescription>
              Hanya kendaraan listrik civitas berstatus disetujui yang
              memperoleh +{perVisit} Eco-Point per kunjungan keluar.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="min-h-10 shrink-0">
            <Link to="/civitas/kendaraan">
              <Plus className="size-4" aria-hidden="true" />
              <span>Kelola Kendaraan</span>
            </Link>
          </Button>
        </CardHeader>

        <CardContent>
          {vehiclesQuery.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : evVehicles.length === 0 ? (
            <EmptyState
              icon={Zap}
              title="Belum Ada Kendaraan Listrik Terdaftar"
              description="Daftarkan motor listrik atau mobil listrik Anda agar setiap kunjungan parkir otomatis menghasilkan Eco-Point."
              action={
                <Button
                  asChild
                  className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
                >
                  <Link to="/civitas/kendaraan">Daftarkan Kendaraan EV</Link>
                </Button>
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {evVehicles.map((veh) => (
                <li
                  key={veh.id_kendaraan}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-sm font-bold text-primary tabular-nums">
                        {veh.plat_nomor}
                      </span>
                      <Badge variant="success">EV +{perVisit} Poin</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {JENIS_KENDARAAN_LABELS[veh.jenis]} · {veh.merek} (
                      {veh.warna})
                    </p>
                  </div>
                  <StatusBadge kind="kendaraan" value={veh.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Riwayat Perolehan & Penukaran Eco-Point (Data Nyata DB) */}
      <Card>
        <CardHeader className="space-y-4 pb-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-primary">
              <TrendingUp className="size-4 text-success" aria-hidden="true" />
              <span>Riwayat Perolehan &amp; Penukaran Eco-Point</span>
            </CardTitle>
            <CardDescription>
              Dicatat otomatis dari transaksi parkir selesai di database
              SIPARKIR.
            </CardDescription>
          </div>

          <Tabs
            value={historyFilter}
            onValueChange={(val) => setHistoryFilter(val as EcoHistoryFilter)}
          >
            <TabsList>
              <TabsTrigger value="semua" className="min-h-10">
                <span>Semua</span>
                <Badge variant="secondary" className="tabular-nums">
                  {ecoStats.semua}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="perolehan" className="min-h-10">
                <span>Perolehan (+Poin)</span>
                <Badge variant="success" className="tabular-nums">
                  {ecoStats.perolehan}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="penukaran" className="min-h-10">
                <span>Penukaran (-Poin)</span>
                <Badge variant="warning" className="tabular-nums">
                  {ecoStats.penukaran}
                </Badge>
              </TabsTrigger>
            </TabsList>
            <TabsContent value={historyFilter} className="hidden" />
          </Tabs>
        </CardHeader>

        <CardContent>
          {historyQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>
                {historyQuery.error instanceof Error
                  ? historyQuery.error.message
                  : 'Gagal memuat riwayat Eco-Point.'}
              </AlertDescription>
            </Alert>
          ) : historyQuery.isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : filteredEcoHistory.length === 0 ? (
            <EmptyState
              icon={Leaf}
              title="Belum Ada Riwayat Mutasi Eco-Point"
              description="Riwayat akan muncul otomatis setelah Anda menyelesaikan kunjungan dengan kendaraan listrik atau menukar poin."
            />
          ) : (
            <>
              {/* Tabel Desktop */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Waktu Keluar</TableHead>
                      <TableHead>Kode Tiket</TableHead>
                      <TableHead>Kendaraan &amp; Area</TableHead>
                      <TableHead>Jenis Mutasi</TableHead>
                      <TableHead className="text-right">Perubahan Poin</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEcoHistory.map((tx) => {
                      const isRedeem = tx.poin_digunakan > 0;
                      return (
                        <TableRow key={tx.id_transaksi}>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {formatTanggalWIB(tx.waktu_keluar ?? tx.waktu_masuk)}
                          </TableCell>
                          <TableCell className="font-mono font-semibold text-primary tabular-nums">
                            {tx.kode_tiket}
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-heading font-bold text-primary tabular-nums">
                              {tx.plat_masuk}
                            </p>
                            <p className="text-muted-foreground">
                              {tx.area?.nama ?? 'Area Kampus'}
                            </p>
                          </TableCell>
                          <TableCell>
                            {isRedeem ? (
                              <Badge variant="warning">
                                Penukaran Parkir Gratis (Rp0)
                              </Badge>
                            ) : (
                              <Badge variant="success">
                                <CheckCircle2 className="size-3" aria-hidden="true" />
                                <span>Bonus Kunjungan EV</span>
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-heading text-sm font-bold tabular-nums">
                            {isRedeem ? (
                              <span className="text-warning">
                                -{tx.poin_digunakan} poin
                              </span>
                            ) : (
                              <span className="text-success">
                                +{tx.poin_didapat} poin
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Kartu Mobile */}
              <div className="space-y-3 md:hidden">
                {filteredEcoHistory.map((tx) => {
                  const isRedeem = tx.poin_digunakan > 0;
                  return (
                    <Card key={tx.id_transaksi}>
                      <CardContent className="space-y-2 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-semibold text-muted-foreground tabular-nums">
                              {tx.kode_tiket}
                            </p>
                            <p className="font-heading text-sm font-bold text-primary tabular-nums">
                              {tx.plat_masuk}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'font-heading text-sm font-bold tabular-nums',
                              isRedeem ? 'text-warning' : 'text-success',
                            )}
                          >
                            {isRedeem
                              ? `-${tx.poin_digunakan} poin`
                              : `+${tx.poin_didapat} poin`}
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          {tx.area?.nama ?? 'Area Kampus'} ·{' '}
                          <span className="tabular-nums">
                            {formatTanggalWIB(tx.waktu_keluar ?? tx.waktu_masuk)}
                          </span>
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Dialog Konfirmasi Penukaran 100 Eco-Point */}
      <ConfirmDialog
        open={confirmRedeemOpen}
        onOpenChange={setConfirmRedeemOpen}
        title={`Tukar ${threshold} Eco-Point untuk Parkir Gratis?`}
        description={
          activeRedeemableTx
            ? `Saldo Anda akan berkurang ${threshold} poin untuk melunasi tiket ${activeRedeemableTx.kode_tiket} (${activeRedeemableTx.plat_masuk}) menjadi Rp0 dan membuka palang keluar.`
            : ''
        }
        confirmLabel="Ya, Tukar Poin (Rp0)"
        isLoading={redeemMutation.isPending}
        onConfirm={() => {
          if (activeRedeemableTx) {
            redeemMutation.mutate(activeRedeemableTx.id_transaksi);
          }
        }}
      />
    </div>
  );
}
