import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  FileImage,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { ViolationEvidencePreview } from '@/components/shared/ViolationEvidencePreview';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatViolationTypeLabel } from '@/features/petugas/PetugasViolationsPage';
import { useAuth } from '@/hooks/useAuth';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_SANKSI_LABELS,
  STATUS_SANKSI_LABELS,
  type JenisSanksi,
  type StatusSanksi,
} from '@/types/domain';

interface AdminViolationRow {
  id_pelanggaran: string;
  id_kendaraan: string | null;
  jenis: string;
  lokasi: string;
  foto: string | null;
  waktu: string;
  poin: number;
  keterangan: string | null;
  kendaraan: {
    plat_nomor: string;
    merek: string;
  } | null;
  transaksi: {
    kode_tiket: string;
    plat_masuk: string;
  } | null;
  petugas: {
    nama: string;
    username: string;
  } | null;
}

interface AdminSanctionRow {
  id_sanksi: string;
  id_kendaraan: string;
  jenis: JenisSanksi;
  mulai: string;
  berakhir: string | null;
  status: StatusSanksi;
  alasan: string;
  created_at: string;
  kendaraan: {
    plat_nomor: string;
    merek: string;
    pemilik: {
      nama: string;
      username: string;
    } | null;
  } | null;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const sanctionSchema = z
  .object({
    id_kendaraan: z.string().min(1, 'Pilih kendaraan yang dikenai sanksi.'),
    jenis: z.enum(['peringatan', 'denda', 'blokir']),
    mulai: z.string().min(1, 'Tanggal mulai wajib diisi.'),
    berakhir: z.string().optional(),
    alasan: z.string().trim().min(5, 'Alasan sanksi minimal 5 karakter.'),
  })
  .refine(
    (vals) => {
      if (!vals.berakhir) return true;
      return new Date(vals.berakhir).getTime() >= new Date(vals.mulai).getTime();
    },
    {
      message: 'Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.',
      path: ['berakhir'],
    },
  );

type SanctionFormValues = z.infer<typeof sanctionSchema>;

export default function AdminSanctionsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [sanctionStatusFilter, setSanctionStatusFilter] = useState<
    'semua' | StatusSanksi
  >('semua');
  const [evidenceTarget, setEvidenceTarget] =
    useState<AdminViolationRow | null>(null);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    sanction: AdminSanctionRow;
    nextStatus: 'selesai' | 'dicabut';
  } | null>(null);

  const vehiclesQuery = useQuery({
    queryKey: [...queryKeys.kendaraan.all, 'for-sanctions'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('kendaraan')
        .select('id_kendaraan, plat_nomor, merek, status')
        .order('plat_nomor', { ascending: true });

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const violationsQuery = useQuery<AdminViolationRow[]>({
    queryKey: queryKeys.pelanggaran.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pelanggaran')
        .select(
          `
          id_pelanggaran,
          id_kendaraan,
          jenis,
          lokasi,
          foto,
          waktu,
          poin,
          keterangan,
          kendaraan(plat_nomor, merek),
          transaksi:transaksi_parkir(kode_tiket, plat_masuk),
          petugas:pengguna!pelanggaran_id_petugas_fkey(nama, username)
        `,
        )
        .order('waktu', { ascending: false })
        .limit(100);

      if (error) throw new Error(error.message);
      return (data as unknown as AdminViolationRow[] | null) ?? [];
    },
  });

  const sanctionsQuery = useQuery<AdminSanctionRow[]>({
    queryKey: queryKeys.sanksi.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sanksi')
        .select(
          `
          id_sanksi,
          id_kendaraan,
          jenis,
          mulai,
          berakhir,
          status,
          alasan,
          created_at,
          kendaraan(
            plat_nomor,
            merek,
            pemilik:pengguna!kendaraan_id_pemilik_fkey(nama, username)
          )
        `,
        )
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw new Error(error.message);
      return (data as unknown as AdminSanctionRow[] | null) ?? [];
    },
  });

  const form = useForm<SanctionFormValues>({
    resolver: zodResolver(sanctionSchema),
    defaultValues: {
      id_kendaraan: '',
      jenis: 'peringatan',
      mulai: toLocalDateTimeInput(new Date()),
      berakhir: '',
      alasan: '',
    },
  });

  const openIssueModal = (prefillVehicleId?: string | null) => {
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    form.reset({
      id_kendaraan: prefillVehicleId ?? '',
      jenis: 'peringatan',
      mulai: toLocalDateTimeInput(now),
      berakhir: toLocalDateTimeInput(weekLater),
      alasan: '',
    });
    setIssueModalOpen(true);
  };

  const issueSanctionMutation = useMutation({
    mutationFn: async (values: SanctionFormValues) => {
      const { error } = await supabase.from('sanksi').insert({
        id_kendaraan: values.id_kendaraan,
        jenis: values.jenis,
        mulai: new Date(values.mulai).toISOString(),
        berakhir: values.berakhir
          ? new Date(values.berakhir).toISOString()
          : null,
        status: 'aktif',
        alasan: values.alasan.trim(),
        diterbitkan_oleh: user?.id ?? null,
      });

      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success('Sanksi kendaraan berhasil diterbitkan.');
      setIssueModalOpen(false);
      void qc.invalidateQueries({ queryKey: queryKeys.sanksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.gateVehicles });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menerbitkan sanksi.',
      );
    },
  });

  const updateSanctionMutation = useMutation({
    mutationFn: async (params: {
      idSanksi: string;
      nextStatus: 'selesai' | 'dicabut';
    }) => {
      const { error } = await supabase
        .from('sanksi')
        .update({ status: params.nextStatus })
        .eq('id_sanksi', params.idSanksi);

      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success('Status sanksi berhasil diperbarui.');
      setStatusConfirmTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.sanksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.gateVehicles });
    },
    onError: (err) => {
      setStatusConfirmTarget(null);
      toast.error(
        err instanceof Error ? err.message : 'Gagal memperbarui status sanksi.',
      );
    },
  });

  const violations = violationsQuery.data ?? [];
  const sanctions = sanctionsQuery.data ?? [];

  const filteredViolations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return violations;
    return violations.filter(
      (v) =>
        (v.kendaraan?.plat_nomor ?? v.transaksi?.plat_masuk ?? '')
          .toLowerCase()
          .includes(q) ||
        v.lokasi.toLowerCase().includes(q) ||
        v.jenis.toLowerCase().includes(q),
    );
  }, [searchTerm, violations]);

  const filteredSanctions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sanctions.filter((s) => {
      if (sanctionStatusFilter !== 'semua' && s.status !== sanctionStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (s.kendaraan?.plat_nomor ?? '').toLowerCase().includes(q) ||
        (s.kendaraan?.pemilik?.nama ?? '').toLowerCase().includes(q) ||
        (s.kendaraan?.pemilik?.username ?? '').toLowerCase().includes(q) ||
        s.alasan.toLowerCase().includes(q)
      );
    });
  }, [sanctionStatusFilter, sanctions, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Pelanggaran &amp; Sanksi
          </h1>
          <p className="text-sm text-muted-foreground">
            Tinjau bukti pelanggaran dan kelola sanksi kendaraan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Muat ulang pelanggaran dan sanksi"
            disabled={violationsQuery.isFetching || sanctionsQuery.isFetching}
            onClick={() => {
              void violationsQuery.refetch();
              void sanctionsQuery.refetch();
            }}
            className="size-11 shrink-0"
          >
            <RefreshCw
              className={cn(
                'size-4',
                (violationsQuery.isFetching || sanctionsQuery.isFetching) &&
                  'animate-spin',
              )}
              aria-hidden="true"
            />
          </Button>
          <Button
            type="button"
            onClick={() => openIssueModal(null)}
            className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Terbitkan Sanksi</span>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="pelanggaran">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="pelanggaran" className="min-h-10">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <span className="tabular-nums">
                Daftar Pelanggaran ({filteredViolations.length})
              </span>
            </TabsTrigger>
            <TabsTrigger value="sanksi" className="min-h-10">
              <ShieldBan className="size-4" aria-hidden="true" />
              <span className="tabular-nums">
                Manajemen Sanksi (
                {sanctions.filter((s) => s.status === 'aktif').length} aktif)
              </span>
            </TabsTrigger>
          </TabsList>

          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Cari plat nomor, pemilik, atau lokasi"
              placeholder="Cari plat, pemilik, atau lokasi..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 pl-9"
            />
          </div>
        </div>

        {/* TAB 1: PELANGGARAN */}
        <TabsContent value="pelanggaran">
          {violationsQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>
                {violationsQuery.error instanceof Error
                  ? violationsQuery.error.message
                  : 'Gagal memuat data pelanggaran.'}
              </AlertDescription>
            </Alert>
          ) : violationsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : filteredViolations.length === 0 ? (
            <EmptyState
              icon={AlertTriangle}
              title="Tidak Ada Data Pelanggaran"
              description="Belum ada catatan pelanggaran parkir yang sesuai filter."
            />
          ) : (
            <>
              <Card className="hidden overflow-hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Waktu</TableHead>
                      <TableHead>Plat &amp; Tiket</TableHead>
                      <TableHead>Jenis &amp; Lokasi</TableHead>
                      <TableHead>Petugas</TableHead>
                      <TableHead>Poin</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredViolations.map((v) => (
                      <TableRow key={v.id_pelanggaran}>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {formatTanggalWIB(v.waktu)}
                        </TableCell>
                        <TableCell>
                          <p className="font-heading font-bold text-primary tabular-nums">
                            {v.kendaraan?.plat_nomor ??
                              v.transaksi?.plat_masuk ??
                              '-'}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {v.transaksi?.kode_tiket ?? 'Non-tiket'}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-semibold text-foreground">
                            {formatViolationTypeLabel(v.jenis)}
                          </p>
                          <p className="text-muted-foreground">{v.lokasi}</p>
                        </TableCell>
                        <TableCell className="text-xs">
                          {v.petugas?.nama ?? '-'}
                        </TableCell>
                        <TableCell>
                          <Badge variant="destructive" className="tabular-nums">
                            +{v.poin}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {v.foto && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEvidenceTarget(v)}
                                className="min-h-9"
                              >
                                <FileImage
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Bukti</span>
                              </Button>
                            )}
                            {v.id_kendaraan && (
                              <Button
                                type="button"
                                variant="navy"
                                size="sm"
                                onClick={() => openIssueModal(v.id_kendaraan)}
                                className="min-h-9"
                              >
                                <span>Beri Sanksi</span>
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>

              <div className="space-y-3 md:hidden">
                {filteredViolations.map((v) => (
                  <Card key={v.id_pelanggaran}>
                    <CardContent className="space-y-2.5 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-heading text-sm font-bold text-primary tabular-nums">
                            {v.kendaraan?.plat_nomor ??
                              v.transaksi?.plat_masuk ??
                              '-'}
                          </p>
                          <p className="font-semibold text-foreground">
                            {formatViolationTypeLabel(v.jenis)}
                          </p>
                        </div>
                        <Badge variant="destructive" className="tabular-nums">
                          +{v.poin} poin
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        {v.lokasi} · {formatTanggalWIB(v.waktu)}
                      </p>
                      <div className="flex gap-2">
                        {v.foto && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setEvidenceTarget(v)}
                            className="min-h-10 flex-1"
                          >
                            Lihat Bukti
                          </Button>
                        )}
                        {v.id_kendaraan && (
                          <Button
                            type="button"
                            variant="navy"
                            size="sm"
                            onClick={() => openIssueModal(v.id_kendaraan)}
                            className="min-h-10 flex-1"
                          >
                            Terbitkan Sanksi
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 2: SANKSI */}
        <TabsContent value="sanksi" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['semua', 'aktif', 'selesai', 'dicabut'] as const).map((st) => (
              <Button
                key={st}
                type="button"
                variant={sanctionStatusFilter === st ? 'navy' : 'outline'}
                size="sm"
                onClick={() => setSanctionStatusFilter(st)}
                className="min-h-10"
              >
                {st === 'semua' ? 'Semua Status' : STATUS_SANKSI_LABELS[st]}
              </Button>
            ))}
          </div>

          {sanctionsQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>
                {sanctionsQuery.error instanceof Error
                  ? sanctionsQuery.error.message
                  : 'Gagal memuat daftar sanksi.'}
              </AlertDescription>
            </Alert>
          ) : sanctionsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : filteredSanctions.length === 0 ? (
            <EmptyState
              icon={ShieldBan}
              title="Tidak Ada Data Sanksi"
              description="Belum ada sanksi pada filter status ini."
            />
          ) : (
            <>
              <Card className="hidden overflow-hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kendaraan &amp; Pemilik</TableHead>
                      <TableHead>Jenis Sanksi</TableHead>
                      <TableHead>Masa Berlaku</TableHead>
                      <TableHead>Alasan</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSanctions.map((s) => (
                      <TableRow key={s.id_sanksi}>
                        <TableCell>
                          <p className="font-heading font-bold text-primary tabular-nums">
                            {s.kendaraan?.plat_nomor ?? '-'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {s.kendaraan?.pemilik?.nama ?? '-'} (
                            {s.kendaraan?.pemilik?.username ?? '-'})
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              s.jenis === 'blokir'
                                ? 'destructive'
                                : s.jenis === 'denda'
                                  ? 'warning'
                                  : 'secondary'
                            }
                          >
                            {JENIS_SANKSI_LABELS[s.jenis]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          <p>Mulai: {formatTanggalWIB(s.mulai)}</p>
                          <p>
                            Akhir:{' '}
                            {s.berakhir
                              ? formatTanggalWIB(s.berakhir)
                              : 'Tanpa batas'}
                          </p>
                        </TableCell>
                        <TableCell className="max-w-xs text-xs">
                          {s.alasan}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              s.status === 'aktif'
                                ? 'destructive'
                                : s.status === 'selesai'
                                  ? 'success'
                                  : 'secondary'
                            }
                          >
                            {STATUS_SANKSI_LABELS[s.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {s.status === 'aktif' && (
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setStatusConfirmTarget({
                                    sanction: s,
                                    nextStatus: 'selesai',
                                  })
                                }
                                className="min-h-9"
                              >
                                <CheckCircle2
                                  className="size-3.5 text-success"
                                  aria-hidden="true"
                                />
                                <span>Selesai</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setStatusConfirmTarget({
                                    sanction: s,
                                    nextStatus: 'dicabut',
                                  })
                                }
                                className="min-h-9 text-destructive hover:bg-red-50 hover:text-destructive"
                              >
                                <Ban className="size-3.5" aria-hidden="true" />
                                <span>Cabut</span>
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>

              <div className="space-y-3 md:hidden">
                {filteredSanctions.map((s) => (
                  <Card key={s.id_sanksi}>
                    <CardContent className="space-y-2.5 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-heading text-sm font-bold text-primary tabular-nums">
                            {s.kendaraan?.plat_nomor ?? '-'}
                          </p>
                          <p className="text-muted-foreground">
                            {s.kendaraan?.pemilik?.nama ?? '-'}
                          </p>
                        </div>
                        <Badge
                          variant={
                            s.status === 'aktif' ? 'destructive' : 'secondary'
                          }
                        >
                          {JENIS_SANKSI_LABELS[s.jenis]} ·{' '}
                          {STATUS_SANKSI_LABELS[s.status]}
                        </Badge>
                      </div>
                      <p className="text-foreground">{s.alasan}</p>
                      <p className="text-muted-foreground tabular-nums">
                        Mulai: {formatTanggalWIB(s.mulai)}
                      </p>
                      {s.status === 'aktif' && (
                        <div className="flex gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setStatusConfirmTarget({
                                sanction: s,
                                nextStatus: 'selesai',
                              })
                            }
                            className="min-h-10 flex-1"
                          >
                            Selesai
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() =>
                              setStatusConfirmTarget({
                                sanction: s,
                                nextStatus: 'dicabut',
                              })
                            }
                            className="min-h-10 flex-1"
                          >
                            Cabut Sanksi
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Modal Foto Bukti Pelanggaran */}
      <Dialog
        open={Boolean(evidenceTarget)}
        onOpenChange={(open) => {
          if (!open) setEvidenceTarget(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Bukti Pelanggaran</DialogTitle>
            <DialogDescription>
              {evidenceTarget
                ? `${formatViolationTypeLabel(evidenceTarget.jenis)} di ${evidenceTarget.lokasi}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <ViolationEvidencePreview filePath={evidenceTarget?.foto} />
        </DialogContent>
      </Dialog>

      {/* Modal Terbitkan Sanksi Baru */}
      <Dialog open={issueModalOpen} onOpenChange={setIssueModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Terbitkan Sanksi Kendaraan</DialogTitle>
            <DialogDescription>
              Sanksi berjenis Blokir Akses yang masih aktif otomatis menahan
              kendaraan saat masuk gerbang ANPR.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={form.handleSubmit((values) => {
              issueSanctionMutation.mutate(values);
            })}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="sanksi-veh">Kendaraan</Label>
              <Controller
                control={form.control}
                name="id_kendaraan"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="sanksi-veh" className="h-11">
                      <SelectValue placeholder="Pilih kendaraan..." />
                    </SelectTrigger>
                    <SelectContent>
                      {(vehiclesQuery.data ?? []).map((veh) => (
                        <SelectItem
                          key={veh.id_kendaraan}
                          value={veh.id_kendaraan}
                        >
                          {veh.plat_nomor} · {veh.merek} ({veh.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.id_kendaraan && (
                <p className="text-xs font-medium text-destructive">
                  {form.formState.errors.id_kendaraan.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sanksi-jenis">Jenis Sanksi</Label>
              <Controller
                control={form.control}
                name="jenis"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="sanksi-jenis" className="h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="peringatan">Peringatan</SelectItem>
                      <SelectItem value="denda">Denda Administrasi</SelectItem>
                      <SelectItem value="blokir">
                        Blokir Akses Masuk Gerbang
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sanksi-mulai">Mulai Berlaku</Label>
                <Input
                  id="sanksi-mulai"
                  type="datetime-local"
                  className="h-11 tabular-nums"
                  {...form.register('mulai')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sanksi-berakhir">Berakhir (Opsional)</Label>
                <Input
                  id="sanksi-berakhir"
                  type="datetime-local"
                  className="h-11 tabular-nums"
                  {...form.register('berakhir')}
                />
                {form.formState.errors.berakhir && (
                  <p className="text-xs font-medium text-destructive">
                    {form.formState.errors.berakhir.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sanksi-alasan">Alasan Penerbitan Sanksi</Label>
              <Textarea
                id="sanksi-alasan"
                placeholder="Contoh: Akumulasi pelanggaran parkir jalur evakuasi."
                {...form.register('alasan')}
              />
              {form.formState.errors.alasan && (
                <p className="text-xs font-medium text-destructive">
                  {form.formState.errors.alasan.message}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIssueModalOpen(false)}
                className="min-h-11"
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={issueSanctionMutation.isPending}
                className="min-h-11"
              >
                {issueSanctionMutation.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Terbitkan Sanksi</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Cabut / Selesaikan Sanksi */}
      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusConfirmTarget(null);
        }}
        title={
          statusConfirmTarget?.nextStatus === 'dicabut'
            ? 'Cabut Sanksi Aktif?'
            : 'Tandai Sanksi Selesai?'
        }
        description={
          statusConfirmTarget
            ? `Sanksi ${JENIS_SANKSI_LABELS[statusConfirmTarget.sanction.jenis]} untuk ${statusConfirmTarget.sanction.kendaraan?.plat_nomor ?? '-'} akan diubah menjadi ${statusConfirmTarget.nextStatus}.`
            : ''
        }
        confirmLabel="Ya, Perbarui"
        variant={
          statusConfirmTarget?.nextStatus === 'dicabut'
            ? 'destructive'
            : 'default'
        }
        isLoading={updateSanctionMutation.isPending}
        onConfirm={() => {
          if (statusConfirmTarget) {
            updateSanctionMutation.mutate({
              idSanksi: statusConfirmTarget.sanction.id_sanksi,
              nextStatus: statusConfirmTarget.nextStatus,
            });
          }
        }}
      />
    </div>
  );
}
