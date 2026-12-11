import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  FileImage,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EmptyState } from '@/components/shared/EmptyState';
import { ViolationEvidencePreview } from '@/components/shared/ViolationEvidencePreview';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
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
import { useAuth } from '@/hooks/useAuth';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, STORAGE_BUCKETS, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_INSIDEN_LABELS,
  STATUS_INSIDEN_LABELS,
  type JenisInsiden,
  type StatusInsiden,
} from '@/types/domain';

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EVIDENCE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

const VIOLATION_TYPES: Array<{ value: string; label: string }> = [
  { value: 'parkir_zona_terlarang', label: 'Parkir di Zona Terlarang' },
  { value: 'menghalangi_jalur_evakuasi', label: 'Menghalangi Jalur Evakuasi / Ambulans' },
  { value: 'parkir_ganda', label: 'Parkir Ganda / Melewati Garis Slot' },
  { value: 'pelanggaran_zona_ev', label: 'Non-EV Parkir di Zona Khusus EV' },
  { value: 'anti_ghost_mismatch', label: 'Indikasi Penukaran Tiket / Plat' },
  { value: 'lainnya', label: 'Pelanggaran Ketertiban Lainnya' },
];

export function formatViolationTypeLabel(jenis: string): string {
  return (
    VIOLATION_TYPES.find((item) => item.value === jenis)?.label ??
    jenis.replace(/_/g, ' ')
  );
}

interface ViolationRow {
  id_pelanggaran: string;
  id_kendaraan: string | null;
  id_transaksi: string | null;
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

interface IncidentRow {
  id_insiden: string;
  jenis: JenisInsiden;
  deskripsi: string;
  status: StatusInsiden;
  catatan: string | null;
  created_at: string;
  pelapor: {
    nama: string;
    username: string;
  } | null;
  transaksi: {
    kode_tiket: string;
    plat_masuk: string;
  } | null;
  kendaraan: {
    plat_nomor: string;
    merek: string;
  } | null;
}

const violationSchema = z.object({
  id_kendaraan: z.string(),
  id_transaksi: z.string(),
  jenis: z.string().min(2, 'Pilih jenis pelanggaran.'),
  lokasi: z.string().trim().min(3, 'Lokasi kejadian minimal 3 karakter.'),
  poin: z.coerce
    .number()
    .int('Poin harus bilangan bulat.')
    .min(1, 'Minimal 1 poin.')
    .max(100, 'Maksimal 100 poin.'),
  keterangan: z.string().trim().optional(),
});

type ViolationFormInput = z.input<typeof violationSchema>;
type ViolationFormValues = z.output<typeof violationSchema>;

export default function PetugasViolationsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id ?? '';

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(
    null,
  );
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const [previewEvidenceTarget, setPreviewEvidenceTarget] =
    useState<ViolationRow | null>(null);
  const [editIncidentTarget, setEditIncidentTarget] =
    useState<IncidentRow | null>(null);
  const [incidentStatus, setIncidentStatus] =
    useState<StatusInsiden>('diproses');
  const [incidentNote, setIncidentNote] = useState('');

  useEffect(() => {
    return () => {
      if (evidencePreviewUrl) {
        URL.revokeObjectURL(evidencePreviewUrl);
      }
    };
  }, [evidencePreviewUrl]);

