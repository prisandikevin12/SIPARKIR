import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Clock3,
  Eye,
  Gift,
  History,
  LockOpen,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket,
} from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { EntryCapturePreview } from '@/components/shared/EntryCapturePreview';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
import { QrisPaymentModal } from '@/components/shared/QrisPaymentModal';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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
import {
  formatDurasiParkir,
  formatRupiah,
  formatTanggalWIB,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_KENDARAAN_LABELS,
  METODE_PEMBAYARAN_LABELS,
  type ConfirmPaymentResult,
  type TransaksiWithRelations,
} from '@/types/domain';

type TicketFilterTab = 'semua' | 'aktif' | 'selesai' | 'anomali';

export default function CivitasTicketsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const { settings } = useSystemSettings();
  const userId = user?.id ?? '';

  const [filterTab, setFilterTab] = useState<TicketFilterTab>('semua');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTx, setSelectedTx] = useState<TransaksiWithRelations | null>(
    null,
  );
  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [confirmRedeemOpen, setConfirmRedeemOpen] = useState(false);
  const [paymentReceipt, setPaymentReceipt] =
    useState<ConfirmPaymentResult | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<
    'connecting' | 'live' | 'disconnected'
  >(isSupabaseConfigured ? 'connecting' : 'disconnected');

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

  // Realtime subscription agar tiket baru dari gerbang langsung muncul (T-01)
  useEffect(() => {
    if (!isSupabaseConfigured || !userId) {
      setRealtimeStatus('disconnected');
      return;
    }

    setRealtimeStatus('connecting');

    const channel = supabase
      .channel(`siparkir-civitas-tickets-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi_parkir' },
        () => {
          void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
          void qc.invalidateQueries({ queryKey: queryKeys.pengguna.me(userId) });
          void refreshProfile();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setRealtimeStatus('disconnected');
        } else {
          setRealtimeStatus('connecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc, refreshProfile, userId]);

  const handlePaymentSuccess = (receipt: ConfirmPaymentResult) => {
    setPaymentReceipt(receipt);
    void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
    void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
    void qc.invalidateQueries({ queryKey: queryKeys.pengguna.me(userId) });
    void qc.invalidateQueries({ queryKey: queryKeys.notifikasi.mine(userId) });
    void refreshProfile();
  };

  const redeemEcoMutation = useMutation({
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
      handlePaymentSuccess(receipt);
      toast.success(
        `Berhasil menukar ${receipt.poin_digunakan} Eco-Point. Tagihan menjadi Rp0.`,
      );
    },
    onError: (err) => {
      setConfirmRedeemOpen(false);
      toast.error(
        err instanceof Error ? err.message : 'Gagal menukar Eco-Point.',
      );
    },
  });

  const ecoPoints = meQuery.data?.eco_points ?? profile?.eco_points ?? 0;
  const ecoThreshold = settings.ecoPointRedeemThreshold;

  const transactions = historyQuery.data ?? [];

  const activeTransaction = useMemo(
    () =>
      transactions.find(
        (tx) =>
          tx.status === 'aktif' ||
          tx.status === 'menunggu_pembayaran' ||
          tx.status === 'lunas' ||
          tx.status === 'anomali',
      ) ?? null,
    [transactions],
  );

  const counts = useMemo(() => {
    let aktif = 0;
    let selesai = 0;
    let anomali = 0;
    for (const tx of transactions) {
      if (tx.status === 'selesai') selesai += 1;
      else if (tx.status === 'anomali') anomali += 1;
      else aktif += 1;
    }
    return {
      semua: transactions.length,
      aktif,
      selesai,
      anomali,
    };
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filterTab === 'aktif') {
        if (
          tx.status !== 'aktif' &&
          tx.status !== 'menunggu_pembayaran' &&
          tx.status !== 'lunas'
        ) {
          return false;
        }
      } else if (filterTab === 'selesai' && tx.status !== 'selesai') {
        return false;
      } else if (filterTab === 'anomali' && tx.status !== 'anomali') {
        return false;
      }

      if (!keyword) return true;
      return (
        tx.kode_tiket.toLowerCase().includes(keyword) ||
        tx.plat_masuk.toLowerCase().includes(keyword) ||
        (tx.area?.nama ?? '').toLowerCase().includes(keyword) ||
        (tx.kendaraan?.merek ?? '').toLowerCase().includes(keyword)
      );
    });
  }, [filterTab, searchTerm, transactions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
              Karcis Digital QR &amp; Riwayat Parkir
            </h1>
            <Badge variant={realtimeStatus === 'live' ? 'success' : 'warning'}>
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 rounded-full',
                  realtimeStatus === 'live' ? 'bg-success' : 'bg-warning',
                )}
              />
              <span>
                {realtimeStatus === 'live'
                  ? 'Sinkronisasi Real-Time'
                  : 'Menghubungkan...'}
              </span>
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Karcis Digital QR aktif muncul otomatis saat kendaraan Anda dipindai
            petugas di gerbang masuk.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={historyQuery.isFetching}
          onClick={() => {
            void historyQuery.refetch();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn('size-4', historyQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Bagian Karcis Aktif Saat Ini */}
      {paymentReceipt && (
        <Alert variant="success">
          <LockOpen className="size-4" aria-hidden="true" />
          <AlertTitle>
            Pembayaran Berhasil ({paymentReceipt.gate_action}) ·{' '}
            {paymentReceipt.kode_tiket}
          </AlertTitle>
          <AlertDescription className="mt-1 space-y-1 tabular-nums">
            <p>
              Metode:{' '}
              <strong>
                {METODE_PEMBAYARAN_LABELS[paymentReceipt.metode]}
              </strong>{' '}
              · Dibayar:{' '}
              <strong>{formatRupiah(paymentReceipt.jumlah_dibayar)}</strong>
              {paymentReceipt.poin_digunakan > 0
                ? ` · Ditukar ${paymentReceipt.poin_digunakan} Eco-Point`
                : ''}
              {paymentReceipt.poin_didapat > 0
                ? ` · Bonus +${paymentReceipt.poin_didapat} Eco-Point EV`
                : ''}
            </p>
            <p className="text-xs">
              Saldo Eco-Point terbaru: {paymentReceipt.saldo_eco_points_baru}{' '}
              poin · Palang keluar siap dibuka.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {historyQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Data Tiket</AlertTitle>
          <AlertDescription>
            {historyQuery.error instanceof Error
              ? historyQuery.error.message
              : 'Terjadi kesalahan saat membaca riwayat tiket Anda.'}
          </AlertDescription>
        </Alert>
      )}

      {historyQuery.isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-64 w-full" />
        </Card>
      ) : activeTransaction ? (
        <div className="space-y-4">
          {activeTransaction.status === 'anomali' && (
            <Alert variant="destructive">
              <ShieldAlert className="size-4" aria-hidden="true" />
              <AlertTitle>Peringatan Anomali Anti-Ghost Ticket</AlertTitle>
              <AlertDescription className="tabular-nums">
                Tiket <strong>{activeTransaction.kode_tiket}</strong> (
                {activeTransaction.plat_masuk}) tertahan karena ketidaksesuaian
                plat di gerbang keluar (
                {activeTransaction.plat_keluar ?? 'tidak tercatat'}). Silakan
                temui petugas pos jaga dengan membawa STNK asli.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <QrTicketCard
                title={`Karcis Digital ${activeTransaction.kode_tiket}`}
                subtitle="Tunjukkan QR ini untuk dipindai di gerbang keluar"
                code={activeTransaction.kode_tiket}
                downloadFileName={`tiket-${activeTransaction.kode_tiket}`}
                metadata={[
                  { label: 'Plat Nomor', value: activeTransaction.plat_masuk },
                  {
                    label: 'Area Parkir',
                    value: activeTransaction.area?.nama ?? 'Area Kampus',
                  },
                  {
                    label: 'Waktu Masuk',
                    value: formatTanggalWIB(activeTransaction.waktu_masuk),
                  },
                  {
                    label: 'Tarif Flat',
                    value: formatRupiah(activeTransaction.tarif),
                  },
                ]}
              />
            </div>

            <div className="lg:col-span-7">
              <Card className="h-full">
                <CardHeader className="border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base text-primary">
                        Detail Sesi Parkir Berlangsung
                      </CardTitle>
                      <CardDescription>
                        {activeTransaction.kendaraan
                          ? `${JENIS_KENDARAAN_LABELS[activeTransaction.kendaraan.jenis]} · ${activeTransaction.kendaraan.merek} (${activeTransaction.kendaraan.warna})`
                          : 'Kendaraan Civitas'}
                      </CardDescription>
                    </div>
                    <StatusBadge
                      kind="transaksi"
                      value={activeTransaction.status}
                    />
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 pt-5">
                  <dl className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Kode Tiket
                      </dt>
                      <dd className="font-mono font-bold text-primary tabular-nums">
                        {activeTransaction.kode_tiket}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Plat Nomor Masuk
                      </dt>
                      <dd className="font-heading font-bold text-primary tabular-nums">
                        {activeTransaction.plat_masuk}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Area Parkir
                      </dt>
                      <dd className="font-medium text-foreground">
                        {activeTransaction.area?.nama ?? 'Area Kampus'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Durasi Berjalan
                      </dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                        <Clock3 className="size-3.5 text-campus-blue" aria-hidden="true" />
                        <span>
                          {formatDurasiParkir(activeTransaction.waktu_masuk)}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Waktu Masuk
                      </dt>
                      <dd className="font-medium text-foreground tabular-nums">
                        {formatTanggalWIB(activeTransaction.waktu_masuk)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Estimasi Tarif
                      </dt>
                      <dd className="font-heading text-base font-bold text-primary tabular-nums">
                        {formatRupiah(activeTransaction.tarif)}
                      </dd>
                    </div>
                  </dl>

                  {activeTransaction.kendaraan?.is_ev && (
                    <Alert variant="success">
                      <Ticket className="size-4" aria-hidden="true" />
                      <AlertTitle>Kendaraan Listrik Terdaftar (EV)</AlertTitle>
                      <AlertDescription>
                        Anda akan memperoleh +{settings.ecoPointPerKunjungan}{' '}
                        Eco-Point otomatis setelah transaksi keluar selesai
                        tanpa penukaran poin.
                      </AlertDescription>
                    </Alert>
                  )}

                  {(activeTransaction.status === 'aktif' ||
                    activeTransaction.status === 'menunggu_pembayaran') && (
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>Penyelesaian Pembayaran Mandiri</span>
                        <span className="font-medium text-foreground tabular-nums">
                          Saldo Eco-Point: {ecoPoints} / {ecoThreshold} poin
                        </span>
                      </div>

                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <Button
                          type="button"
                          variant="default"
                          onClick={() => setQrisModalOpen(true)}
                          className="min-h-11 flex-1 bg-campus-blue text-white hover:bg-campus-blue/90"
                        >
                          <QrCode className="size-4" aria-hidden="true" />
                          <span>
                            Bayar via QRIS Sandbox (
                            {formatRupiah(activeTransaction.tarif)})
                          </span>
                        </Button>

                        <Button
                          type="button"
                          variant="success"
                          disabled={
                            ecoPoints < ecoThreshold ||
                            redeemEcoMutation.isPending
                          }
                          onClick={() => setConfirmRedeemOpen(true)}
                          className="min-h-11 flex-1"
                        >
                          <Gift className="size-4" aria-hidden="true" />
                          <span>
                            Tukar {ecoThreshold} Eco-Point (Gratis Rp0)
                          </span>
                        </Button>
                      </div>

                      {ecoPoints < ecoThreshold && (
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Butuh {ecoThreshold - ecoPoints} poin lagi untuk
                          mengaktifkan penukaran parkir gratis.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={QrCode}
          title="Belum Ada Karcis Aktif Saat Ini"
          description="Saat petugas gerbang mencatat kendaraan Anda masuk, Karcis Digital QR akan langsung tampil di halaman ini secara real-time."
          action={
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/civitas/kendaraan">Kelola Kendaraan Terdaftar</Link>
            </Button>
          }
        />
      )}

      {/* Bagian Riwayat Transaksi Parkir */}
      <Card>
        <CardHeader className="space-y-4 pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base text-primary">
                <History className="size-4 text-campus-blue" aria-hidden="true" />
                <span>Riwayat Transaksi Parkir</span>
              </CardTitle>
              <CardDescription>
                Catatan lengkap keluar-masuk kendaraan terdaftar Anda.
              </CardDescription>
            </div>

            <div className="relative w-full md:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari kode tiket, plat nomor, atau area parkir"
                placeholder="Cari kode tiket, plat, atau area..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 pl-9"
              />
            </div>
          </div>

          <Tabs
            value={filterTab}
            onValueChange={(val) => setFilterTab(val as TicketFilterTab)}
          >
            <TabsList>
              <TabsTrigger value="semua" className="min-h-10">
                <span>Semua</span>
                <Badge variant="secondary" className="tabular-nums">
                  {counts.semua}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="aktif" className="min-h-10">
                <span>Aktif</span>
                <Badge variant="default" className="tabular-nums">
                  {counts.aktif}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="selesai" className="min-h-10">
                <span>Selesai</span>
                <Badge variant="success" className="tabular-nums">
                  {counts.selesai}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="anomali" className="min-h-10">
                <span>Anomali</span>
                <Badge variant="destructive" className="tabular-nums">
                  {counts.anomali}
                </Badge>
              </TabsTrigger>
            </TabsList>
            <TabsContent value={filterTab} className="hidden" />
          </Tabs>
        </CardHeader>

        <CardContent>
          {historyQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : filteredTransactions.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="Belum Ada Riwayat Transaksi"
              description={
                searchTerm
                  ? 'Tidak ditemukan riwayat transaksi yang cocok dengan pencarian Anda.'
                  : 'Belum ada transaksi parkir pada kategori status ini.'
              }
              action={
                searchTerm ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setSearchTerm('')}
                  >
                    Reset Pencarian
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Tabel Desktop */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kode Tiket</TableHead>
                      <TableHead>Kendaraan</TableHead>
                      <TableHead>Area Parkir</TableHead>
                      <TableHead>Waktu Masuk &amp; Keluar</TableHead>
                      <TableHead>Durasi</TableHead>
                      <TableHead>Tarif &amp; Poin</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTransactions.map((tx) => (
                      <TableRow key={tx.id_transaksi}>
                        <TableCell className="font-mono font-semibold text-primary tabular-nums">
                          {tx.kode_tiket}
                        </TableCell>
                        <TableCell>
                          <p className="font-heading font-bold text-primary tabular-nums">
                            {tx.plat_masuk}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {tx.kendaraan?.merek ?? '-'}
                          </p>
                        </TableCell>
                        <TableCell className="text-sm">
                          {tx.area?.nama ?? 'Area Kampus'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          <p>Masuk: {formatTanggalWIB(tx.waktu_masuk)}</p>
                          <p>
                            Keluar:{' '}
                            {tx.waktu_keluar
                              ? formatTanggalWIB(tx.waktu_keluar)
                              : 'Masih parkir'}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          {formatDurasiParkir(tx.waktu_masuk, tx.waktu_keluar)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          <p className="font-semibold text-foreground">
                            {tx.poin_digunakan > 0
                              ? 'Rp0 (Tukar Poin)'
                              : formatRupiah(tx.tarif)}
                          </p>
                          {tx.poin_didapat > 0 && (
                            <p className="font-medium text-success">
                              +{tx.poin_didapat} Eco-Point
                            </p>
                          )}
                          {tx.poin_digunakan > 0 && (
                            <p className="font-medium text-warning">
                              -{tx.poin_digunakan} Eco-Point
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge kind="transaksi" value={tx.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedTx(tx)}
                            className="min-h-10"
                          >
                            <Eye className="size-4" aria-hidden="true" />
                            <span>Detail</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Kartu Mobile (360px+) */}
              <div className="space-y-3 md:hidden">
                {filteredTransactions.map((tx) => (
                  <Card key={tx.id_transaksi}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                            {tx.kode_tiket}
                          </p>
                          <p className="font-heading text-base font-bold text-primary tabular-nums">
                            {tx.plat_masuk}
                          </p>
                        </div>
                        <StatusBadge kind="transaksi" value={tx.status} />
                      </div>

                      <div className="space-y-1 rounded-md bg-muted/50 px-3 py-2 text-xs">
                        <p className="font-medium text-foreground">
                          {tx.area?.nama ?? 'Area Kampus'}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                          Masuk: {formatTanggalWIB(tx.waktu_masuk)}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                          Durasi:{' '}
                          {formatDurasiParkir(tx.waktu_masuk, tx.waktu_keluar)} ·{' '}
                          {tx.poin_digunakan > 0
                            ? 'Rp0 (Tukar Poin)'
                            : formatRupiah(tx.tarif)}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setSelectedTx(tx)}
                        className="min-h-11 w-full"
                      >
                        <Eye className="size-4" aria-hidden="true" />
                        <span>Lihat Detail Tiket</span>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modal Detail Transaksi */}
      <Dialog
        open={Boolean(selectedTx)}
        onOpenChange={(open) => {
          if (!open) setSelectedTx(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="tabular-nums">
                Detail Tiket {selectedTx?.kode_tiket ?? ''}
              </DialogTitle>
              {selectedTx && (
                <StatusBadge kind="transaksi" value={selectedTx.status} />
              )}
            </div>
            <DialogDescription>
              Informasi lengkap transaksi parkir di Universitas Esa Unggul.
            </DialogDescription>
          </DialogHeader>

          {selectedTx && (
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Plat Masuk</dt>
                  <dd className="font-heading font-bold text-primary tabular-nums">
                    {selectedTx.plat_masuk}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Plat Keluar</dt>
                  <dd className="font-heading font-bold text-primary tabular-nums">
                    {selectedTx.plat_keluar ?? '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Area Parkir</dt>
                  <dd className="font-medium text-foreground">
                    {selectedTx.area?.nama ?? 'Area Kampus'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Durasi</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatDurasiParkir(
                      selectedTx.waktu_masuk,
                      selectedTx.waktu_keluar,
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Waktu Masuk</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatTanggalWIB(selectedTx.waktu_masuk)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Waktu Keluar
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {selectedTx.waktu_keluar
                      ? formatTanggalWIB(selectedTx.waktu_keluar)
                      : 'Masih berlangsung'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Tagihan / Pembayaran
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {selectedTx.poin_digunakan > 0
                      ? 'Rp0 (Tukar 100 Eco-Point)'
                      : formatRupiah(selectedTx.tarif)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Eco-Point</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {selectedTx.poin_didapat > 0
                      ? `+${selectedTx.poin_didapat} poin`
                      : selectedTx.poin_digunakan > 0
                        ? `-${selectedTx.poin_digunakan} poin`
                        : '0 poin'}
                  </dd>
                </div>
              </dl>

              {selectedTx.status !== 'selesai' && (
                <QrTicketCard
                  title={`QR ${selectedTx.kode_tiket}`}
                  code={selectedTx.kode_tiket}
                  downloadFileName={`tiket-${selectedTx.kode_tiket}`}
                  size={164}
                />
              )}

              {selectedTx.foto_masuk_url && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Foto Tangkapan Gerbang Masuk
                  </p>
                  <EntryCapturePreview
                    filePath={selectedTx.foto_masuk_url}
                    platNomor={selectedTx.plat_masuk}
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedTx(null)}
              className="min-h-11"
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activeTransaction && (
        <>
          <QrisPaymentModal
            open={qrisModalOpen}
            onOpenChange={setQrisModalOpen}
            idTransaksi={activeTransaction.id_transaksi}
            kodeTiket={activeTransaction.kode_tiket}
            platNomor={activeTransaction.plat_masuk}
            namaArea={activeTransaction.area?.nama}
            nominal={activeTransaction.tarif}
            onSuccess={handlePaymentSuccess}
          />

          <ConfirmDialog
            open={confirmRedeemOpen}
            onOpenChange={setConfirmRedeemOpen}
            title={`Tukar ${ecoThreshold} Eco-Point untuk Parkir Gratis?`}
            description={`Saldo Anda akan terpotong ${ecoThreshold} poin untuk melunasi tiket ${activeTransaction.kode_tiket} (${activeTransaction.plat_masuk}) menjadi Rp0.`}
            confirmLabel="Ya, Tukar Poin (Rp0)"
            isLoading={redeemEcoMutation.isPending}
            onConfirm={() => {
              redeemEcoMutation.mutate(activeTransaction.id_transaksi);
            }}
          />
        </>
      )}
    </div>
  );
}
