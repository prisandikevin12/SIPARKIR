import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Banknote,
  Camera,
  CheckCircle2,
  Clock3,
  Leaf,
  Loader2,
  Lock,
  LockOpen,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  Shuffle,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { EmptyState } from '@/components/shared/EmptyState';
import { EntryCapturePreview } from '@/components/shared/EntryCapturePreview';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  isGateAudioMuted,
  playAnomalyAlertSound,
  playSuccessGateSound,
  setGateAudioMuted,
} from '@/features/petugas/alertAudio';
import { GatePhotoCapture } from '@/features/petugas/GatePhotoCapture';
import { QrCameraScanner } from '@/features/petugas/QrCameraScanner';
import { useAuth } from '@/hooks/useAuth';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import {
  formatDurasiParkir,
  formatRupiah,
  formatTanggalWIB,
  formatWaktuWIB,
  isValidPlatIndonesia,
  normalizePlatNomor,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, STORAGE_BUCKETS, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_AREA_LABELS,
  JENIS_KENDARAAN_LABELS,
  METODE_PEMBAYARAN_LABELS,
  type AreaParkir,
  type ConfirmPaymentResult,
  type JenisAreaParkir,
  type JenisKendaraan,
  type ResolveAnomalyResult,
  type StatusSanksi,
  type TransaksiWithRelations,
  type ValidateExitHoldResult,
  type ValidateExitProceedResult,
  type ValidateExitResult,
  type VehicleEntryResult,
} from '@/types/domain';

interface GateVehiclePreset {
  id_kendaraan: string;
  plat_nomor: string;
  jenis: JenisKendaraan;
  is_ev: boolean;
  merek: string;
  warna: string;
  kode_qr: string | null;
  pemilik: {
    nama: string;
    username: string;
  } | null;
  sanksi: Array<{
    id_sanksi: string;
    jenis: 'peringatan' | 'denda' | 'blokir';
    status: StatusSanksi;
    alasan: string;
    mulai: string;
    berakhir: string | null;
  }>;
}

function toPlatKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateRandomGuestPlate(existingKeys: Set<string>): string {
  const suffixes = ['UEU', 'KJB', 'TAM', 'JKT', 'DKI'];
  for (let i = 0; i < 12; i += 1) {
    const digits = Math.floor(1000 + Math.random() * 8999);
    const suffix = suffixes[i % suffixes.length];
    const candidate = `B ${digits} ${suffix}`;
    if (!existingKeys.has(toPlatKey(candidate))) {
      return candidate;
    }
  }
  return `B ${Math.floor(1000 + Math.random() * 8999)} XYZ`;
}

function buildMismatchPlate(originalPlate: string): string {
  const key = toPlatKey(originalPlate);
  return key === 'B9999GHT' ? 'B 8888 GHT' : 'B 9999 GHT';
}

function hasActiveBlockSanction(vehicle: GateVehiclePreset): {
  blocked: boolean;
  alasan: string | null;
} {
  const nowMs = Date.now();
  const activeBlock = vehicle.sanksi.find((s) => {
    if (s.jenis !== 'blokir' || s.status !== 'aktif') return false;
    const startOk = new Date(s.mulai).getTime() <= nowMs;
    const endOk = !s.berakhir || new Date(s.berakhir).getTime() > nowMs;
    return startOk && endOk;
  });

  return {
    blocked: Boolean(activeBlock),
    alasan: activeBlock?.alasan ?? null,
  };
}

function pickMatchingAreaForVehicle(
  vehicle: GateVehiclePreset,
  areas: AreaParkir[],
): AreaParkir | null {
  const availableAreas = areas.filter(
    (a) => a.status !== 'tutup' && a.kapasitas - a.slot_terisi > 0,
  );
  if (availableAreas.length === 0) return null;

  let priorityTypes: JenisAreaParkir[];
  if (
    vehicle.is_ev ||
    vehicle.jenis === 'motor_listrik' ||
    vehicle.jenis === 'mobil_listrik'
  ) {
    priorityTypes = [
      'ev',
      vehicle.jenis === 'motor_listrik' ? 'motor' : 'mobil',
      'campuran',
    ];
  } else if (vehicle.jenis === 'motor') {
    priorityTypes = ['motor', 'campuran'];
  } else {
    priorityTypes = ['mobil', 'campuran'];
  }

  for (const jenisArea of priorityTypes) {
    const found = availableAreas.find((a) => a.jenis_kendaraan === jenisArea);
    if (found) return found;
  }

  return availableAreas[0] ?? null;
}

const entrySchema = z.object({
  plat_nomor: z
    .string()
    .trim()
    .refine(
      isValidPlatIndonesia,
      'Format plat nomor Indonesia tidak valid (contoh: B 4128 UEU).',
    ),
  id_area: z.string().min(1, 'Pilih area parkir tujuan terlebih dahulu.'),
  nama_tamu: z.string().optional(),
  tujuan: z.string().optional(),
});

type EntryFormValues = z.infer<typeof entrySchema>;

const exitSchema = z.object({
  kode_tiket: z.string().trim().min(3, 'Masukkan kode tiket atau pindai QR.'),
  plat_anpr: z
    .string()
    .trim()
    .refine(
      isValidPlatIndonesia,
      'Format plat nomor ANPR keluar tidak valid.',
    ),
});

type ExitFormValues = z.infer<typeof exitSchema>;