  const vehiclesQuery = useQuery({
    queryKey: queryKeys.kendaraan.gateVehicles,
    enabled: isSupabaseConfigured,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('kendaraan')
        .select('id_kendaraan, plat_nomor, merek')
        .eq('status', 'disetujui')
        .order('plat_nomor', { ascending: true });

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const recentTxQuery = useQuery({
    queryKey: [...queryKeys.transaksi.active, 'for-violation'],
    enabled: isSupabaseConfigured,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transaksi_parkir')
        .select('id_transaksi, kode_tiket, plat_masuk, id_kendaraan, status')
        .order('waktu_masuk', { ascending: false })
        .limit(40);

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const violationsQuery = useQuery<ViolationRow[]>({
    queryKey: queryKeys.pelanggaran.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pelanggaran')
        .select(
          `
          id_pelanggaran,
          id_kendaraan,
          id_transaksi,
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
        .limit(50);

      if (error) throw new Error(error.message);
      return (data as unknown as ViolationRow[] | null) ?? [];
    },
  });

  const incidentsQuery = useQuery<IncidentRow[]>({
    queryKey: queryKeys.insiden.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('insiden')
        .select(
          `
          id_insiden,
          jenis,
          deskripsi,
          status,
          catatan,
          created_at,
          pelapor:pengguna!insiden_id_pelapor_fkey(nama, username),
          transaksi:transaksi_parkir(kode_tiket, plat_masuk),
          kendaraan(plat_nomor, merek)
        `,
        )
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw new Error(error.message);
      return (data as unknown as IncidentRow[] | null) ?? [];
    },
  });

  const form = useForm<ViolationFormInput, unknown, ViolationFormValues>({
    resolver: zodResolver(violationSchema),
    defaultValues: {
      id_kendaraan: 'none',
      id_transaksi: 'none',
      jenis: 'parkir_zona_terlarang',
      lokasi: '',
      poin: 15,
      keterangan: '',
    },
  });

  const handleEvidenceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    setEvidenceError(null);

    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
      setEvidencePreviewUrl(null);
    }

    if (!file) {
      setEvidenceFile(null);
      return;
    }

    if (!ALLOWED_EVIDENCE_MIME.includes(file.type)) {
      setEvidenceFile(null);
      setEvidenceError('Format foto bukti harus JPG, PNG, atau WEBP.');
      return;
    }

    if (file.size > MAX_EVIDENCE_BYTES) {
      setEvidenceFile(null);
      setEvidenceError('Ukuran foto bukti maksimal 5 MB.');
      return;
    }

    setEvidenceFile(file);
    setEvidencePreviewUrl(URL.createObjectURL(file));
  };

  const clearEvidence = () => {
    setEvidenceFile(null);
    setEvidenceError(null);
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
      setEvidencePreviewUrl(null);
    }
  };

  const createViolationMutation = useMutation({
    mutationFn: async (values: ViolationFormValues) => {
      if (!userId) throw new Error('Sesi petugas tidak ditemukan.');

      let uploadedPath: string | null = null;
      if (evidenceFile) {
        const ext = evidenceFile.name.split('.').pop()?.toLowerCase() ?? 'jpg';
        const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
          ? ext
          : 'jpg';
        uploadedPath = `${userId}/${Date.now()}-${crypto.randomUUID()}.${safeExt}`;

        const { error: uploadErr } = await supabase.storage
          .from(STORAGE_BUCKETS.VIOLATION_EVIDENCE)
          .upload(uploadedPath, evidenceFile, {
            contentType: evidenceFile.type,
            upsert: false,
          });

        if (uploadErr) {
          throw new Error(`Gagal mengunggah foto bukti: ${uploadErr.message}`);
        }
      }

      const { error: insertErr } = await supabase.from('pelanggaran').insert({
        id_kendaraan: values.id_kendaraan === 'none' ? null : values.id_kendaraan,
        id_transaksi: values.id_transaksi === 'none' ? null : values.id_transaksi,
        jenis: values.jenis,
        lokasi: values.lokasi.trim(),
        foto: uploadedPath,
        id_petugas: userId,
        poin: values.poin,
        keterangan: values.keterangan?.trim() || null,
      });

      if (insertErr) {
        if (uploadedPath) {
          try {
            await supabase.storage
              .from(STORAGE_BUCKETS.VIOLATION_EVIDENCE)
              .remove([uploadedPath]);
          } catch {
            // Abaikan bila role petugas tidak memiliki izin DELETE storage
          }
        }
        throw new Error(insertErr.message);
      }
    },
    onSuccess: () => {
      toast.success('Pelanggaran parkir berhasil dicatat.');
      setCreateModalOpen(false);
      form.reset({
        id_kendaraan: 'none',
        id_transaksi: 'none',
        jenis: 'parkir_zona_terlarang',
        lokasi: '',
        poin: 15,
        keterangan: '',
      });
      clearEvidence();
      void qc.invalidateQueries({ queryKey: queryKeys.pelanggaran.all });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mencatat pelanggaran.',
      );
    },
  });

  const updateIncidentMutation = useMutation({
    mutationFn: async (params: {
      idInsiden: string;
      status: StatusInsiden;
      catatan: string;
    }) => {
      const { error } = await supabase
        .from('insiden')
        .update({
          status: params.status,
          catatan: params.catatan.trim() || null,
        })
        .eq('id_insiden', params.idInsiden);

      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success('Status insiden berhasil diperbarui.');
      setEditIncidentTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.insiden.all });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memperbarui insiden.',
      );
    },
  });

  const violations = violationsQuery.data ?? [];
  const incidents = incidentsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Pelanggaran &amp; Insiden
          </h1>
          <p className="text-sm text-muted-foreground">
            Daftar pelanggaran ketertiban parkir dan tindak lanjut insiden
            gerbang.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Muat ulang data pelanggaran dan insiden"
            disabled={violationsQuery.isFetching || incidentsQuery.isFetching}
            onClick={() => {
              void violationsQuery.refetch();
              void incidentsQuery.refetch();
            }}
            className="size-11 shrink-0"
          >
            <RefreshCw
              className={cn(
                'size-4',
                (violationsQuery.isFetching || incidentsQuery.isFetching) &&
                  'animate-spin',
              )}
              aria-hidden="true"
            />
          </Button>
          <Button
            type="button"
            onClick={() => {
              clearEvidence();
              setCreateModalOpen(true);
            }}
            className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Catat Pelanggaran</span>
          </Button>
        </div>
      </div>

      {/* Daftar Pelanggaran & Insiden (Fokus Utama) */}
      <Tabs defaultValue="pelanggaran">
        <TabsList>
          <TabsTrigger value="pelanggaran" className="min-h-10">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <span className="tabular-nums">
              Daftar Pelanggaran ({violations.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="insiden" className="min-h-10">
            <ShieldAlert className="size-4" aria-hidden="true" />
            <span className="tabular-nums">
              Insiden &amp; Anomali ({incidents.length})
            </span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PELANGGARAN */}
        <TabsContent value="pelanggaran">
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {violationsQuery.isError ? (
                <div className="p-4">
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    <AlertDescription>
                      {violationsQuery.error instanceof Error
                        ? violationsQuery.error.message
                        : 'Gagal memuat daftar pelanggaran.'}
                    </AlertDescription>
                  </Alert>
                </div>
              ) : violationsQuery.isLoading ? (
                <div className="space-y-2.5 p-4">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : violations.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={AlertTriangle}
                    title="Belum Ada Data Pelanggaran"
                    description="Pelanggaran yang dicatat petugas atau deteksi Anti-Ghost Ticket akan muncul di sini."
                  />
                </div>
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Waktu</TableHead>
                          <TableHead>Plat / Tiket</TableHead>
                          <TableHead>Jenis &amp; Lokasi</TableHead>
                          <TableHead>Poin</TableHead>
                          <TableHead className="text-right">Bukti</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {violations.map((v) => (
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
                                {v.transaksi?.kode_tiket ?? 'Tanpa tiket'}
                              </p>
                            </TableCell>
                            <TableCell className="text-xs">
                              <p className="font-semibold text-foreground">
                                {formatViolationTypeLabel(v.jenis)}
                              </p>
                              <p className="text-muted-foreground">
                                {v.lokasi}
                              </p>
                              {v.keterangan && (
                                <p className="mt-0.5 text-muted-foreground">
                                  {v.keterangan}
                                </p>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant="destructive" className="tabular-nums">
                                +{v.poin} poin
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              {v.foto ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setPreviewEvidenceTarget(v)}
                                  className="min-h-9"
                                >
                                  <FileImage
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                  <span>Lihat Bukti</span>
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  Tanpa foto
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="divide-y divide-border md:hidden">
                    {violations.map((v) => (
                      <div
                        key={v.id_pelanggaran}
                        className="space-y-2 p-4 text-xs"
                      >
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
                        {v.keterangan && (
                          <p className="text-foreground">{v.keterangan}</p>
                        )}
                        {v.foto && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewEvidenceTarget(v)}
                            className="min-h-10 w-full"
                          >
                            <FileImage className="size-4" aria-hidden="true" />
                            <span>Lihat Bukti Foto</span>
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: INSIDEN */}
        <TabsContent value="insiden">
          <Card>
            <CardContent className="p-4">
              {incidentsQuery.isError ? (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertDescription>
                    {incidentsQuery.error instanceof Error
                      ? incidentsQuery.error.message
                      : 'Gagal memuat data insiden.'}
                  </AlertDescription>
                </Alert>
              ) : incidentsQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : incidents.length === 0 ? (
                <EmptyState
                  icon={ShieldAlert}
                  title="Belum Ada Insiden Tercatat"
                  description="Insiden darurat dan anomali Anti-Ghost Ticket akan muncul di sini."
                />
              ) : (
                <ul className="divide-y divide-border">
                  {incidents.map((inc) => (
                    <li
                      key={inc.id_insiden}
                      className="space-y-2 py-3.5 text-xs first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-primary">
                            {JENIS_INSIDEN_LABELS[inc.jenis]}
                          </p>
                          <p className="text-muted-foreground tabular-nums">
                            {inc.transaksi?.kode_tiket ?? 'Non-tiket'} ·{' '}
                            {inc.transaksi?.plat_masuk ??
                              inc.kendaraan?.plat_nomor ??
                              '-'}{' '}
                            · {formatTanggalWIB(inc.created_at)}
                          </p>
                        </div>
                        <Badge
                          variant={
                            inc.status === 'selesai'
                              ? 'success'
                              : inc.status === 'diproses'
                                ? 'warning'
                                : 'destructive'
                          }
                        >
                          {STATUS_INSIDEN_LABELS[inc.status]}
                        </Badge>
                      </div>

                      <p className="text-foreground">{inc.deskripsi}</p>
                      {inc.catatan && (
                        <p className="rounded bg-muted/50 px-2.5 py-1.5 text-muted-foreground">
                          Catatan: {inc.catatan}
                        </p>
                      )}

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditIncidentTarget(inc);
                            setIncidentStatus(inc.status);
                            setIncidentNote(inc.catatan ?? '');
                          }}
                          className="min-h-9"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          <span>Perbarui Status</span>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modal Catat Pelanggaran Baru */}
      <Dialog
        open={createModalOpen}
        onOpenChange={(open) => {
          setCreateModalOpen(open);
          if (!open) clearEvidence();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Catat Pelanggaran Baru</DialogTitle>
            <DialogDescription>
              Foto bukti disimpan privat di bucket violation-evidence.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={form.handleSubmit((values) => {
              createViolationMutation.mutate(values);
            })}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="viol-tx">
                Kaitkan Transaksi Parkir (Opsional)
              </Label>
              <Controller
                control={form.control}
                name="id_transaksi"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(val) => {
                      field.onChange(val);
                      const tx = (recentTxQuery.data ?? []).find(
                        (t) => t.id_transaksi === val,
                      );
                      if (tx?.id_kendaraan) {
                        form.setValue('id_kendaraan', tx.id_kendaraan);
                      }
                    }}
                  >
                    <SelectTrigger id="viol-tx" className="h-11">
                      <SelectValue placeholder="Pilih transaksi (opsional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        Tidak dikaitkan ke transaksi tertentu
                      </SelectItem>
                      {(recentTxQuery.data ?? []).map((tx) => (
                        <SelectItem
                          key={tx.id_transaksi}
                          value={tx.id_transaksi}
                        >
                          {tx.kode_tiket} · {tx.plat_masuk} ({tx.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viol-veh">
                Kendaraan Civitas Terdaftar (Opsional)
              </Label>
              <Controller
                control={form.control}
                name="id_kendaraan"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="viol-veh" className="h-11">
                      <SelectValue placeholder="Pilih kendaraan terdaftar" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        Bukan kendaraan terdaftar / tulis plat di keterangan
                      </SelectItem>
                      {(vehiclesQuery.data ?? []).map((veh) => (
                        <SelectItem
                          key={veh.id_kendaraan}
                          value={veh.id_kendaraan}
                        >
                          {veh.plat_nomor} · {veh.merek}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viol-jenis">Jenis Pelanggaran</Label>
              <Controller
                control={form.control}
                name="jenis"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="viol-jenis" className="h-11">
                      <SelectValue placeholder="Pilih jenis pelanggaran" />
                    </SelectTrigger>
                    <SelectContent>
                      {VIOLATION_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="viol-lokasi">Lokasi Kejadian</Label>
                <Input
                  id="viol-lokasi"
                  type="text"
                  placeholder="Contoh: Jalur Evakuasi Gedung Utama"
                  className="h-11"
                  {...form.register('lokasi')}
                />
                {form.formState.errors.lokasi && (
                  <p className="text-xs font-medium text-destructive">
                    {form.formState.errors.lokasi.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="viol-poin">Poin</Label>
                <Input
                  id="viol-poin"
                  type="number"
                  min={1}
                  max={100}
                  className="h-11 tabular-nums"
                  {...form.register('poin')}
                />
                {form.formState.errors.poin && (
                  <p className="text-xs font-medium text-destructive">
                    {form.formState.errors.poin.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viol-ket">Keterangan / Plat Manual</Label>
              <Textarea
                id="viol-ket"
                placeholder="Catatan kronologi atau nomor plat kendaraan tamu..."
                {...form.register('keterangan')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="viol-foto">
                Foto Bukti Pelanggaran (Opsional, Maks. 5 MB)
              </Label>
              <label
                htmlFor="viol-foto"
                className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input bg-muted/30 p-3 text-center text-xs transition-colors hover:bg-muted/60"
              >
                <Upload className="size-4 text-campus-blue" aria-hidden="true" />
                <span className="font-medium text-foreground">
                  {evidenceFile
                    ? evidenceFile.name
                    : 'Unggah Foto Bukti (JPG, PNG, WEBP)'}
                </span>
                <input
                  id="viol-foto"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleEvidenceChange}
                />
              </label>
              {evidenceError && (
                <p className="text-xs font-medium text-destructive">
                  {evidenceError}
                </p>
              )}
              {evidencePreviewUrl && (
                <div className="space-y-2">
                  <div className="overflow-hidden rounded-lg border border-border bg-slate-100">
                    <img
                      src={evidencePreviewUrl}
                      alt="Pratinjau foto bukti pelanggaran"
                      width={640}
                      height={360}
                      className="aspect-[16/9] w-full object-contain"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearEvidence}
                    className="min-h-9 text-destructive hover:bg-red-50 hover:text-destructive"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span>Hapus Foto</span>
                  </Button>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={createViolationMutation.isPending}
                onClick={() => setCreateModalOpen(false)}
                className="min-h-11"
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="navy"
                disabled={createViolationMutation.isPending}
                className="min-h-11"
              >
                {createViolationMutation.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Simpan Pelanggaran</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Foto Bukti Pelanggaran (Signed URL) */}
      <Dialog
        open={Boolean(previewEvidenceTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewEvidenceTarget(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Bukti Pelanggaran</DialogTitle>
            <DialogDescription>
              {previewEvidenceTarget
                ? `${formatViolationTypeLabel(previewEvidenceTarget.jenis)} di ${previewEvidenceTarget.lokasi}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <ViolationEvidencePreview filePath={previewEvidenceTarget?.foto} />
        </DialogContent>
      </Dialog>

      {/* Modal Update Status Insiden */}
      <Dialog
        open={Boolean(editIncidentTarget)}
        onOpenChange={(open) => {
          if (!open) setEditIncidentTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Perbarui Status Insiden</DialogTitle>
            <DialogDescription>
              {editIncidentTarget
                ? JENIS_INSIDEN_LABELS[editIncidentTarget.jenis]
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inc-status">Status Penanganan</Label>
              <Select
                value={incidentStatus}
                onValueChange={(v) => setIncidentStatus(v as StatusInsiden)}
              >
                <SelectTrigger id="inc-status" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="terbuka">Terbuka</SelectItem>
                  <SelectItem value="diproses">Diproses</SelectItem>
                  <SelectItem value="selesai">Selesai</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inc-note">Catatan Petugas</Label>
              <Textarea
                id="inc-note"
                value={incidentNote}
                onChange={(e) => setIncidentNote(e.target.value)}
                placeholder="Tambahkan catatan tindak lanjut..."
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditIncidentTarget(null)}
              className="min-h-11"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="navy"
              disabled={updateIncidentMutation.isPending}
              onClick={() => {
                if (editIncidentTarget) {
                  updateIncidentMutation.mutate({
                    idInsiden: editIncidentTarget.id_insiden,
                    status: incidentStatus,
                    catatan: incidentNote,
                  });
                }
              }}
              className="min-h-11"
            >
              {updateIncidentMutation.isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span>Simpan Status</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
