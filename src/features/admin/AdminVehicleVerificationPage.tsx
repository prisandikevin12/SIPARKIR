import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Loader2,
  Search,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/EmptyState';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { StnkImagePreview } from '@/components/shared/StnkImagePreview';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  JENIS_KENDARAAN_LABELS,
  type KendaraanWithOwner,
  type StatusKendaraan,
  type VerifyVehicleResult,
} from '@/types/domain';

export default function AdminVehicleVerificationPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<StatusKendaraan>('menunggu');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState<KendaraanWithOwner | null>(
    null,
  );
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const vehiclesQuery = useQuery<KendaraanWithOwner[]>({
    queryKey: queryKeys.kendaraan.all,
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
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      return (data as unknown as KendaraanWithOwner[] | null) ?? [];
    },
  });

  const verifyMutation = useMutation({
    mutationFn: async (params: {
      idKendaraan: string;
      keputusan: 'disetujui' | 'ditolak';
      alasan?: string;
    }) => {
      const { data, error } = await supabase.rpc('rpc_verify_vehicle', {
        p_id_kendaraan: params.idKendaraan,
        p_keputusan: params.keputusan,
        p_alasan: params.alasan ?? null,
      });

      if (error) throw new Error(error.message);
      return data as unknown as VerifyVehicleResult;
    },
    onSuccess: (result) => {
      toast.success(
        result.status === 'disetujui'
          ? `Kendaraan ${result.plat_nomor} disetujui dan QR unik diterbitkan.`
          : `Pengajuan kendaraan ${result.plat_nomor} telah ditolak.`,
      );
      closeModal();
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.all });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.pending });
      void qc.invalidateQueries({ queryKey: ['admin', 'overview-counts'] });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memproses verifikasi STNK.',
      );
    },
  });

  const openModal = (vehicle: KendaraanWithOwner) => {
    setSelectedVehicle(vehicle);
    setRejectMode(false);
    setRejectReason('');
    setRejectError(null);
  };

  const closeModal = () => {
    setSelectedVehicle(null);
    setRejectMode(false);
    setRejectReason('');
    setRejectError(null);
  };

  const allVehicles = vehiclesQuery.data ?? [];

  const counts = useMemo(() => {
    const map: Record<StatusKendaraan, number> = {
      menunggu: 0,
      disetujui: 0,
      ditolak: 0,
    };
    for (const item of allVehicles) {
      map[item.status] += 1;
    }
    return map;
  }, [allVehicles]);

  const filteredVehicles = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return allVehicles.filter((item) => {
      if (item.status !== activeTab) return false;
      if (!keyword) return true;
      return (
        item.plat_nomor.toLowerCase().includes(keyword) ||
        item.merek.toLowerCase().includes(keyword) ||
        (item.pemilik?.nama ?? '').toLowerCase().includes(keyword) ||
        (item.pemilik?.username ?? '').toLowerCase().includes(keyword)
      );
    });
  }, [activeTab, allVehicles, searchTerm]);

  const handleApprove = () => {
    if (!selectedVehicle) return;
    verifyMutation.mutate({
      idKendaraan: selectedVehicle.id_kendaraan,
      keputusan: 'disetujui',
    });
  };

  const handleReject = () => {
    if (!selectedVehicle) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      setRejectError('Alasan penolakan wajib diisi minimal 5 karakter.');
      return;
    }
    setRejectError(null);
    verifyMutation.mutate({
      idKendaraan: selectedVehicle.id_kendaraan,
      keputusan: 'ditolak',
      alasan: trimmed,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
          Verifikasi STNK Kendaraan Civitas
        </h1>
        <p className="text-sm text-muted-foreground">
          Tinjau kecocokan data kendaraan dengan foto STNK privat sebelum
          menerbitkan QR kendaraan.
        </p>
      </div>

      {/* Pencarian & Filter Tab */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as StatusKendaraan)}
        >
          <TabsList>
            <TabsTrigger value="menunggu" className="min-h-10">
              <span>Menunggu</span>
              <Badge variant="warning" className="tabular-nums">
                {counts.menunggu}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="disetujui" className="min-h-10">
              <span>Disetujui</span>
              <Badge variant="success" className="tabular-nums">
                {counts.disetujui}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="ditolak" className="min-h-10">
              <span>Ditolak</span>
              <Badge variant="destructive" className="tabular-nums">
                {counts.ditolak}
              </Badge>
            </TabsTrigger>
          </TabsList>
          <TabsContent value={activeTab} className="hidden" />
        </Tabs>

        <div className="relative w-full md:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Cari plat nomor, nama pemilik, atau NIM/NIP"
            placeholder="Cari plat, nama, atau NIM/NIP..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-11 pl-9"
          />
        </div>
      </div>

      {vehiclesQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Pengajuan Kendaraan</AlertTitle>
          <AlertDescription>
            {vehiclesQuery.error instanceof Error
              ? vehiclesQuery.error.message
              : 'Terjadi kesalahan saat memuat daftar pengajuan.'}
          </AlertDescription>
        </Alert>
      )}

      {vehiclesQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : filteredVehicles.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={`Tidak ada pengajuan berstatus ${activeTab}`}
          description={
            searchTerm
              ? 'Tidak ditemukan kendaraan yang sesuai dengan kata kunci pencarian Anda.'
              : 'Belum ada data pengajuan kendaraan pada kategori status ini.'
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
          {/* Tampilan Tabel Desktop/Tablet */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Plat Nomor</TableHead>
                  <TableHead>Pemilik (NIM/NIP)</TableHead>
                  <TableHead>Kendaraan</TableHead>
                  <TableHead>Waktu Pengajuan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVehicles.map((item) => (
                  <TableRow key={item.id_kendaraan}>
                    <TableCell className="font-heading font-bold text-primary tabular-nums">
                      <div className="flex items-center gap-2">
                        <span>{item.plat_nomor}</span>
                        {item.is_ev && <Badge variant="success">EV</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-foreground">
                        {item.pemilik?.nama ?? '-'}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {item.pemilik?.username ?? '-'}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-foreground">{item.merek}</p>
                      <p className="text-xs text-muted-foreground">
                        {JENIS_KENDARAAN_LABELS[item.jenis]} · {item.warna}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatTanggalWIB(item.created_at)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="kendaraan" value={item.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant={item.status === 'menunggu' ? 'default' : 'outline'}
                        size="sm"
                        className="min-h-10"
                        onClick={() => openModal(item)}
                      >
                        <Eye className="size-4" aria-hidden="true" />
                        <span>
                          {item.status === 'menunggu' ? 'Periksa STNK' : 'Detail'}
                        </span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Tampilan Kartu Mobile (360px+) */}
          <div className="space-y-3 md:hidden">
            {filteredVehicles.map((item) => (
              <Card key={item.id_kendaraan}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-heading text-base font-bold text-primary tabular-nums">
                          {item.plat_nomor}
                        </p>
                        {item.is_ev && <Badge variant="success">EV</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {JENIS_KENDARAAN_LABELS[item.jenis]} · {item.merek} (
                        {item.warna})
                      </p>
                    </div>
                    <StatusBadge kind="kendaraan" value={item.status} />
                  </div>

                  <div className="rounded-md bg-muted/50 px-3 py-2 text-xs">
                    <p className="font-medium text-foreground">
                      {item.pemilik?.nama ?? '-'}
                    </p>
                    <p className="text-muted-foreground tabular-nums">
                      NIM/NIP: {item.pemilik?.username ?? '-'} ·{' '}
                      {formatTanggalWIB(item.created_at)}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant={item.status === 'menunggu' ? 'default' : 'outline'}
                    className="min-h-11 w-full"
                    onClick={() => openModal(item)}
                  >
                    <Eye className="size-4" aria-hidden="true" />
                    <span>
                      {item.status === 'menunggu' ? 'Periksa STNK' : 'Lihat Detail'}
                    </span>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Modal Detail & Keputusan Verifikasi STNK */}
      <Dialog
        open={Boolean(selectedVehicle)}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="tabular-nums">
                Verifikasi Kendaraan {selectedVehicle?.plat_nomor ?? ''}
              </DialogTitle>
              {selectedVehicle && (
                <StatusBadge kind="kendaraan" value={selectedVehicle.status} />
              )}
            </div>
            <DialogDescription>
              Cocokkan data pemilik dan identitas kendaraan dengan dokumen STNK
              privat.
            </DialogDescription>
          </DialogHeader>

          {selectedVehicle && (
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Pemilik</dt>
                  <dd className="font-medium text-foreground">
                    {selectedVehicle.pemilik?.nama ?? '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">NIM / NIP</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {selectedVehicle.pemilik?.username ?? '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Jenis &amp; Merek</dt>
                  <dd className="font-medium text-foreground">
                    {JENIS_KENDARAAN_LABELS[selectedVehicle.jenis]} ·{' '}
                    {selectedVehicle.merek}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Warna &amp; Diajukan</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {selectedVehicle.warna} ·{' '}
                    {formatTanggalWIB(selectedVehicle.created_at)}
                  </dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                <p className="text-sm font-medium text-foreground">
                  Dokumen Foto STNK (Privat)
                </p>
                <StnkImagePreview
                  filePath={selectedVehicle.foto_stnk}
                  platNomor={selectedVehicle.plat_nomor}
                />
              </div>

              {selectedVehicle.status === 'disetujui' && selectedVehicle.kode_qr && (
                <QrTicketCard
                  title="QR Kendaraan Terbit"
                  code={selectedVehicle.kode_qr}
                  downloadFileName={`qr-${selectedVehicle.plat_nomor}`}
                  size={160}
                />
              )}

              {selectedVehicle.status === 'ditolak' && selectedVehicle.alasan_tolak && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertTitle>Alasan Penolakan</AlertTitle>
                  <AlertDescription>{selectedVehicle.alasan_tolak}</AlertDescription>
                </Alert>
              )}

              {selectedVehicle.status === 'menunggu' && rejectMode && (
                <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/60 p-4">
                  <Label htmlFor="alasan-tolak" className="text-red-950">
                    Alasan Penolakan (Wajib Diisi)
                  </Label>
                  <Textarea
                    id="alasan-tolak"
                    placeholder="Contoh: Foto STNK buram atau plat nomor tidak sesuai dokumen."
                    value={rejectReason}
                    onChange={(e) => {
                      setRejectReason(e.target.value);
                      if (rejectError) setRejectError(null);
                    }}
                  />
                  {rejectError && (
                    <p className="text-xs font-medium text-destructive">
                      {rejectError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {selectedVehicle?.status === 'menunggu' ? (
              rejectMode ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={verifyMutation.isPending}
                    onClick={() => {
                      setRejectMode(false);
                      setRejectError(null);
                    }}
                  >
                    Batal Tolak
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11"
                    disabled={verifyMutation.isPending}
                    onClick={handleReject}
                  >
                    {verifyMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <XCircle className="size-4" aria-hidden="true" />
                    )}
                    <span>Konfirmasi Penolakan</span>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11"
                    disabled={verifyMutation.isPending}
                    onClick={() => setRejectMode(true)}
                  >
                    <XCircle className="size-4" aria-hidden="true" />
                    <span>Tolak Pengajuan</span>
                  </Button>
                  <Button
                    type="button"
                    variant="success"
                    className="min-h-11"
                    disabled={verifyMutation.isPending}
                    onClick={handleApprove}
                  >
                    {verifyMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    )}
                    <span>Setujui &amp; Terbitkan QR</span>
                  </Button>
                </>
              )
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={closeModal}
              >
                Tutup
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