export default function PetugasGatePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const {
    areas,
    isLoading: isAreasLoading,
    realtimeStatus: areaRealtimeStatus,
  } = useRealtimeSlots();

  const [activeTab, setActiveTab] = useState<'masuk' | 'keluar'>('masuk');
  const [audioMuted, setAudioMuted] = useState<boolean>(() => isGateAudioMuted());
  const [txRealtimeStatus, setTxRealtimeStatus] = useState<
    'connecting' | 'live' | 'disconnected'
  >(isSupabaseConfigured ? 'connecting' : 'disconnected');

  // Entry state
  const [entryScannerOpen, setEntryScannerOpen] = useState(false);
  const [entryPhoto, setEntryPhoto] = useState<File | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryResult, setEntryResult] = useState<VehicleEntryResult | null>(null);

  // Exit state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);
  const [holdAlertResult, setHoldAlertResult] =
    useState<ValidateExitHoldResult | null>(null);
  const [proceedPaymentResult, setProceedPaymentResult] =
    useState<ValidateExitProceedResult | null>(null);
  const [paymentReceipt, setPaymentReceipt] =
    useState<ConfirmPaymentResult | null>(null);

  // Active list & anomaly resolution modal state
  const [txSearch, setTxSearch] = useState('');
  const [resolveTarget, setResolveTarget] =
    useState<TransaksiWithRelations | null>(null);
  const [resolveNotes, setResolveNotes] = useState('');
  const [resolveNotesError, setResolveNotesError] = useState<string | null>(null);

  const seenAnomalyIdsRef = useRef<Set<string>>(new Set());
  const anomalyBaselineLoadedRef = useRef(false);

  const activeTransactionsQuery = useQuery<TransaksiWithRelations[]>({
    queryKey: queryKeys.transaksi.active,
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
        .in('status', ['aktif', 'menunggu_pembayaran', 'lunas', 'anomali'])
        .order('waktu_masuk', { ascending: false });

      if (error) throw new Error(error.message);
      return (data as unknown as TransaksiWithRelations[] | null) ?? [];
    },
  });

  const approvedVehiclesQuery = useQuery<GateVehiclePreset[]>({
    queryKey: queryKeys.kendaraan.gateVehicles,
    enabled: isSupabaseConfigured,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('kendaraan')
        .select(
          `
          id_kendaraan,
          plat_nomor,
          jenis,
          is_ev,
          merek,
          warna,
          kode_qr,
          pemilik:pengguna!kendaraan_id_pemilik_fkey(nama, username),
          sanksi(id_sanksi, jenis, status, alasan, mulai, berakhir)
        `,
        )
        .eq('status', 'disetujui')
        .order('plat_nomor', { ascending: true });

      if (error) throw new Error(error.message);
      return (data as unknown as GateVehiclePreset[] | null) ?? [];
    },
  });

  // Realtime subscription pada transaksi_parkir & insiden untuk alert instan
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setTxRealtimeStatus('disconnected');
      return;
    }

    setTxRealtimeStatus('connecting');

    const channel = supabase
      .channel('siparkir-petugas-gate')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi_parkir' },
        () => {
          void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
          void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'insiden' },
        () => {
          void qc.invalidateQueries({ queryKey: queryKeys.insiden.all });
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setTxRealtimeStatus('live');
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setTxRealtimeStatus('disconnected');
        } else {
          setTxRealtimeStatus('connecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  const activeTransactions = activeTransactionsQuery.data ?? [];
  const anomalyTransactions = useMemo(
    () => activeTransactions.filter((tx) => tx.status === 'anomali'),
    [activeTransactions],
  );

  // Bunyikan alert audio saat ada anomali baru masuk secara real-time
  useEffect(() => {
    if (activeTransactionsQuery.isLoading) return;

    if (!anomalyBaselineLoadedRef.current) {
      for (const tx of anomalyTransactions) {
        seenAnomalyIdsRef.current.add(tx.id_transaksi);
      }
      anomalyBaselineLoadedRef.current = true;
      return;
    }

    for (const tx of anomalyTransactions) {
      if (!seenAnomalyIdsRef.current.has(tx.id_transaksi)) {
        seenAnomalyIdsRef.current.add(tx.id_transaksi);
        playAnomalyAlertSound();
        toast.error(
          `ALERT ANTI-GHOST TICKET: Tiket ${tx.kode_tiket} (${tx.plat_masuk}) bermasalah di gerbang keluar!`,
        );
      }
    }
  }, [activeTransactionsQuery.isLoading, anomalyTransactions]);

  const entryForm = useForm<EntryFormValues>({
    resolver: zodResolver(entrySchema),
    defaultValues: {
      plat_nomor: '',
      id_area: '',
      nama_tamu: '',
      tujuan: '',
    },
  });

  const exitForm = useForm<ExitFormValues>({
    resolver: zodResolver(exitSchema),
    defaultValues: {
      kode_tiket: '',
      plat_anpr: '',
    },
  });

  // Set default area yang tersedia saat areas selesai dimuat
  const currentAreaId = entryForm.watch('id_area');
  useEffect(() => {
    if (currentAreaId || areas.length === 0) return;
    const firstAvailable = areas.find(
      (a) => a.status !== 'tutup' && a.slot_terisi < a.kapasitas,
    );
    if (firstAvailable) {
      entryForm.setValue('id_area', firstAvailable.id_area);
    }
  }, [areas, currentAreaId, entryForm]);

  const watchedEntryPlat = entryForm.watch('plat_nomor');
  const approvedVehicles = approvedVehiclesQuery.data ?? [];

  const matchedEntryVehicle = useMemo(() => {
    const key = toPlatKey(watchedEntryPlat);
    if (key.length < 3) return null;
    return (
      approvedVehicles.find((v) => toPlatKey(v.plat_nomor) === key) ?? null
    );
  }, [approvedVehicles, watchedEntryPlat]);

  const matchedEntrySanction = useMemo(() => {
    if (!matchedEntryVehicle) return { blocked: false, alasan: null };
    return hasActiveBlockSanction(matchedEntryVehicle);
  }, [matchedEntryVehicle]);

  const watchedExitCode = exitForm.watch('kode_tiket');
  const matchedExitTransaction = useMemo(() => {
    const code = watchedExitCode.trim().toUpperCase();
    if (!code) return null;
    return (
      activeTransactions.find(
        (tx) =>
          tx.kode_tiket.toUpperCase() === code ||
          (tx.kunjungan_tamu?.token_tiket ?? '').toUpperCase() === code,
      ) ?? null
    );
  }, [activeTransactions, watchedExitCode]);

  const existingActivePlatKeys = useMemo(
    () => new Set(activeTransactions.map((tx) => toPlatKey(tx.plat_masuk))),
    [activeTransactions],
  );

  // Mutation: Gerbang Masuk ANPR (rpc_vehicle_entry)
  const entryMutation = useMutation({
    mutationFn: async (values: EntryFormValues) => {
      setEntryError(null);
      let uploadedPhotoPath: string | null = null;

      if (entryPhoto) {
        const actorId = user?.id ?? 'petugas';
        const ext = entryPhoto.name.split('.').pop()?.toLowerCase() ?? 'jpg';
        const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
          ? ext
          : 'jpg';
        uploadedPhotoPath = `${actorId}/${Date.now()}-${crypto.randomUUID()}.${safeExt}`;

        const { error: uploadErr } = await supabase.storage
          .from(STORAGE_BUCKETS.ENTRY_CAPTURES)
          .upload(uploadedPhotoPath, entryPhoto, {
            contentType: entryPhoto.type,
            upsert: false,
          });

        if (uploadErr) {
          throw new Error(
            `Gagal mengunggah foto tangkapan gerbang: ${uploadErr.message}`,
          );
        }
      }

      const { data, error } = await supabase.rpc('rpc_vehicle_entry', {
        p_plat: normalizePlatNomor(values.plat_nomor),
        p_id_area: values.id_area,
        p_foto_url: uploadedPhotoPath,
        p_nama_tamu: values.nama_tamu?.trim() || null,
        p_tujuan: values.tujuan?.trim() || null,
      });

      if (error) {
        if (uploadedPhotoPath) {
          try {
            await supabase.storage
              .from(STORAGE_BUCKETS.ENTRY_CAPTURES)
              .remove([uploadedPhotoPath]);
          } catch {
            // Hanya admin yang memiliki policy DELETE pada entry-captures
          }
        }
        throw new Error(error.message);
      }

      return data as unknown as VehicleEntryResult;
    },
    onSuccess: (result) => {
      playSuccessGateSound();
      setEntryResult(result);
      setEntryPhoto(null);
      setEntryError(null);
      entryForm.setValue('plat_nomor', '');
      entryForm.setValue('nama_tamu', '');
      entryForm.setValue('tujuan', '');
      toast.success(
        `Karcis Digital ${result.kode_tiket} diterbitkan untuk ${result.plat_masuk}.`,
      );
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
    },
    onError: (err) => {
      const message =
        err instanceof Error ? err.message : 'Gagal mencatat kendaraan masuk.';
      setEntryError(message);
      toast.error(message);
    },
  });

  // Mutation: Validasi Keluar & Anti-Ghost Ticket (rpc_validate_exit)
  const validateExitMutation = useMutation({
    mutationFn: async (values: ExitFormValues) => {
      setExitError(null);
      setProceedPaymentResult(null);
      setPaymentReceipt(null);

      const { data, error } = await supabase.rpc('rpc_validate_exit', {
        p_kode_tiket: values.kode_tiket.trim().toUpperCase(),
        p_plat_anpr: normalizePlatNomor(values.plat_anpr),
      });

      if (error) throw new Error(error.message);
      return data as unknown as ValidateExitResult;
    },
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.insiden.all });

      if (result.is_mismatch) {
        seenAnomalyIdsRef.current.add(result.id_transaksi);
        playAnomalyAlertSound();
        setHoldAlertResult(result);
        toast.error(result.pesan);
      } else {
        playSuccessGateSound();
        setProceedPaymentResult(result);
        toast.success(result.pesan);
      }
    },
    onError: (err) => {
      const message =
        err instanceof Error ? err.message : 'Gagal memvalidasi keluar gerbang.';
      setExitError(message);
      toast.error(message);
    },
  });

  // Mutation: Konfirmasi Pembayaran Keluar (rpc_confirm_payment)
  const confirmPaymentMutation = useMutation({
    mutationFn: async (params: {
      idTransaksi: string;
      metode: 'tunai' | 'qris' | 'eco_point';
      pakaiEcoPoint: boolean;
    }) => {
      const { data, error } = await supabase.rpc('rpc_confirm_payment', {
        p_id_transaksi: params.idTransaksi,
        p_metode: params.metode,
        p_pakai_eco_point: params.pakaiEcoPoint,
      });

      if (error) throw new Error(error.message);
      return data as unknown as ConfirmPaymentResult;
    },
    onSuccess: (receipt) => {
      playSuccessGateSound();
      setProceedPaymentResult(null);
      setPaymentReceipt(receipt);
      toast.success(
        `Pembayaran ${METODE_PEMBAYARAN_LABELS[receipt.metode]} lunas. Palang gerbang keluar dibuka.`,
      );
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memproses pembayaran keluar.',
      );
    },
  });

  // Mutation: Investigasi & Resolusi Anomali (rpc_resolve_anomaly)
  const resolveAnomalyMutation = useMutation({
    mutationFn: async (params: {
      idTransaksi: string;
      catatan: string;
      tutupTransaksi: boolean;
    }) => {
      const { data, error } = await supabase.rpc('rpc_resolve_anomaly', {
        p_id_transaksi: params.idTransaksi,
        p_catatan_resolusi: params.catatan,
        p_tutup_transaksi: params.tutupTransaksi,
      });

      if (error) throw new Error(error.message);
      return data as unknown as ResolveAnomalyResult;
    },
    onSuccess: (res) => {
      playSuccessGateSound();
      toast.success(res.pesan);
      setResolveTarget(null);
      setResolveNotes('');
      setResolveNotesError(null);
      setHoldAlertResult(null);
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
      void qc.invalidateQueries({ queryKey: queryKeys.insiden.all });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyelesaikan anomali.',
      );
    },
  });

  const handleToggleAudio = () => {
    const nextMuted = !audioMuted;
    setAudioMuted(nextMuted);
    setGateAudioMuted(nextMuted);
    toast.info(
      nextMuted
        ? 'Suara peringatan gerbang dimatikan (Mute).'
        : 'Suara peringatan gerbang diaktifkan.',
    );
  };

  const handleSelectTransactionForExit = (tx: TransaksiWithRelations) => {
    setActiveTab('keluar');
    setExitError(null);
    setProceedPaymentResult(null);
    setPaymentReceipt(null);
    exitForm.setValue('kode_tiket', tx.kode_tiket, { shouldValidate: true });
    exitForm.setValue('plat_anpr', '', { shouldValidate: false });
  };

  const handleOpenResolveById = (txId: string) => {
    const found = activeTransactions.find((tx) => tx.id_transaksi === txId);
    if (found) {
      setResolveTarget(found);
      setResolveNotes('');
      setResolveNotesError(null);
      setHoldAlertResult(null);
      return;
    }

    if (holdAlertResult && holdAlertResult.id_transaksi === txId) {
      setResolveTarget({
        id_transaksi: holdAlertResult.id_transaksi,
        kode_tiket: holdAlertResult.kode_tiket,
        id_kendaraan: null,
        id_area: '',
        plat_masuk: holdAlertResult.plat_masuk,
        plat_keluar: holdAlertResult.plat_keluar,
        foto_masuk_url: null,
        waktu_masuk: new Date().toISOString(),
        waktu_keluar: null,
        id_petugas_masuk: null,
        id_petugas_keluar: null,
        tarif: 0,
        poin_digunakan: 0,
        poin_didapat: 0,
        status: 'anomali',
      });
      setResolveNotes('');
      setResolveNotesError(null);
      setHoldAlertResult(null);
    }
  };

  const handleSubmitResolve = (tutupTransaksi: boolean) => {
    if (!resolveTarget) return;
    const trimmed = resolveNotes.trim();
    if (trimmed.length < 5) {
      setResolveNotesError(
        'Catatan hasil investigasi petugas wajib diisi minimal 5 karakter.',
      );
      return;
    }
    setResolveNotesError(null);
    resolveAnomalyMutation.mutate({
      idTransaksi: resolveTarget.id_transaksi,
      catatan: trimmed,
      tutupTransaksi,
    });
  };

  const handleEntryQrScan = (decoded: string) => {
    const normalized = decoded.trim().toUpperCase();
    const matchedVehicle = approvedVehicles.find(
      (v) =>
        (v.kode_qr ?? '').toUpperCase() === normalized ||
        toPlatKey(v.plat_nomor) === toPlatKey(normalized),
    );

    if (matchedVehicle) {
      entryForm.setValue('plat_nomor', matchedVehicle.plat_nomor, {
        shouldValidate: true,
      });
      const matchedArea = pickMatchingAreaForVehicle(matchedVehicle, areas);
      if (matchedArea) {
        entryForm.setValue('id_area', matchedArea.id_area, {
          shouldValidate: true,
        });
      }
      setEntryResult(null);
      setEntryError(null);
      setEntryScannerOpen(false);

      const sanction = hasActiveBlockSanction(matchedVehicle);
      if (sanction.blocked) {
        toast.warning(
          `Kendaraan ${matchedVehicle.plat_nomor} memiliki sanksi blokir aktif.`,
        );
      } else if (matchedArea) {
        toast.success(
          `QR cocok: ${matchedVehicle.plat_nomor}, area "${matchedArea.nama}" dipilih otomatis.`,
        );
      } else {
        toast.warning(
          `QR cocok (${matchedVehicle.plat_nomor}), tetapi semua area parkir sedang penuh atau tutup.`,
        );
      }
      return;
    }

    const candidatePlat = normalizePlatNomor(normalized);
    if (isValidPlatIndonesia(candidatePlat)) {
      entryForm.setValue('plat_nomor', candidatePlat, { shouldValidate: true });
      setEntryResult(null);
      setEntryError(null);
      setEntryScannerOpen(false);
      toast.info(`Plat terbaca dari QR: ${candidatePlat}.`);
      return;
    }

    setEntryScannerOpen(false);
    toast.error(
      `QR "${normalized}" tidak cocok dengan kendaraan civitas terdaftar.`,
    );
  };

  const handleExitQrScan = (decoded: string) => {
    const normalized = decoded.trim().toUpperCase();
    const matchedVehicle = approvedVehicles.find(
      (v) => (v.kode_qr ?? '').toUpperCase() === normalized,
    );

    if (matchedVehicle) {
      const matchedTx = activeTransactions.find(
        (tx) =>
          tx.id_kendaraan === matchedVehicle.id_kendaraan ||
          toPlatKey(tx.plat_masuk) === toPlatKey(matchedVehicle.plat_nomor),
      );
      if (matchedTx) {
        exitForm.setValue('kode_tiket', matchedTx.kode_tiket, {
          shouldValidate: true,
        });
        setScannerOpen(false);
        toast.success(
          `QR kendaraan cocok dengan tiket aktif ${matchedTx.kode_tiket}.`,
        );
        return;
      }
      setScannerOpen(false);
      toast.warning(
        `QR kendaraan ${matchedVehicle.plat_nomor} terbaca, tetapi tidak ada tiket parkir aktif.`,
      );
      return;
    }

    exitForm.setValue('kode_tiket', normalized, { shouldValidate: true });
    setScannerOpen(false);
    toast.success(`QR berhasil dipindai: ${normalized}`);
  };

  const filteredTransactions = useMemo(() => {
    const keyword = txSearch.trim().toLowerCase();
    if (!keyword) return activeTransactions;
    return activeTransactions.filter(
      (tx) =>
        tx.kode_tiket.toLowerCase().includes(keyword) ||
        tx.plat_masuk.toLowerCase().includes(keyword) ||
        (tx.kunjungan_tamu?.token_tiket ?? '').toLowerCase().includes(keyword) ||
        (tx.area?.nama ?? '').toLowerCase().includes(keyword),
    );
  }, [activeTransactions, txSearch]);

  const txCounts = useMemo(() => {
    let aktif = 0;
    let menungguBayar = 0;
    let anomali = 0;
    for (const tx of activeTransactions) {
      if (tx.status === 'anomali') anomali += 1;
      else if (tx.status === 'menunggu_pembayaran' || tx.status === 'lunas') {
        menungguBayar += 1;
      } else if (tx.status === 'aktif') {
        aktif += 1;
      }
    }
    return { aktif, menungguBayar, anomali };
  }, [activeTransactions]);

  const isRealtimeLive =
    txRealtimeStatus === 'live' && areaRealtimeStatus === 'live';

  return (
    <div className="space-y-6">
      {/* Header Konsol Gerbang */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
              Konsol Gerbang Parkir ANPR
            </h1>
            <Badge variant="outline">Mode Simulasi ANPR Terkontrol</Badge>
            <Badge variant={isRealtimeLive ? 'success' : 'warning'}>
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 rounded-full',
                  isRealtimeLive ? 'bg-success' : 'bg-warning',
                )}
              />
              <span>
                {isRealtimeLive ? 'Alert Real-Time Aktif' : 'Menghubungkan...'}
              </span>
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Pencatatan kendaraan masuk, penerbitan Karcis Digital QR, serta
            validasi keluar dan deteksi Anti-Ghost Ticket.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleToggleAudio}
          className="min-h-11 shrink-0"
        >
          {audioMuted ? (
            <VolumeX className="size-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Volume2 className="size-4 text-campus-blue" aria-hidden="true" />
          )}
          <span>{audioMuted ? 'Audio Alert: Mute' : 'Audio Alert: Aktif'}</span>
        </Button>
      </div>

      {/* Banner Real-Time Anti-Ghost Ticket */}
      {anomalyTransactions.length > 0 && (
        <Alert variant="destructive" className="border-red-300 bg-red-50 shadow-xs">
          <ShieldAlert className="size-5" aria-hidden="true" />
          <AlertTitle className="text-base font-bold text-red-950">
            PERINGATAN ANTI-GHOST TICKET ({anomalyTransactions.length} Anomali
            Terbuka)
          </AlertTitle>
          <AlertDescription className="mt-2 space-y-2.5 text-red-950">
            <p className="text-sm">
              Sistem menahan palang keluar karena ketidaksesuaian plat tiket
              dengan hasil kamera ANPR keluar. Selesaikan investigasi sebelum
              membuka palang.
            </p>
            <div className="space-y-2">
              {anomalyTransactions.map((tx) => (
                <div
                  key={tx.id_transaksi}
                  className="flex flex-col gap-2 rounded-lg border border-red-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5 text-xs sm:text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-destructive tabular-nums">
                        {tx.kode_tiket}
                      </span>
                      <Badge variant="destructive">
                        <Lock className="size-3" aria-hidden="true" />
                        <span>Palang Terkunci</span>
                      </Badge>
                    </div>
                    <p className="text-foreground tabular-nums">
                      Plat Masuk: <strong>{tx.plat_masuk}</strong> vs ANPR
                      Keluar: <strong>{tx.plat_keluar ?? '-'}</strong> ·{' '}
                      {tx.area?.nama ?? 'Gerbang Keluar'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => handleOpenResolveById(tx.id_transaksi)}
                    className="min-h-10 shrink-0"
                  >
                    <span>Investigasi &amp; Selesaikan</span>
                  </Button>
                </div>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Workspace 2 Kolom */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Kolom Kiri: Operasional Masuk & Keluar */}
        <div className="xl:col-span-7">
          <Tabs
            value={activeTab}
            onValueChange={(val) => {
              setActiveTab(val as 'masuk' | 'keluar');
              setEntryScannerOpen(false);
              setScannerOpen(false);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="masuk" className="min-h-10">
                <ScanLine className="size-4" aria-hidden="true" />
                <span>Gerbang Masuk (ANPR)</span>
              </TabsTrigger>
              <TabsTrigger value="keluar" className="min-h-10">
                <ArrowRightLeft className="size-4" aria-hidden="true" />
                <span>Validasi Keluar &amp; QR</span>
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: GERBANG MASUK */}
            <TabsContent value="masuk" className="space-y-4">
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="text-base text-primary">
                    Simulasi Pembacaan ANPR Masuk
                  </CardTitle>
                  <CardDescription>
                    Masukkan plat nomor kendaraan, pilih area parkir, lalu
                    terbitkan Karcis Digital QR (maksimal 3 langkah).
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  {/* Preset Cepat dari Data DB Nyata */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Preset Cepat ANPR (Data Kendaraan Terdaftar)
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const guestPlate = generateRandomGuestPlate(
                            existingActivePlatKeys,
                          );
                          entryForm.setValue('plat_nomor', guestPlate, {
                            shouldValidate: true,
                          });
                          setEntryResult(null);
                          setEntryError(null);
                        }}
                        className="min-h-9 text-xs text-campus-blue"
                      >
                        <Shuffle className="size-3.5" aria-hidden="true" />
                        <span>Plat Tamu Acak</span>
                      </Button>
                    </div>

                    {approvedVehiclesQuery.isLoading ? (
                      <div className="flex gap-2">
                        <Skeleton className="h-9 w-28" />
                        <Skeleton className="h-9 w-28" />
                      </div>
                    ) : approvedVehicles.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Belum ada kendaraan civitas disetujui di database. Gunakan
                        input manual atau Plat Tamu Acak.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {approvedVehicles.slice(0, 6).map((veh) => {
                          const sanction = hasActiveBlockSanction(veh);
                          return (
                            <button
                              key={veh.id_kendaraan}
                              type="button"
                              onClick={() => {
                                entryForm.setValue('plat_nomor', veh.plat_nomor, {
                                  shouldValidate: true,
                                });
                                setEntryResult(null);
                                setEntryError(null);
                              }}
                              className={cn(
                                'inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                sanction.blocked
                                  ? 'border-red-200 bg-red-50 text-destructive hover:bg-red-100'
                                  : 'border-border bg-muted/50 text-primary hover:bg-muted',
                              )}
                            >
                              <span className="font-mono font-bold tabular-nums">
                                {veh.plat_nomor}
                              </span>
                              {veh.is_ev && (
                                <Zap
                                  className="size-3 text-success"
                                  aria-hidden="true"
                                />
                              )}
                              {sanction.blocked && (
                                <Badge variant="destructive" className="text-[10px]">
                                  Blokir
                                </Badge>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {entryError && (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4" aria-hidden="true" />
                      <AlertTitle>Kendaraan Ditolak Masuk</AlertTitle>
                      <AlertDescription>{entryError}</AlertDescription>
                    </Alert>
                  )}

                  {entryScannerOpen && (
                    <QrCameraScanner
                      title="Pemindai QR Kendaraan Civitas"
                      hint="Arahkan kamera ke QR Kendaraan di HP civitas (menu Kendaraan Saya) atau pilih gambar PNG QR."
                      onScanSuccess={handleEntryQrScan}
                      onClose={() => setEntryScannerOpen(false)}
                    />
                  )}

                  <form
                    noValidate
                    onSubmit={entryForm.handleSubmit((values) => {
                      entryMutation.mutate(values);
                    })}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label htmlFor="entry-plat">
                          Plat Nomor Terbaca Kamera ANPR
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEntryScannerOpen((prev) => !prev)}
                          className="min-h-9"
                        >
                          <QrCode className="size-4" aria-hidden="true" />
                          <span>
                            {entryScannerOpen
                              ? 'Tutup Pemindai'
                              : 'Pindai QR Kendaraan'}
                          </span>
                        </Button>
                      </div>
                      <Input
                        id="entry-plat"
                        type="text"
                        placeholder="Contoh: B 4128 UEU"
                        className="h-11 font-mono text-base font-semibold uppercase tabular-nums"
                        {...entryForm.register('plat_nomor', {
                          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                            e.target.value = e.target.value.toUpperCase();
                          },
                          onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
                            entryForm.setValue(
                              'plat_nomor',
                              normalizePlatNomor(e.target.value),
                              { shouldValidate: true },
                            );
                          },
                        })}
                      />
                      {entryForm.formState.errors.plat_nomor && (
                        <p className="text-xs font-medium text-destructive">
                          {entryForm.formState.errors.plat_nomor.message}
                        </p>
                      )}

                      {/* Status Identifikasi Plat Real-Time */}
                      {toPlatKey(watchedEntryPlat).length >= 3 && (
                        <div className="pt-1">
                          {matchedEntryVehicle ? (
                            matchedEntrySanction.blocked ? (
                              <Alert variant="destructive" className="py-2.5">
                                <AlertTriangle
                                  className="size-4"
                                  aria-hidden="true"
                                />
                                <AlertDescription className="text-xs">
                                  Sanksi Blokir Aktif:{' '}
                                  {matchedEntrySanction.alasan ??
                                    'Akses gerbang ditahan oleh Admin.'}
                                </AlertDescription>
                              </Alert>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
                                <CheckCircle2
                                  className="size-4 shrink-0 text-success"
                                  aria-hidden="true"
                                />
                                <span>
                                  <strong>Civitas Terdaftar:</strong>{' '}
                                  {matchedEntryVehicle.pemilik?.nama ?? 'Pemilik'} (
                                  {JENIS_KENDARAAN_LABELS[matchedEntryVehicle.jenis]}
                                  )
                                </span>
                                {matchedEntryVehicle.is_ev && (
                                  <Badge variant="success">Kendaraan Listrik</Badge>
                                )}
                              </div>
                            )
                          ) : (
                            <div className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-slate-800">
                              <Camera
                                className="size-4 shrink-0 text-campus-blue"
                                aria-hidden="true"
                              />
                              <span>
                                Plat belum terdaftar sebagai civitas. Sistem akan
                                mencatatnya sebagai <strong>Kunjungan Tamu</strong>.
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="entry-area">Area Parkir Tujuan</Label>
                      {isAreasLoading ? (
                        <Skeleton className="h-11 w-full" />
                      ) : (
                        <Controller
                          control={entryForm.control}
                          name="id_area"
                          render={({ field }) => (
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                            >
                              <SelectTrigger id="entry-area" className="h-11">
                                <SelectValue placeholder="Pilih area parkir..." />
                              </SelectTrigger>
                              <SelectContent>
                                {areas.map((area) => {
                                  const avail = Math.max(
                                    0,
                                    area.kapasitas - area.slot_terisi,
                                  );
                                  const disabled =
                                    area.status === 'tutup' || avail === 0;
                                  return (
                                    <SelectItem
                                      key={area.id_area}
                                      value={area.id_area}
                                      disabled={disabled}
                                    >
                                      {area.nama} ({JENIS_AREA_LABELS[area.jenis_kendaraan]}) - Sisa{' '}
                                      {avail}/{area.kapasitas}
                                      {area.status === 'tutup'
                                        ? ' [Tutup]'
                                        : avail === 0
                                          ? ' [Penuh]'
                                          : ''}
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      )}
                      {entryForm.formState.errors.id_area && (
                        <p className="text-xs font-medium text-destructive">
                          {entryForm.formState.errors.id_area.message}
                        </p>
                      )}
                    </div>

                    {/* Field Tambahan Ringkas untuk Tamu */}
                    {!matchedEntryVehicle && (
                      <div className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-muted/20 p-3.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="nama-tamu">
                            Nama Tamu (Opsional)
                          </Label>
                          <Input
                            id="nama-tamu"
                            type="text"
                            placeholder="Nama pengunjung tamu"
                            className="h-11"
                            {...entryForm.register('nama_tamu')}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="tujuan-tamu">
                            Tujuan Kunjungan (Opsional)
                          </Label>
                          <Input
                            id="tujuan-tamu"
                            type="text"
                            placeholder="Contoh: Gedung Kemala / BAAK"
                            className="h-11"
                            {...entryForm.register('tujuan')}
                          />
                        </div>
                      </div>
                    )}

                    <GatePhotoCapture
                      value={entryPhoto}
                      onChange={setEntryPhoto}
                    />

                    <Button
                      type="submit"
                      disabled={entryMutation.isPending}
                      className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
                    >
                      {entryMutation.isPending ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <QrCode className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {entryMutation.isPending
                          ? 'Memproses Gerbang Masuk...'
                          : 'Catat Masuk & Terbitkan Karcis QR'}
                      </span>
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Hasil Karcis Digital QR Baru Terbit (T-01) */}
              {entryResult && (
                <div className="space-y-3">
                  <Alert variant="success">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <AlertTitle>
                      Kendaraan Masuk Tercatat ({entryResult.kode_tiket})
                    </AlertTitle>
                    <AlertDescription className="tabular-nums">
                      Slot terisi pada <strong>{entryResult.nama_area}</strong>{' '}
                      bertambah menjadi{' '}
                      <strong>
                        {entryResult.slot_terisi} / {entryResult.kapasitas}
                      </strong>
                      .
                    </AlertDescription>
                  </Alert>

                  <QrTicketCard
                    title={`Karcis Digital ${entryResult.kode_tiket}`}
                    subtitle={
                      entryResult.tipe_pengunjung === 'civitas'
                        ? 'Pengunjung Civitas Akademika'
                        : 'Pengunjung Tamu Kampus'
                    }
                    code={entryResult.kode_tiket}
                    qrValue={
                      entryResult.token_tiket && typeof window !== 'undefined'
                        ? `${window.location.origin}/tamu/tiket/${encodeURIComponent(entryResult.token_tiket)}`
                        : undefined
                    }
                    downloadFileName={`tiket-${entryResult.kode_tiket}`}
                    metadata={[
                      { label: 'Plat Nomor', value: entryResult.plat_masuk },
                      { label: 'Area Parkir', value: entryResult.nama_area },
                      {
                        label: 'Waktu Masuk',
                        value: formatTanggalWIB(entryResult.waktu_masuk),
                      },
                      {
                        label: 'Tarif Flat',
                        value: formatRupiah(entryResult.tarif),
                      },
                      ...(entryResult.token_tiket
                        ? [
                            {
                              label: 'Token Tiket Tamu',
                              value: entryResult.token_tiket,
                            },
                          ]
                        : []),
                    ]}
                  />

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEntryResult(null)}
                    className="min-h-11 w-full"
                  >
                    Catat Kendaraan Berikutnya
                  </Button>
                </div>
              )}
            </TabsContent>

            {/* TAB 2: VALIDASI KELUAR & ANTI-GHOST TICKET */}
            <TabsContent value="keluar" className="space-y-4">
              <Card>
                <CardHeader className="pb-4">
                  <CardTitle className="text-base text-primary">
                    Validasi Keluar &amp; Deteksi Anti-Ghost Ticket
                  </CardTitle>
                  <CardDescription>
                    Pindai QR Karcis Digital (atau pilih transaksi aktif), lalu
                    masukkan plat fisik pembacaan kamera ANPR keluar.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {exitError && (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4" aria-hidden="true" />
                      <AlertTitle>Validasi Keluar Ditolak</AlertTitle>
                      <AlertDescription>{exitError}</AlertDescription>
                    </Alert>
                  )}

                  {scannerOpen && (
                    <QrCameraScanner
                      onScanSuccess={handleExitQrScan}
                      onClose={() => setScannerOpen(false)}
                    />
                  )}

                  <form
                    noValidate
                    onSubmit={exitForm.handleSubmit((values) => {
                      validateExitMutation.mutate(values);
                    })}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label htmlFor="exit-kode">
                          Kode Tiket / Token Tamu (QR)
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setScannerOpen((prev) => !prev)}
                          className="min-h-9"
                        >
                          <QrCode className="size-4" aria-hidden="true" />
                          <span>
                            {scannerOpen
                              ? 'Tutup Pemindai'
                              : 'Pindai QR Kamera / File'}
                          </span>
                        </Button>
                      </div>
                      <Input
                        id="exit-kode"
                        type="text"
                        placeholder="Contoh: SP-2026-0004 atau TM-DEMO-UEU001"
                        className="h-11 font-mono uppercase tabular-nums"
                        {...exitForm.register('kode_tiket', {
                          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                            e.target.value = e.target.value.toUpperCase();
                          },
                        })}
                      />
                      {exitForm.formState.errors.kode_tiket && (
                        <p className="text-xs font-medium text-destructive">
                          {exitForm.formState.errors.kode_tiket.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="exit-plat">
                        Plat Nomor Fisik (ANPR Gerbang Keluar)
                      </Label>
                      <Input
                        id="exit-plat"
                        type="text"
                        placeholder="Contoh: B 1745 KJB"
                        className="h-11 font-mono text-base font-semibold uppercase tabular-nums"
                        {...exitForm.register('plat_anpr', {
                          onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                            e.target.value = e.target.value.toUpperCase();
                          },
                          onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
                            exitForm.setValue(
                              'plat_anpr',
                              normalizePlatNomor(e.target.value),
                              { shouldValidate: true },
                            );
                          },
                        })}
                      />
                      {exitForm.formState.errors.plat_anpr && (
                        <p className="text-xs font-medium text-destructive">
                          {exitForm.formState.errors.plat_anpr.message}
                        </p>
                      )}

                      {matchedExitTransaction && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              exitForm.setValue(
                                'plat_anpr',
                                matchedExitTransaction.plat_masuk,
                                { shouldValidate: true },
                              );
                            }}
                            className="min-h-9 text-xs"
                          >
                            <CheckCircle2
                              className="size-3.5 text-success"
                              aria-hidden="true"
                            />
                            <span>
                              Samakan Plat Tiket ({matchedExitTransaction.plat_masuk})
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              exitForm.setValue(
                                'plat_anpr',
                                buildMismatchPlate(
                                  matchedExitTransaction.plat_masuk,
                                ),
                                { shouldValidate: true },
                              );
                            }}
                            className="min-h-9 border-red-200 text-xs text-destructive hover:bg-red-50 hover:text-destructive"
                          >
                            <ShieldAlert
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            <span>Uji Mismatch (Anti-Ghost)</span>
                          </Button>
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      variant="navy"
                      disabled={validateExitMutation.isPending}
                      className="min-h-11 w-full"
                    >
                      {validateExitMutation.isPending ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ScanLine className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {validateExitMutation.isPending
                          ? 'Memvalidasi Tiket & Plat...'
                          : 'Validasi Tiket & Plat Keluar'}
                      </span>
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Hasil Validasi Cocok -> Konfirmasi Pembayaran & Buka Palang */}
              {proceedPaymentResult && (
                <Card className="border-emerald-200 bg-emerald-50/40">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base text-primary">
                        Plat Cocok: Siap Pembayaran Keluar
                      </CardTitle>
                      <Badge variant="success">PROCEED_PAYMENT</Badge>
                    </div>
                    <CardDescription>
                      {proceedPaymentResult.pesan}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <dl className="grid grid-cols-1 gap-2.5 rounded-lg border border-border bg-card p-3.5 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Kode Tiket &amp; Plat
                        </dt>
                        <dd className="font-mono font-bold text-primary tabular-nums">
                          {proceedPaymentResult.kode_tiket} ·{' '}
                          {proceedPaymentResult.plat_masuk}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Area &amp; Durasi
                        </dt>
                        <dd className="font-medium text-foreground tabular-nums">
                          {proceedPaymentResult.nama_area} ·{' '}
                          {formatDurasiParkir(proceedPaymentResult.waktu_masuk)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Tagihan Tarif Flat
                        </dt>
                        <dd className="font-heading text-lg font-bold text-primary tabular-nums">
                          {formatRupiah(proceedPaymentResult.tarif)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Eco-Point Pemilik
                        </dt>
                        <dd className="font-medium text-foreground tabular-nums">
                          {proceedPaymentResult.owner_eco_points} poin{' '}
                          {proceedPaymentResult.is_ev ? '(EV +20 poin)' : ''}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <Button
                        type="button"
                        variant="success"
                        disabled={confirmPaymentMutation.isPending}
                        onClick={() =>
                          confirmPaymentMutation.mutate({
                            idTransaksi: proceedPaymentResult.id_transaksi,
                            metode: 'tunai',
                            pakaiEcoPoint: false,
                          })
                        }
                        className="min-h-11 flex-1"
                      >
                        {confirmPaymentMutation.isPending ? (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Banknote className="size-4" aria-hidden="true" />
                        )}
                        <span>Konfirmasi Tunai &amp; Buka Palang</span>
                      </Button>

                      <Button
                        type="button"
                        variant="default"
                        disabled={confirmPaymentMutation.isPending}
                        onClick={() =>
                          confirmPaymentMutation.mutate({
                            idTransaksi: proceedPaymentResult.id_transaksi,
                            metode: 'qris',
                            pakaiEcoPoint: false,
                          })
                        }
                        className="min-h-11 flex-1"
                      >
                        <QrCode className="size-4" aria-hidden="true" />
                        <span>Konfirmasi QRIS Sandbox</span>
                      </Button>

                      {proceedPaymentResult.can_redeem_eco_point && (
                        <Button
                          type="button"
                          variant="navy"
                          disabled={confirmPaymentMutation.isPending}
                          onClick={() =>
                            confirmPaymentMutation.mutate({
                              idTransaksi: proceedPaymentResult.id_transaksi,
                              metode: 'eco_point',
                              pakaiEcoPoint: true,
                            })
                          }
                          className="min-h-11 w-full"
                        >
                          <Leaf className="size-4" aria-hidden="true" />
                          <span>
                            Tukar {proceedPaymentResult.eco_point_threshold}{' '}
                            Eco-Point (Gratis Rp0) &amp; Buka Palang
                          </span>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Struk Palang Dibuka (OPEN_GATE) */}
              {paymentReceipt && (
                <Alert variant="success">
                  <LockOpen className="size-4" aria-hidden="true" />
                  <AlertTitle>
                    Palang Dibuka ({paymentReceipt.gate_action}) ·{' '}
                    {paymentReceipt.kode_tiket}
                  </AlertTitle>
                  <AlertDescription className="mt-2 space-y-2">
                    <p className="tabular-nums">
                      Metode:{' '}
                      <strong>
                        {METODE_PEMBAYARAN_LABELS[paymentReceipt.metode]}
                      </strong>{' '}
                      · Dibayar:{' '}
                      <strong>
                        {formatRupiah(paymentReceipt.jumlah_dibayar)}
                      </strong>
                      {paymentReceipt.poin_didapat > 0
                        ? ` · Bonus +${paymentReceipt.poin_didapat} Eco-Point`
                        : ''}
                      {paymentReceipt.poin_digunakan > 0
                        ? ` · Ditukar ${paymentReceipt.poin_digunakan} Eco-Point`
                        : ''}
                    </p>
                    <p className="text-xs tabular-nums">
                      Waktu keluar: {formatTanggalWIB(paymentReceipt.waktu_keluar)}{' '}
                      · Sisa terisi area: {paymentReceipt.slot_terisi}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPaymentReceipt(null);
                        exitForm.reset();
                      }}
                      className="min-h-10"
                    >
                      Validasi Kendaraan Berikutnya
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>
          </Tabs>
        </div>

        {/* Kolom Kanan: Daftar Transaksi Aktif & Anomali Real-Time */}
        <div className="xl:col-span-5">
          <Card className="h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base text-primary">
                    Kendaraan di Dalam Area
                  </CardTitle>
                  <CardDescription>
                    Klik Proses Keluar untuk mengisi form validasi gerbang.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Muat ulang daftar transaksi aktif"
                  onClick={() => {
                    void activeTransactionsQuery.refetch();
                  }}
                  className="size-10"
                >
                  <RefreshCw
                    className={cn(
                      'size-4',
                      activeTransactionsQuery.isFetching && 'animate-spin',
                    )}
                    aria-hidden="true"
                  />
                </Button>
              </div>

              {/* Ringkasan Status */}
              <div className="flex flex-wrap gap-2 pt-2">
                <Badge variant="outline" className="tabular-nums">
                  Aktif: {txCounts.aktif}
                </Badge>
                <Badge variant="warning" className="tabular-nums">
                  Menunggu Bayar: {txCounts.menungguBayar}
                </Badge>
                <Badge
                  variant={txCounts.anomali > 0 ? 'destructive' : 'outline'}
                  className="tabular-nums"
                >
                  Anomali: {txCounts.anomali}
                </Badge>
              </div>

              <div className="relative pt-2">
                <Search
                  className="pointer-events-none absolute left-3 top-5.5 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Cari plat nomor, kode tiket, atau token tamu"
                  placeholder="Cari plat, kode tiket, atau area..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="h-11 pl-9"
                />
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {activeTransactionsQuery.isError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertDescription>
                    {activeTransactionsQuery.error instanceof Error
                      ? activeTransactionsQuery.error.message
                      : 'Gagal memuat transaksi aktif.'}
                  </AlertDescription>
                </Alert>
              )}

              {activeTransactionsQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : filteredTransactions.length === 0 ? (
                <EmptyState
                  icon={ScanLine}
                  title="Tidak Ada Transaksi Aktif"
                  description={
                    txSearch
                      ? 'Tidak ada transaksi aktif yang cocok dengan pencarian Anda.'
                      : 'Belum ada kendaraan yang tercatat berada di dalam area parkir.'
                  }
                />
              ) : (
                <ul className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                  {filteredTransactions.map((tx) => {
                    const isAnomaly = tx.status === 'anomali';
                    return (
                      <li
                        key={tx.id_transaksi}
                        className={cn(
                          'space-y-2 rounded-lg border p-3.5',
                          isAnomaly
                            ? 'border-red-300 bg-red-50/70'
                            : 'border-border bg-card',
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-heading text-sm font-bold text-primary tabular-nums">
                                {tx.plat_masuk}
                              </span>
                              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                {tx.kode_tiket}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {tx.area?.nama ?? 'Area Kampus'} ·{' '}
                              {tx.kunjungan_tamu
                                ? `Tamu (${tx.kunjungan_tamu.nama})`
                                : tx.kendaraan?.merek ?? 'Civitas'}
                            </p>
                          </div>
                          <StatusBadge kind="transaksi" value={tx.status} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock3 className="size-3.5" aria-hidden="true" />
                            <span>
                              Masuk {formatWaktuWIB(tx.waktu_masuk)} (
                              {formatDurasiParkir(tx.waktu_masuk)})
                            </span>
                          </span>

                          {isAnomaly ? (
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={() => setResolveTarget(tx)}
                              className="min-h-9"
                            >
                              Selesaikan Anomali
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleSelectTransactionForExit(tx)}
                              className="min-h-9"
                            >
                              Proses Keluar
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal Peringatan Keras Anti-Ghost Ticket (HOLD_GATE) */}
      <Dialog
        open={Boolean(holdAlertResult)}
        onOpenChange={(open) => {
          if (!open) setHoldAlertResult(null);
        }}
      >
        <DialogContent className="max-w-xl border-red-300">
          <DialogHeader>
            <div className="mb-1 flex size-11 items-center justify-center rounded-lg bg-red-100 text-destructive">
              <ShieldAlert className="size-6" aria-hidden="true" />
            </div>
            <DialogTitle className="text-lg text-destructive">
              ANOMALI ANTI-GHOST TICKET (PALANG DITAHAN)
            </DialogTitle>
            <DialogDescription>
              {holdAlertResult?.pesan ??
                'Plat nomor pada karcis digital tidak cocok dengan pembacaan kamera ANPR gerbang keluar.'}
            </DialogDescription>
          </DialogHeader>

          {holdAlertResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-red-200 bg-red-50/70 p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-red-900">
                    Plat pada Karcis Masuk
                  </p>
                  <p className="mt-0.5 break-words font-mono text-lg font-bold text-primary tabular-nums">
                    {holdAlertResult.plat_masuk}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-red-900">
                    Plat ANPR Gerbang Keluar
                  </p>
                  <p className="mt-0.5 break-words font-mono text-lg font-bold text-destructive tabular-nums">
                    {holdAlertResult.plat_keluar}
                  </p>
                </div>
              </div>

              <div className="break-words rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                Tiket <strong>{holdAlertResult.kode_tiket}</strong> otomatis
                ditandai <strong>ANOMALI</strong>. Entri pelanggaran
                (anti_ghost_mismatch) dan insiden telah dicatat ke database.
              </div>
            </div>
          )}

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled
              className="h-auto min-h-11 w-full whitespace-normal border-red-200 py-2 text-center text-destructive opacity-100 sm:w-auto"
            >
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              <span>Buka Palang Terkunci (HOLD_GATE)</span>
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto"
              onClick={() => {
                if (holdAlertResult) {
                  handleOpenResolveById(holdAlertResult.id_transaksi);
                }
              }}
            >
              Investigasi &amp; Selesaikan Anomali
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Investigasi & Resolusi Anomali */}
      <Dialog
        open={Boolean(resolveTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setResolveTarget(null);
            setResolveNotes('');
            setResolveNotesError(null);
          }
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Investigasi &amp; Resolusi Anomali{' '}
              {resolveTarget?.kode_tiket ?? ''}
            </DialogTitle>
            <DialogDescription>
              Verifikasi fisik kendaraan dan STNK sebelum membuka penguncian
              transaksi anomali.
            </DialogDescription>
          </DialogHeader>

          {resolveTarget && (
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Plat Masuk</dt>
                  <dd className="break-words font-mono font-bold text-primary tabular-nums">
                    {resolveTarget.plat_masuk}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    Plat ANPR Keluar
                  </dt>
                  <dd className="break-words font-mono font-bold text-destructive tabular-nums">
                    {resolveTarget.plat_keluar ?? '-'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Area Parkir</dt>
                  <dd className="break-words font-medium text-foreground">
                    {resolveTarget.area?.nama ?? 'Area Kampus'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Waktu Masuk</dt>
                  <dd className="break-words font-medium text-foreground tabular-nums">
                    {formatTanggalWIB(resolveTarget.waktu_masuk)}
                  </dd>
                </div>
              </dl>

              {resolveTarget.foto_masuk_url && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Foto Tangkapan Kamera Saat Masuk
                  </p>
                  <EntryCapturePreview
                    filePath={resolveTarget.foto_masuk_url}
                    platNomor={resolveTarget.plat_masuk}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="catatan-resolusi">
                  Catatan Investigasi Petugas (Wajib Diisi)
                </Label>
                <Textarea
                  id="catatan-resolusi"
                  placeholder="Contoh: Kesalahan pembacaan karakter plat oleh kamera ANPR, STNK fisik cocok dengan B 1745 KJB."
                  value={resolveNotes}
                  onChange={(e) => {
                    setResolveNotes(e.target.value);
                    if (resolveNotesError) setResolveNotesError(null);
                  }}
                />
                {resolveNotesError && (
                  <p className="text-xs font-medium text-destructive">
                    {resolveNotesError}
                  </p>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={resolveAnomalyMutation.isPending}
              onClick={() => handleSubmitResolve(false)}
              className="h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto"
            >
              {resolveAnomalyMutation.isPending && (
                <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              )}
              <span>Lanjutkan ke Pembayaran</span>
            </Button>
            <Button
              type="button"
              variant="navy"
              disabled={resolveAnomalyMutation.isPending}
              onClick={() => handleSubmitResolve(true)}
              className="h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto"
            >
              {resolveAnomalyMutation.isPending && (
                <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              )}
              <span>Tutup Transaksi &amp; Bebaskan Slot</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
