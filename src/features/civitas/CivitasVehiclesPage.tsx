import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Car,
  FileImage,
  Info,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { StnkImagePreview } from '@/components/shared/StnkImagePreview';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import {
  formatTanggalWIB,
  isValidPlatIndonesia,
  normalizePlatNomor,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, STORAGE_BUCKETS, supabase } from '@/lib/supabase';
import {
  JENIS_KENDARAAN_LABELS,
  type JenisKendaraan,
  type Kendaraan,
} from '@/types/domain';

const MAX_STNK_BYTES = 5 * 1024 * 1024;
const ALLOWED_STNK_MIME = ['image/jpeg', 'image/png', 'image/webp'];

const vehicleSchema = z.object({
  plat_nomor: z
    .string()
    .trim()
    .refine(isValidPlatIndonesia, 'Format plat nomor Indonesia tidak valid (contoh: B 1234 UEU).'),
  jenis: z.enum(['motor', 'mobil', 'motor_listrik', 'mobil_listrik']),
  merek: z.string().trim().min(2, 'Merek dan tipe kendaraan minimal 2 karakter.'),
  warna: z.string().trim().min(2, 'Warna kendaraan wajib diisi.'),
});

type VehicleFormValues = z.infer<typeof vehicleSchema>;

export default function CivitasVehiclesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { settings } = useSystemSettings();
  const userId = user?.id ?? '';

  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [stnkFile, setStnkFile] = useState<File | null>(null);
  const [stnkPreviewUrl, setStnkPreviewUrl] = useState<string | null>(null);
  const [stnkFileError, setStnkFileError] = useState<string | null>(null);

  const [previewVehicle, setPreviewVehicle] = useState<Kendaraan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Kendaraan | null>(null);

  useEffect(() => {
    return () => {
      if (stnkPreviewUrl) {
        URL.revokeObjectURL(stnkPreviewUrl);
      }
    };
  }, [stnkPreviewUrl]);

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

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      plat_nomor: '',
      jenis: 'motor',
      merek: '',
      warna: '',
    },
  });

  const resetRegistrationModal = () => {
    reset();
    setStnkFile(null);
    setStnkFileError(null);
    if (stnkPreviewUrl) {
      URL.revokeObjectURL(stnkPreviewUrl);
      setStnkPreviewUrl(null);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setStnkFileError(null);

    if (stnkPreviewUrl) {
      URL.revokeObjectURL(stnkPreviewUrl);
      setStnkPreviewUrl(null);
    }

    if (!file) {
      setStnkFile(null);
      return;
    }

    if (!ALLOWED_STNK_MIME.includes(file.type)) {
      setStnkFile(null);
      setStnkFileError('Format file harus JPG, PNG, atau WEBP.');
      return;
    }

    if (file.size > MAX_STNK_BYTES) {
      setStnkFile(null);
      setStnkFileError('Ukuran foto STNK maksimal 5 MB.');
      return;
    }

    setStnkFile(file);
    setStnkPreviewUrl(URL.createObjectURL(file));
  };

  const registerMutation = useMutation({
    mutationFn: async (values: VehicleFormValues) => {
      if (!userId) throw new Error('Sesi pengguna tidak ditemukan.');
      if (!stnkFile) {
        throw new Error('Foto STNK wajib diunggah sebelum mengirim pengajuan.');
      }

      const ext = stnkFile.name.split('.').pop()?.toLowerCase() ?? 'jpg';
      const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
      const storagePath = `${userId}/${Date.now()}-${crypto.randomUUID()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKETS.STNK_DOCUMENTS)
        .upload(storagePath, stnkFile, {
          contentType: stnkFile.type,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Gagal mengunggah foto STNK: ${uploadError.message}`);
      }

      const normalizedPlat = normalizePlatNomor(values.plat_nomor);

      const { error: insertError } = await supabase.from('kendaraan').insert({
        id_pemilik: userId,
        plat_nomor: normalizedPlat,
        jenis: values.jenis as JenisKendaraan,
        merek: values.merek.trim(),
        warna: values.warna.trim(),
        foto_stnk: storagePath,
        status: 'menunggu',
      });

      if (insertError) {
        // Bersihkan berkas STNK jika insert DB ditolak (mis. plat ganda atau melebihi batas)
        await supabase.storage
          .from(STORAGE_BUCKETS.STNK_DOCUMENTS)
          .remove([storagePath]);
        throw new Error(insertError.message);
      }
    },
    onSuccess: () => {
      toast.success('Pengajuan kendaraan berhasil dikirim dan menunggu verifikasi Admin.');
      setRegisterModalOpen(false);
      resetRegistrationModal();
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.mine(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.all });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.pending });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal mendaftarkan kendaraan.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (vehicle: Kendaraan) => {
      const { error } = await supabase
        .from('kendaraan')
        .delete()
        .eq('id_kendaraan', vehicle.id_kendaraan);

      if (error) {
        throw new Error(error.message);
      }

      if (vehicle.foto_stnk) {
        await supabase.storage
          .from(STORAGE_BUCKETS.STNK_DOCUMENTS)
          .remove([vehicle.foto_stnk]);
      }
    },
    onSuccess: () => {
      toast.success('Pengajuan kendaraan berhasil dihapus.');
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.mine(userId) });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.all });
      void qc.invalidateQueries({ queryKey: queryKeys.kendaraan.pending });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus kendaraan.');
    },
  });

  const vehicles = vehiclesQuery.data ?? [];
  const activeCount = vehicles.filter(
    (v) => v.status === 'menunggu' || v.status === 'disetujui',
  ).length;
  const quotaReached = activeCount >= settings.maxKendaraanCivitas;

  const onSubmitForm = (values: VehicleFormValues) => {
    if (!stnkFile) {
      setStnkFileError('Foto STNK wajib diunggah (JPG/PNG/WEBP, maks. 5 MB).');
      return;
    }
    registerMutation.mutate(values);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Kendaraan Saya &amp; QR Unik
          </h1>
          <p className="text-sm text-muted-foreground">
            Kelola kendaraan terdaftar, pantau status verifikasi STNK, dan unduh QR
            kendaraan Anda.
          </p>
        </div>

        <Button
          type="button"
          disabled={quotaReached}
          onClick={() => {
            resetRegistrationModal();
            setRegisterModalOpen(true);
          }}
          className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Daftarkan Kendaraan</span>
        </Button>
      </div>

      {/* Info Batas Kendaraan Aktif */}
      <Alert variant={quotaReached ? 'warning' : 'info'}>
        <Info className="size-4" aria-hidden="true" />
        <AlertTitle className="tabular-nums">
          Kuota Kendaraan Aktif Civitas: {activeCount} /{' '}
          {settings.maxKendaraanCivitas} unit
        </AlertTitle>
        <AlertDescription>
          {quotaReached
            ? 'Batas maksimal kendaraan aktif (menunggu atau disetujui) telah tercapai sesuai pengaturan sistem Administrator.'
            : 'Dokumen STNK disimpan di ruang privat dan hanya dapat dilihat oleh Anda serta Administrator verifikator.'}
        </AlertDescription>
      </Alert>

      {vehiclesQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Daftar Kendaraan</AlertTitle>
          <AlertDescription>
            {vehiclesQuery.error instanceof Error
              ? vehiclesQuery.error.message
              : 'Terjadi kesalahan saat membaca data kendaraan.'}
          </AlertDescription>
        </Alert>
      )}

      {vehiclesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={Car}
          title="Belum Ada Kendaraan Terdaftar"
          description="Ajukan kendaraan beserta foto STNK yang jelas. Setelah disetujui Admin, QR unik kendaraan akan langsung diterbitkan."
          action={
            <Button
              type="button"
              disabled={quotaReached}
              onClick={() => {
                resetRegistrationModal();
                setRegisterModalOpen(true);
              }}
              className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Ajukan Kendaraan Pertama</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {vehicles.map((vehicle) => (
            <Card key={vehicle.id_kendaraan} className="flex flex-col justify-between">
              <CardHeader className="border-b border-border pb-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="font-heading text-lg font-bold text-primary tabular-nums">
                        {vehicle.plat_nomor}
                      </CardTitle>
                      {vehicle.is_ev && (
                        <Badge variant="success">
                          <Zap className="size-3" aria-hidden="true" />
                          <span>EV (+{settings.ecoPointPerKunjungan} Poin)</span>
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="mt-1">
                      {JENIS_KENDARAAN_LABELS[vehicle.jenis]} · {vehicle.merek} (
                      {vehicle.warna})
                    </CardDescription>
                  </div>
                  <StatusBadge kind="kendaraan" value={vehicle.status} />
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-5">
                {vehicle.status === 'disetujui' && vehicle.kode_qr && (
                  <QrTicketCard
                    title="QR Kendaraan Civitas"
                    subtitle="Gunakan QR ini untuk identifikasi cepat di gerbang kampus"
                    code={vehicle.kode_qr}
                    downloadFileName={`qr-${vehicle.plat_nomor}`}
                    size={172}
                    metadata={[
                      { label: 'Plat Nomor', value: vehicle.plat_nomor },
                      {
                        label: 'Terdaftar',
                        value: formatTanggalWIB(vehicle.created_at, {
                          includeTime: false,
                        }),
                      },
                    ]}
                  />
                )}

                {vehicle.status === 'menunggu' && (
                  <Alert variant="warning">
                    <Info className="size-4" aria-hidden="true" />
                    <AlertTitle>Menunggu Verifikasi Administrator</AlertTitle>
                    <AlertDescription>
                      Foto STNK Anda sedang dalam antrean pemeriksaan. QR kendaraan
                      akan terbit otomatis setelah disetujui.
                    </AlertDescription>
                  </Alert>
                )}

                {vehicle.status === 'ditolak' && (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    <AlertTitle>Pengajuan Ditolak</AlertTitle>
                    <AlertDescription>
                      {vehicle.alasan_tolak ??
                        'Dokumen STNK tidak memenuhi ketentuan. Silakan hapus dan ajukan ulang.'}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {vehicle.foto_stnk ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10"
                      onClick={() => setPreviewVehicle(vehicle)}
                    >
                      <FileImage className="size-4" aria-hidden="true" />
                      <span>Lihat Foto STNK</span>
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Data demo tanpa lampiran STNK
                    </span>
                  )}

                  {(vehicle.status === 'menunggu' || vehicle.status === 'ditolak') && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10 text-destructive hover:bg-red-50 hover:text-destructive"
                      onClick={() => setDeleteTarget(vehicle)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>
                        {vehicle.status === 'ditolak' ? 'Hapus Pengajuan' : 'Batalkan'}
                      </span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Daftar Kendaraan Baru */}
      <Dialog
        open={registerModalOpen}
        onOpenChange={(open) => {
          setRegisterModalOpen(open);
          if (!open) resetRegistrationModal();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Daftarkan Kendaraan Baru</DialogTitle>
            <DialogDescription>
              Lengkapi identitas kendaraan sesuai STNK asli dan unggah foto STNK
              (JPG/PNG/WEBP, maks. 5 MB).
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={handleSubmit(onSubmitForm)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="plat_nomor">Plat Nomor Kendaraan</Label>
              <Input
                id="plat_nomor"
                type="text"
                placeholder="Contoh: B 1234 UEU"
                className="h-11 uppercase tabular-nums"
                {...register('plat_nomor', {
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    e.target.value = e.target.value.toUpperCase();
                  },
                  onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
                    setValue('plat_nomor', normalizePlatNomor(e.target.value), {
                      shouldValidate: true,
                    });
                  },
                })}
              />
              {errors.plat_nomor && (
                <p className="text-xs font-medium text-destructive">
                  {errors.plat_nomor.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="jenis-kendaraan">Jenis Kendaraan</Label>
              <Controller
                control={control}
                name="jenis"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="jenis-kendaraan" className="h-11">
                      <SelectValue placeholder="Pilih jenis kendaraan" />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(JENIS_KENDARAAN_LABELS) as JenisKendaraan[]).map(
                        (key) => (
                          <SelectItem key={key} value={key}>
                            {JENIS_KENDARAAN_LABELS[key]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="merek">Merek &amp; Tipe</Label>
                <Input
                  id="merek"
                  type="text"
                  placeholder="Contoh: Honda Vario 160"
                  className="h-11"
                  {...register('merek')}
                />
                {errors.merek && (
                  <p className="text-xs font-medium text-destructive">
                    {errors.merek.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="warna">Warna</Label>
                <Input
                  id="warna"
                  type="text"
                  placeholder="Contoh: Hitam Doff"
                  className="h-11"
                  {...register('warna')}
                />
                {errors.warna && (
                  <p className="text-xs font-medium text-destructive">
                    {errors.warna.message}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="foto_stnk">Foto STNK (Privat, Maks. 5 MB)</Label>
              <label
                htmlFor="foto_stnk"
                className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-muted/30 p-4 text-center text-sm transition-colors hover:bg-muted/60"
              >
                <Upload className="size-5 text-campus-blue" aria-hidden="true" />
                <span className="font-medium text-foreground">
                  {stnkFile ? stnkFile.name : 'Pilih foto STNK (JPG, PNG, WEBP)'}
                </span>
                <span className="text-xs text-muted-foreground">
                  {stnkFile
                    ? `${(stnkFile.size / (1024 * 1024)).toFixed(2)} MB`
                    : 'Pastikan plat nomor dan nama pemilik terbaca jelas'}
                </span>
                <input
                  id="foto_stnk"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>
              {stnkFileError && (
                <p className="text-xs font-medium text-destructive">
                  {stnkFileError}
                </p>
              )}
              {stnkPreviewUrl && (
                <div className="overflow-hidden rounded-lg border border-border bg-slate-100">
                  <img
                    src={stnkPreviewUrl}
                    alt="Pratinjau foto STNK"
                    width={640}
                    height={360}
                    className="aspect-[16/9] w-full object-contain"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={registerMutation.isPending}
                onClick={() => setRegisterModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={registerMutation.isPending}
                className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
              >
                {registerMutation.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {registerMutation.isPending ? 'Mengunggah...' : 'Kirim Pengajuan'}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Pratinjau Foto STNK Privat */}
      <Dialog
        open={Boolean(previewVehicle)}
        onOpenChange={(open) => {
          if (!open) setPreviewVehicle(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Dokumen STNK {previewVehicle?.plat_nomor ?? ''}
            </DialogTitle>
            <DialogDescription>
              Ditampilkan menggunakan Signed URL privat berbatas waktu.
            </DialogDescription>
          </DialogHeader>
          <StnkImagePreview
            filePath={previewVehicle?.foto_stnk}
            platNomor={previewVehicle?.plat_nomor}
          />
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Hapus */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Pengajuan Kendaraan?"
        description={
          deleteTarget
            ? `Pengajuan kendaraan ${deleteTarget.plat_nomor} beserta berkas STNK-nya akan dihapus.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget);
          }
        }}
      />
    </div>
  );
}
