import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Edit3,
  Loader2,
  MapPinned,
  Plus,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { formatRupiah, formatWaktuWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import {
  JENIS_AREA_LABELS,
  type AreaParkir,
  type JenisAreaParkir,
} from '@/types/domain';

const areaSchema = z.object({
  nama: z.string().trim().min(3, 'Nama area parkir minimal 3 karakter.'),
  jenis_kendaraan: z.enum(['motor', 'mobil', 'ev', 'campuran']),
  kapasitas: z.coerce
    .number()
    .int('Kapasitas harus bilangan bulat.')
    .min(1, 'Kapasitas minimal 1 slot.'),
  tarif_flat: z.coerce
    .number()
    .int('Tarif flat harus bilangan bulat.')
    .min(0, 'Tarif tidak boleh negatif.'),
  status: z.enum(['aktif', 'tutup']),
});

type AreaFormInput = z.input<typeof areaSchema>;
type AreaFormValues = z.output<typeof areaSchema>;

const settingsSchema = z.object({
  max_kendaraan_civitas: z.coerce.number().int().min(1).max(10),
  eco_point_per_kunjungan: z.coerce.number().int().min(1).max(500),
  eco_point_redeem_threshold: z.coerce.number().int().min(10).max(5000),
  eco_point_redeem_value: z.coerce.number().int().min(0).max(100000),
  tarif_flat_default: z.coerce.number().int().min(0).max(100000),
  jam_operasional_buka: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Format jam HH:MM (contoh: 06:00).'),
  jam_operasional_tutup: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Format jam HH:MM (contoh: 22:00).'),
});

type SettingsFormInput = z.input<typeof settingsSchema>;
type SettingsFormValues = z.output<typeof settingsSchema>;

export default function AdminAreasPage() {
  const qc = useQueryClient();
  const { areas, isLoading, error } = useRealtimeSlots();
  const { settings } = useSystemSettings();

  const [areaModalOpen, setAreaModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<AreaParkir | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AreaParkir | null>(null);

  const areaForm = useForm<AreaFormInput, unknown, AreaFormValues>({
    resolver: zodResolver(areaSchema),
    defaultValues: {
      nama: '',
      jenis_kendaraan: 'campuran',
      kapasitas: 50,
      tarif_flat: 3000,
      status: 'aktif',
    },
  });

  const settingsForm = useForm<SettingsFormInput, unknown, SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      max_kendaraan_civitas: settings.maxKendaraanCivitas,
      eco_point_per_kunjungan: settings.ecoPointPerKunjungan,
      eco_point_redeem_threshold: settings.ecoPointRedeemThreshold,
      eco_point_redeem_value: settings.ecoPointRedeemValue,
      tarif_flat_default: settings.tarifFlatDefault,
      jam_operasional_buka: settings.jamBuka,
      jam_operasional_tutup: settings.jamTutup,
    },
  });

  useEffect(() => {
    settingsForm.reset({
      max_kendaraan_civitas: settings.maxKendaraanCivitas,
      eco_point_per_kunjungan: settings.ecoPointPerKunjungan,
      eco_point_redeem_threshold: settings.ecoPointRedeemThreshold,
      eco_point_redeem_value: settings.ecoPointRedeemValue,
      tarif_flat_default: settings.tarifFlatDefault,
      jam_operasional_buka: settings.jamBuka,
      jam_operasional_tutup: settings.jamTutup,
    });
  }, [settings, settingsForm]);

  const openCreateModal = () => {
    setEditingArea(null);
    areaForm.reset({
      nama: '',
      jenis_kendaraan: 'campuran',
      kapasitas: 50,
      tarif_flat: settings.tarifFlatDefault,
      status: 'aktif',
    });
    setAreaModalOpen(true);
  };

  const openEditModal = (area: AreaParkir) => {
    setEditingArea(area);
    areaForm.reset({
      nama: area.nama,
      jenis_kendaraan: area.jenis_kendaraan,
      kapasitas: area.kapasitas,
      tarif_flat: area.tarif_flat,
      status: area.status === 'tutup' ? 'tutup' : 'aktif',
    });
    setAreaModalOpen(true);
  };

  const saveAreaMutation = useMutation({
    mutationFn: async (values: AreaFormValues) => {
      if (editingArea) {
        if (values.kapasitas < editingArea.slot_terisi) {
          throw new Error(
            `Kapasitas tidak boleh lebih kecil dari slot terisi saat ini (${editingArea.slot_terisi}).`,
          );
        }

        const { error: updateErr } = await supabase
          .from('area_parkir')
          .update({
            nama: values.nama.trim(),
            jenis_kendaraan: values.jenis_kendaraan as JenisAreaParkir,
            kapasitas: values.kapasitas,
            tarif_flat: values.tarif_flat,
            status: values.status,
          })
          .eq('id_area', editingArea.id_area);

        if (updateErr) throw new Error(updateErr.message);
      } else {
        const { error: insertErr } = await supabase.from('area_parkir').insert({
          nama: values.nama.trim(),
          jenis_kendaraan: values.jenis_kendaraan as JenisAreaParkir,
          kapasitas: values.kapasitas,
          tarif_flat: values.tarif_flat,
          status: values.status,
          slot_terisi: 0,
        });

        if (insertErr) throw new Error(insertErr.message);
      }
    },
    onSuccess: () => {
      toast.success(
        editingArea
          ? 'Area parkir berhasil diperbarui.'
          : 'Area parkir baru berhasil ditambahkan.',
      );
      setAreaModalOpen(false);
      setEditingArea(null);
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan area parkir.',
      );
    },
  });

  const deleteAreaMutation = useMutation({
    mutationFn: async (area: AreaParkir) => {
      if (area.slot_terisi > 0) {
        throw new Error(
          'Area parkir yang masih memiliki kendaraan terparkir tidak dapat dihapus.',
        );
      }
      const { error: delErr } = await supabase
        .from('area_parkir')
        .delete()
        .eq('id_area', area.id_area);

      if (delErr) throw new Error(delErr.message);
    },
    onSuccess: () => {
      toast.success('Area parkir berhasil dihapus.');
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
    },
    onError: (err) => {
      setDeleteTarget(null);
      toast.error(
        err instanceof Error ? err.message : 'Gagal menghapus area parkir.',
      );
    },
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async (values: SettingsFormValues) => {
      const rows = [
        {
          kunci: 'max_kendaraan_civitas',
          nilai: String(values.max_kendaraan_civitas),
        },
        {
          kunci: 'eco_point_per_kunjungan',
          nilai: String(values.eco_point_per_kunjungan),
        },
        {
          kunci: 'eco_point_redeem_threshold',
          nilai: String(values.eco_point_redeem_threshold),
        },
        {
          kunci: 'eco_point_redeem_value',
          nilai: String(values.eco_point_redeem_value),
        },
        {
          kunci: 'tarif_flat_default',
          nilai: String(values.tarif_flat_default),
        },
        {
          kunci: 'jam_operasional_buka',
          nilai: values.jam_operasional_buka,
        },
        {
          kunci: 'jam_operasional_tutup',
          nilai: values.jam_operasional_tutup,
        },
      ];

      const { error: upsertErr } = await supabase
        .from('pengaturan_sistem')
        .upsert(rows, { onConflict: 'kunci' });

      if (upsertErr) throw new Error(upsertErr.message);
    },
    onSuccess: () => {
      toast.success('Pengaturan sistem berhasil disimpan.');
      void qc.invalidateQueries({ queryKey: queryKeys.pengaturan });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sistem.',
      );
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Area Parkir &amp; Pengaturan
          </h1>
          <p className="text-sm text-muted-foreground">
            Kelola kapasitas zona parkir, tarif flat, dan aturan sistem.
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreateModal}
          className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Tambah Area</span>
        </Button>
      </div>

      <Tabs defaultValue="area">
        <TabsList>
          <TabsTrigger value="area" className="min-h-10">
            <MapPinned className="size-4" aria-hidden="true" />
            <span className="tabular-nums">Area Parkir ({areas.length})</span>
          </TabsTrigger>
          <TabsTrigger value="pengaturan" className="min-h-10">
            <Settings2 className="size-4" aria-hidden="true" />
            <span>Pengaturan Sistem</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DAFTAR AREA PARKIR */}
        <TabsContent value="area">
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {error && (
                <div className="p-4">
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    <AlertTitle>Gagal Memuat Area Parkir</AlertTitle>
                    <AlertDescription>
                      {error instanceof Error
                        ? error.message
                        : 'Terjadi kesalahan saat membaca area_parkir.'}
                    </AlertDescription>
                  </Alert>
                </div>
              )}

              {isLoading ? (
                <div className="space-y-2.5 p-4">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : areas.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={MapPinned}
                    title="Belum Ada Area Parkir"
                    description="Tambahkan area parkir pertama untuk mulai mengelola kapasitas parkir kampus."
                    action={
                      <Button
                        type="button"
                        onClick={openCreateModal}
                        className="min-h-11"
                      >
                        Tambah Area
                      </Button>
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nama Area</TableHead>
                          <TableHead>Jenis</TableHead>
                          <TableHead>Okupansi</TableHead>
                          <TableHead>Tarif Flat</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Diperbarui</TableHead>
                          <TableHead className="text-right">Aksi</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {areas.map((area) => (
                          <TableRow key={area.id_area}>
                            <TableCell className="font-medium text-primary">
                              {area.nama}
                            </TableCell>
                            <TableCell className="text-xs">
                              {JENIS_AREA_LABELS[area.jenis_kendaraan]}
                            </TableCell>
                            <TableCell className="font-semibold tabular-nums">
                              {area.slot_terisi} / {area.kapasitas}
                            </TableCell>
                            <TableCell className="tabular-nums">
                              {formatRupiah(area.tarif_flat)}
                            </TableCell>
                            <TableCell>
                              <StatusBadge kind="area" value={area.status} />
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums">
                              {formatWaktuWIB(area.updated_at)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditModal(area)}
                                  className="min-h-9"
                                >
                                  <Edit3
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>Edit</span>
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={area.slot_terisi > 0}
                                  onClick={() => setDeleteTarget(area)}
                                  aria-label={`Hapus ${area.nama}`}
                                  className="min-h-9 text-destructive hover:bg-red-50 hover:text-destructive"
                                >
                                  <Trash2
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="divide-y divide-border md:hidden">
                    {areas.map((area) => (
                      <div key={area.id_area} className="space-y-3 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-heading text-sm font-bold text-primary">
                              {area.nama}
                            </p>
                            <p className="text-muted-foreground">
                              {JENIS_AREA_LABELS[area.jenis_kendaraan]} ·{' '}
                              <span className="tabular-nums">
                                {formatRupiah(area.tarif_flat)}
                              </span>
                            </p>
                          </div>
                          <StatusBadge kind="area" value={area.status} />
                        </div>
                        <p className="font-semibold text-foreground tabular-nums">
                          Terisi: {area.slot_terisi} / {area.kapasitas} slot
                        </p>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(area)}
                            className="min-h-10 flex-1"
                          >
                            Edit Area
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={area.slot_terisi > 0}
                            onClick={() => setDeleteTarget(area)}
                            className="min-h-10 text-destructive hover:bg-red-50"
                          >
                            Hapus
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: PENGATURAN SISTEM */}
        <TabsContent value="pengaturan">
          <Card>
            <CardContent className="pt-6">
              <form
                noValidate
                onSubmit={settingsForm.handleSubmit((values) => {
                  saveSettingsMutation.mutate(values);
                })}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="set-max-veh">Batas Kendaraan Civitas</Label>
                  <Input
                    id="set-max-veh"
                    type="number"
                    className="h-11 tabular-nums"
                    {...settingsForm.register('max_kendaraan_civitas')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-ev-pt">Eco-Point per Kunjungan EV</Label>
                  <Input
                    id="set-ev-pt"
                    type="number"
                    className="h-11 tabular-nums"
                    {...settingsForm.register('eco_point_per_kunjungan')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-threshold">Ambang Penukaran Poin</Label>
                  <Input
                    id="set-threshold"
                    type="number"
                    className="h-11 tabular-nums"
                    {...settingsForm.register('eco_point_redeem_threshold')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-redeem-val">
                    Nominal Diskon Poin (Rp)
                  </Label>
                  <Input
                    id="set-redeem-val"
                    type="number"
                    className="h-11 tabular-nums"
                    {...settingsForm.register('eco_point_redeem_value')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-tarif">Tarif Flat Default (Rp)</Label>
                  <Input
                    id="set-tarif"
                    type="number"
                    className="h-11 tabular-nums"
                    {...settingsForm.register('tarif_flat_default')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-buka">Jam Buka Operasional (WIB)</Label>
                  <Input
                    id="set-buka"
                    type="text"
                    placeholder="06:00"
                    className="h-11 font-mono tabular-nums"
                    {...settingsForm.register('jam_operasional_buka')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-tutup">
                    Jam Tutup Operasional (WIB)
                  </Label>
                  <Input
                    id="set-tutup"
                    type="text"
                    placeholder="22:00"
                    className="h-11 font-mono tabular-nums"
                    {...settingsForm.register('jam_operasional_tutup')}
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="navy"
                    disabled={saveSettingsMutation.isPending}
                    className="min-h-11 w-full"
                  >
                    {saveSettingsMutation.isPending ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Save className="size-4" aria-hidden="true" />
                    )}
                    <span>Simpan Pengaturan</span>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modal Tambah / Edit Area Parkir */}
      <Dialog open={areaModalOpen} onOpenChange={setAreaModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingArea ? 'Edit Area Parkir' : 'Tambah Area Parkir Baru'}
            </DialogTitle>
            <DialogDescription>
              Atur kapasitas maksimum, tarif flat, dan status operasional area.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={areaForm.handleSubmit((values) => {
              saveAreaMutation.mutate(values);
            })}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="area-nama">Nama Area Parkir</Label>
              <Input
                id="area-nama"
                type="text"
                placeholder="Contoh: Gedung Kemala - Area Motor D"
                className="h-11"
                {...areaForm.register('nama')}
              />
              {areaForm.formState.errors.nama && (
                <p className="text-xs font-medium text-destructive">
                  {areaForm.formState.errors.nama.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="area-jenis">Jenis Kendaraan</Label>
                <Controller
                  control={areaForm.control}
                  name="jenis_kendaraan"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="area-jenis" className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="motor">Motor</SelectItem>
                        <SelectItem value="mobil">Mobil</SelectItem>
                        <SelectItem value="ev">Kendaraan Listrik</SelectItem>
                        <SelectItem value="campuran">Campuran</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="area-status">Status Operasional</Label>
                <Controller
                  control={areaForm.control}
                  name="status"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="area-status" className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aktif">Aktif</SelectItem>
                        <SelectItem value="tutup">Tutup Sementara</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="area-kapasitas">Kapasitas Maksimum</Label>
                <Input
                  id="area-kapasitas"
                  type="number"
                  min={editingArea ? Math.max(1, editingArea.slot_terisi) : 1}
                  className="h-11 tabular-nums"
                  {...areaForm.register('kapasitas')}
                />
                {areaForm.formState.errors.kapasitas && (
                  <p className="text-xs font-medium text-destructive">
                    {areaForm.formState.errors.kapasitas.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="area-tarif">Tarif Flat (Rp)</Label>
                <Input
                  id="area-tarif"
                  type="number"
                  min={0}
                  className="h-11 tabular-nums"
                  {...areaForm.register('tarif_flat')}
                />
                {areaForm.formState.errors.tarif_flat && (
                  <p className="text-xs font-medium text-destructive">
                    {areaForm.formState.errors.tarif_flat.message}
                  </p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAreaModalOpen(false)}
                className="min-h-11"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={saveAreaMutation.isPending}
                className="min-h-11 bg-campus-blue text-white hover:bg-campus-blue/90"
              >
                {saveAreaMutation.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>{editingArea ? 'Simpan Perubahan' : 'Tambah Area'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Hapus Area */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Area Parkir?"
        description={
          deleteTarget
            ? `Area "${deleteTarget.nama}" akan dihapus permanen dari sistem.`
            : ''
        }
        confirmLabel="Ya, Hapus Area"
        variant="destructive"
        isLoading={deleteAreaMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) {
            deleteAreaMutation.mutate(deleteTarget);
          }
        }}
      />
    </div>
  );
}
