import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Eye,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { EntryCapturePreview } from '@/components/shared/EntryCapturePreview';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import {
  formatDurasiParkir,
  formatRupiah,
  formatTanggalWIB,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  STATUS_TRANSAKSI_LABELS,
  type StatusTransaksi,
  type TransaksiWithRelations,
} from '@/types/domain';

export default function AdminTransactionsPage() {
  const { areas } = useRealtimeSlots();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | StatusTransaksi>(
    'semua',
  );
  const [areaFilter, setAreaFilter] = useState('semua');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedTx, setSelectedTx] = useState<TransaksiWithRelations | null>(
    null,
  );

  const transactionsQuery = useQuery<TransaksiWithRelations[]>({
    queryKey: [...queryKeys.transaksi.all, 'admin-list'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transaksi_parkir')
        .select(
          `
          *,
          area:area_parkir(id_area, nama, jenis_kendaraan),
          kendaraan(id_kendaraan, plat_nomor, jenis, is_ev, merek, warna, id_pemilik),
          kunjungan_tamu(id_kunjungan, nama, tujuan, token_tiket, status)
        `,
        )
        .order('waktu_masuk', { ascending: false })
        .limit(300);

      if (error) throw new Error(error.message);
      return (data as unknown as TransaksiWithRelations[] | null) ?? [];
    },
  });

  const transactions = transactionsQuery.data ?? [];

  const filtered = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : null;

    return transactions.filter((tx) => {
      if (statusFilter !== 'semua' && tx.status !== statusFilter) return false;
      if (areaFilter !== 'semua' && tx.id_area !== areaFilter) return false;

      const entryMs = new Date(tx.waktu_masuk).getTime();
      if (startMs !== null && entryMs < startMs) return false;
      if (endMs !== null && entryMs > endMs) return false;

      if (!keyword) return true;
      return (
        tx.kode_tiket.toLowerCase().includes(keyword) ||
        tx.plat_masuk.toLowerCase().includes(keyword) ||
        (tx.plat_keluar ?? '').toLowerCase().includes(keyword) ||
        (tx.kunjungan_tamu?.nama ?? '').toLowerCase().includes(keyword) ||
        (tx.kunjungan_tamu?.token_tiket ?? '').toLowerCase().includes(keyword)
      );
    });
  }, [areaFilter, endDate, searchTerm, startDate, statusFilter, transactions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Daftar &amp; Pencarian Transaksi Parkir
          </h1>
          <p className="text-sm text-muted-foreground">
            Telusuri seluruh transaksi keluar-masuk civitas maupun tamu lintas
            area kampus.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={transactionsQuery.isFetching}
          onClick={() => {
            void transactionsQuery.refetch();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn(
              'size-4',
              transactionsQuery.isFetching && 'animate-spin',
            )}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="tx-search" className="text-xs">
              Pencarian Plat / Tiket / Tamu
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="tx-search"
                type="search"
                placeholder="Cari SP-..., plat, atau nama tamu..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 pl-9"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tx-status" className="text-xs">
              Status Transaksi
            </Label>
            <Select
              value={statusFilter}
              onValueChange={(v) =>
                setStatusFilter(v as 'semua' | StatusTransaksi)
              }
            >
              <SelectTrigger id="tx-status" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="semua">Semua Status</SelectItem>
                {(Object.keys(STATUS_TRANSAKSI_LABELS) as StatusTransaksi[]).map(
                  (st) => (
                    <SelectItem key={st} value={st}>
                      {STATUS_TRANSAKSI_LABELS[st]}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tx-area" className="text-xs">
              Area Parkir
            </Label>
            <Select value={areaFilter} onValueChange={setAreaFilter}>
              <SelectTrigger id="tx-area" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="semua">Semua Area</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a.id_area} value={a.id_area}>
                    {a.nama}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="tx-from" className="text-xs">
                Dari
              </Label>
              <Input
                id="tx-from"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-11 px-2 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tx-to" className="text-xs">
                Sampai
              </Label>
              <Input
                id="tx-to"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-11 px-2 text-xs tabular-nums"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {transactionsQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Transaksi</AlertTitle>
          <AlertDescription>
            {transactionsQuery.error instanceof Error
              ? transactionsQuery.error.message
              : 'Terjadi kesalahan saat membaca transaksi_parkir.'}
          </AlertDescription>
        </Alert>
      )}

      {transactionsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Tidak Ada Transaksi Ditemukan"
          description="Sesuaikan filter status, area, atau rentang tanggal."
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode Tiket</TableHead>
                  <TableHead>Plat Masuk / Keluar</TableHead>
                  <TableHead>Pengunjung &amp; Area</TableHead>
                  <TableHead>Waktu Masuk &amp; Durasi</TableHead>
                  <TableHead>Tarif / Poin</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((tx) => (
                  <TableRow key={tx.id_transaksi}>
                    <TableCell className="font-mono text-xs font-semibold text-primary tabular-nums">
                      {tx.kode_tiket}
                    </TableCell>
                    <TableCell>
                      <p className="font-heading font-bold text-primary tabular-nums">
                        {tx.plat_masuk}
                      </p>
                      {tx.plat_keluar && tx.plat_keluar !== tx.plat_masuk && (
                        <p className="text-xs font-semibold text-destructive tabular-nums">
                          Keluar: {tx.plat_keluar}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <p className="font-medium text-foreground">
                        {tx.area?.nama ?? 'Area Kampus'}
                      </p>
                      <p className="text-muted-foreground">
                        {tx.kunjungan_tamu
                          ? `Tamu: ${tx.kunjungan_tamu.nama}`
                          : tx.kendaraan?.merek ?? 'Civitas'}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      <p>{formatTanggalWIB(tx.waktu_masuk)}</p>
                      <p>
                        Durasi:{' '}
                        {formatDurasiParkir(tx.waktu_masuk, tx.waktu_keluar)}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      <p className="font-semibold text-foreground">
                        {tx.poin_digunakan > 0
                          ? 'Rp0 (Eco-Point)'
                          : formatRupiah(tx.tarif)}
                      </p>
                      {tx.poin_didapat > 0 && (
                        <p className="text-success">+{tx.poin_didapat} poin</p>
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
                        className="min-h-9"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        <span>Detail</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-3 md:hidden">
            {filtered.map((tx) => (
              <Card key={tx.id_transaksi}>
                <CardContent className="space-y-2.5 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-muted-foreground tabular-nums">
                        {tx.kode_tiket}
                      </p>
                      <p className="font-heading text-sm font-bold text-primary tabular-nums">
                        {tx.plat_masuk}
                      </p>
                    </div>
                    <StatusBadge kind="transaksi" value={tx.status} />
                  </div>
                  <p className="text-muted-foreground">
                    {tx.area?.nama ?? 'Area Kampus'} ·{' '}
                    <span className="tabular-nums">
                      {formatTanggalWIB(tx.waktu_masuk)}
                    </span>
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedTx(tx)}
                    className="min-h-10 w-full"
                  >
                    Lihat Detail
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Modal Detail Transaksi */}
      <Dialog
        open={Boolean(selectedTx)}
        onOpenChange={(open) => {
          if (!open) setSelectedTx(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="tabular-nums">
              Detail Transaksi {selectedTx?.kode_tiket ?? ''}
            </DialogTitle>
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
                    {selectedTx.area?.nama ?? '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Tarif</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {selectedTx.poin_digunakan > 0
                      ? 'Rp0 (Tukar 100 Eco-Point)'
                      : formatRupiah(selectedTx.tarif)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Waktu Masuk</dt>
                  <dd className="text-xs font-medium text-foreground tabular-nums">
                    {formatTanggalWIB(selectedTx.waktu_masuk)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Waktu Keluar
                  </dt>
                  <dd className="text-xs font-medium text-foreground tabular-nums">
                    {selectedTx.waktu_keluar
                      ? formatTanggalWIB(selectedTx.waktu_keluar)
                      : 'Masih berlangsung'}
                  </dd>
                </div>
              </dl>

              {selectedTx.foto_masuk_url && (
                <EntryCapturePreview
                  filePath={selectedTx.foto_masuk_url}
                  platNomor={selectedTx.plat_masuk}
                />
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
    </div>
  );
}
