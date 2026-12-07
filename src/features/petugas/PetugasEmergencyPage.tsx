import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  LifeBuoy,
  Loader2,
  LockOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/EmptyState';
import { EntryCapturePreview } from '@/components/shared/EntryCapturePreview';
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
import { Textarea } from '@/components/ui/textarea';
import { playSuccessGateSound } from '@/features/petugas/alertAudio';
import {
  formatDurasiParkir,
  formatTanggalWIB,
  formatWaktuWIB,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  JENIS_KENDARAAN_LABELS,
  STATUS_INSIDEN_LABELS,
  type EmergencyExitResult,
  type JenisKendaraan,
  type StatusInsiden,
  type StatusTransaksi,
} from '@/types/domain';

interface EmergencySearchTx {
  id_transaksi: string;
  kode_tiket: string;
  plat_masuk: string;
  foto_masuk_url: string | null;
  waktu_masuk: string;
  tarif: number;
  status: StatusTransaksi;
  area: {
    id_area: string;
    nama: string;
  } | null;
  kendaraan: {
    id_kendaraan: string;
    plat_nomor: string;
    jenis: JenisKendaraan;
    is_ev: boolean;
    merek: string;
    warna: string;
    pemilik: {
      id_pengguna: string;
      nama: string;
      username: string;
      email: string;
    } | null;
  } | null;
  kunjungan_tamu: {
    id_kunjungan: string;
    nama: string;
    tujuan: string;
    token_tiket: string;
  } | null;
}

interface EmergencyIncidentHistory {
  id_insiden: string;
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
    waktu_keluar: string | null;
  } | null;
  kendaraan: {
    plat_nomor: string;
    merek: string;
  } | null;
}

export default function PetugasEmergencyPage() {
  const qc = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [checkPlateMatch, setCheckPlateMatch] = useState(false);
  const [checkStnkPhysical, setCheckStnkPhysical] = useState(false);
  const [catatanStnk, setCatatanStnk] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<EmergencyExitResult | null>(null);

  const activeQuery = useQuery<EmergencySearchTx[]>({
    queryKey: [...queryKeys.transaksi.active, 'emergency'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transaksi_parkir')
        .select(
          `
          id_transaksi,
          kode_tiket,
          plat_masuk,
          foto_masuk_url,
          waktu_masuk,
          tarif,
          status,
          area:area_parkir(id_area, nama),
          kendaraan(
            id_kendaraan,
            plat_nomor,
            jenis,
            is_ev,
            merek,
            warna,
            pemilik:pengguna!kendaraan_id_pemilik_fkey(id_pengguna, nama, username, email)
          ),
          kunjungan_tamu(id_kunjungan, nama, tujuan, token_tiket)
        `,
        )
        .in('status', ['aktif', 'menunggu_pembayaran'])
        .order('waktu_masuk', { ascending: false });

      if (error) throw new Error(error.message);
      return (data as unknown as EmergencySearchTx[] | null) ?? [];
    },
  });

  const historyQuery = useQuery<EmergencyIncidentHistory[]>({
    queryKey: [...queryKeys.insiden.all, 'emergency_hp_mati'],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('insiden')
        .select(
          `
          id_insiden,
          deskripsi,
          status,
          catatan,
          created_at,
          pelapor:pengguna!insiden_id_pelapor_fkey(nama, username),
          transaksi:transaksi_parkir(kode_tiket, plat_masuk, waktu_keluar),
          kendaraan(plat_nomor, merek)
        `,
        )
        .eq('jenis', 'emergency_hp_mati')
        .order('created_at', { ascending: false })
        .limit(15);

      if (error) throw new Error(error.message);
      return (data as unknown as EmergencyIncidentHistory[] | null) ?? [];
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel('siparkir-petugas-emergency')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi_parkir' },
        () => {
          void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
          void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  const activeTransactions = activeQuery.data ?? [];

  const filteredTransactions = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) return activeTransactions;

    return activeTransactions.filter((tx) => {
      const nim = tx.kendaraan?.pemilik?.username ?? '';
      const ownerName = tx.kendaraan?.pemilik?.nama ?? '';
      const guestName = tx.kunjungan_tamu?.nama ?? '';
      const guestToken = tx.kunjungan_tamu?.token_tiket ?? '';
      return (
        tx.plat_masuk.toLowerCase().includes(keyword) ||
        tx.kode_tiket.toLowerCase().includes(keyword) ||
        nim.toLowerCase().includes(keyword) ||
        ownerName.toLowerCase().includes(keyword) ||
        guestName.toLowerCase().includes(keyword) ||
        guestToken.toLowerCase().includes(keyword)
      );
    });
  }, [activeTransactions, searchTerm]);

  const selectedTx = useMemo(
    () =>
      activeTransactions.find((tx) => tx.id_transaksi === selectedTxId) ?? null,
    [activeTransactions, selectedTxId],
  );

  const handleSelectTx = (tx: EmergencySearchTx) => {
    setSelectedTxId(tx.id_transaksi);
    setCheckPlateMatch(false);
    setCheckStnkPhysical(false);
    setCatatanStnk('');
    setFormError(null);
    setLastResult(null);
  };

  const emergencyMutation = useMutation({
    mutationFn: async (params: { idTransaksi: string; catatan: string }) => {
      const { data, error } = await supabase.rpc('rpc_emergency_exit', {
        p_id_transaksi: params.idTransaksi,
        p_catatan_stnk: params.catatan,
      });

      if (error) throw new Error(error.message);
      return data as unknown as EmergencyExitResult;
    },
    onSuccess: (result) => {
      playSuccessGateSound();
      setLastResult(result);
      setSelectedTxId(null);
      setCheckPlateMatch(false);
      setCheckStnkPhysical(false);
      setCatatanStnk('');
      setFormError(null);
      toast.success(result.pesan);
      void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
      void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
      void qc.invalidateQueries({ queryKey: queryKeys.insiden.all });
    },
    onError: (err) => {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyelesaikan transaksi darurat.';
      setFormError(msg);
      toast.error(msg);
    },
  });

  const handleCompleteEmergency = () => {
    if (!selectedTx) {
      setFormError('Pilih transaksi aktif pada Langkah 1 terlebih dahulu.');
      return;
    }
    if (!checkPlateMatch || !checkStnkPhysical) {
      setFormError(
        'Centang kedua checklist verifikasi fisik kendaraan dan STNK asli terlebih dahulu.',
      );
      return;
    }
    const trimmed = catatanStnk.trim();
    if (trimmed.length < 5) {
      setFormError('Catatan verifikasi STNK fisik wajib diisi minimal 5 karakter.');
      return;
    }

    setFormError(null);
    emergencyMutation.mutate({
      idTransaksi: selectedTx.id_transaksi,
      catatan: trimmed,
    });
  };

  const currentStep = !selectedTx
    ? 1
    : checkPlateMatch && checkStnkPhysical && catatanStnk.trim().length >= 5
      ? 3
      : 2;

  const incidents = historyQuery.data ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
              Bantuan Darurat HP Mati / Tiket Hilang
            </h1>
            <Badge variant="outline">KF-06 · Maks. 3 Langkah</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Verifikasi visual foto tangkapan gerbang masuk dan STNK fisik untuk
            mengeluarkan kendaraan secara aman saat ponsel pengguna mati.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={activeQuery.isFetching}
          onClick={() => {
            void activeQuery.refetch();
            void historyQuery.refetch();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn('size-4', activeQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Peringatan Privasi NKF-02 */}
      <Alert variant="info">
        <ShieldCheck className="size-4" aria-hidden="true" />
        <AlertTitle>Perlindungan Privasi Data Pos Petugas (NKF-02)</AlertTitle>
        <AlertDescription>
          Identitas pemilik dan foto tangkapan gerbang hanya ditampilkan untuk
          verifikasi langsung di pos petugas dan dilarang diekspose ke layar publik.
        </AlertDescription>
      </Alert>

      {/* Indikator 3 Langkah Operasional */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {[
          { step: 1, label: '1. Cari Transaksi (NIM / Plat / Tiket)' },
          { step: 2, label: '2. Verifikasi Foto Masuk & STNK Fisik' },
          { step: 3, label: '3. Buka Palang Darurat & Catat Insiden' },
        ].map((item) => {
          const isReached = currentStep >= item.step;
          return (
            <div
              key={item.step}
              className={cn(
                'flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-semibold sm:text-sm',
                isReached
                  ? 'border-primary/30 bg-accent text-primary'
                  : 'border-border bg-card text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                  isReached
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {item.step}
              </span>
              <span className="truncate">{item.label}</span>
            </div>
          );
        })}
      </div>

      {lastResult && (
        <Alert variant="success">
          <LockOpen className="size-4" aria-hidden="true" />
          <AlertTitle>
            Palang Darurat Dibuka ({lastResult.gate_action}) ·{' '}
            {lastResult.kode_tiket}
          </AlertTitle>
          <AlertDescription className="mt-1 space-y-1 tabular-nums">
            <p>{lastResult.pesan}</p>
            <p className="text-xs">
              Waktu keluar: {formatTanggalWIB(lastResult.waktu_keluar)} · Slot
              terisi area menjadi: {lastResult.slot_terisi}
              {lastResult.poin_didapat > 0
                ? ` · Bonus EV: +${lastResult.poin_didapat} Eco-Point`
                : ''}
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Workspace 2 Kolom: Langkah 1 (Kiri) + Langkah 2 & 3 (Kanan) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LANGKAH 1: Pencarian Transaksi Aktif */}
        <Card className="xl:col-span-5">
          <CardHeader className="space-y-3 pb-3">
            <div>
              <CardTitle className="text-base text-primary">
                Langkah 1: Cari Transaksi Aktif
              </CardTitle>
              <CardDescription>
                Cari berdasarkan NIM/NIP civitas, nama pemilik/tamu, plat nomor,
                atau kode tiket.
              </CardDescription>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari NIM, NIP, plat nomor, atau kode tiket"
                placeholder="Ketik NIM/NIP, plat (B 4128 UEU), atau SP-..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 pl-9"
              />
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {activeQuery.isError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>
                  {activeQuery.error instanceof Error
                    ? activeQuery.error.message
                    : 'Gagal memuat transaksi aktif.'}
                </AlertDescription>
              </Alert>
            )}

            {activeQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : filteredTransactions.length === 0 ? (
              <EmptyState
                icon={LifeBuoy}
                title="Tidak Ada Transaksi Aktif"
                description={
                  searchTerm
                    ? 'Tidak ditemukan transaksi aktif yang sesuai dengan kata kunci Anda.'
                    : 'Belum ada kendaraan aktif atau menunggu pembayaran saat ini.'
                }
              />
            ) : (
              <ul className="max-h-[520px] space-y-2.5 overflow-y-auto pr-1">
                {filteredTransactions.map((tx) => {
                  const isSelected = tx.id_transaksi === selectedTxId;
                  const ownerLabel = tx.kendaraan?.pemilik
                    ? `${tx.kendaraan.pemilik.nama} (${tx.kendaraan.pemilik.username})`
                    : tx.kunjungan_tamu
                      ? `Tamu: ${tx.kunjungan_tamu.nama}`
                      : 'Pengunjung';

                  return (
                    <li
                      key={tx.id_transaksi}
                      className={cn(
                        'space-y-2 rounded-lg border p-3.5 transition-colors',
                        isSelected
                          ? 'border-campus-blue bg-accent/60'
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
                          <p className="mt-0.5 truncate text-xs font-medium text-foreground">
                            {ownerLabel}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {tx.area?.nama ?? 'Area Kampus'} · Masuk{' '}
                            {formatWaktuWIB(tx.waktu_masuk)}
                          </p>
                        </div>
                        <StatusBadge kind="transaksi" value={tx.status} />
                      </div>

                      <Button
                        type="button"
                        variant={isSelected ? 'navy' : 'outline'}
                        size="sm"
                        onClick={() => handleSelectTx(tx)}
                        className="min-h-10 w-full"
                      >
                        {isSelected ? 'Sedang Diverifikasi' : 'Verifikasi Transaksi'}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* LANGKAH 2 & 3: Verifikasi Visual, Checklist STNK & Buka Palang Darurat */}
        <Card className="xl:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="text-base text-primary">
              Langkah 2 &amp; 3: Verifikasi Foto Masuk, STNK Fisik &amp; Selesaikan
            </CardTitle>
            <CardDescription>
              Cocokkan kendaraan fisik dengan foto tangkapan gerbang masuk dan
              periksa STNK asli sebelum membuka palang darurat.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            {!selectedTx ? (
              <EmptyState
                icon={ClipboardCheck}
                title="Pilih Transaksi di Langkah 1"
                description="Klik tombol Verifikasi Transaksi pada daftar sebelah kiri untuk menampilkan foto kamera masuk dan formulir checklist STNK fisik."
              />
            ) : (
              <>
                {formError && (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    <AlertTitle>Verifikasi Belum Lengkap</AlertTitle>
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                )}

                <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Kode Tiket &amp; Plat Masuk
                    </dt>
                    <dd className="flex flex-wrap items-center gap-2 font-heading font-bold text-primary tabular-nums">
                      <span>{selectedTx.plat_masuk}</span>
                      <span className="font-mono text-xs font-medium text-muted-foreground">
                        ({selectedTx.kode_tiket})
                      </span>
                      {selectedTx.kendaraan?.is_ev && (
                        <Badge variant="success">
                          <Zap className="size-3" aria-hidden="true" />
                          <span>EV</span>
                        </Badge>
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Pemilik / Tamu
                    </dt>
                    <dd className="font-medium text-foreground">
                      {selectedTx.kendaraan?.pemilik ? (
                        <span className="tabular-nums">
                          {selectedTx.kendaraan.pemilik.nama} (
                          {selectedTx.kendaraan.pemilik.username})
                        </span>
                      ) : selectedTx.kunjungan_tamu ? (
                        <span>
                          {selectedTx.kunjungan_tamu.nama} (Tamu)
                        </span>
                      ) : (
                        'Pengunjung Terdaftar'
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Area &amp; Kendaraan
                    </dt>
                    <dd className="text-foreground">
                      {selectedTx.area?.nama ?? 'Area Kampus'}
                      {selectedTx.kendaraan
                        ? ` · ${JENIS_KENDARAAN_LABELS[selectedTx.kendaraan.jenis]} (${selectedTx.kendaraan.merek})`
                        : ''}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Waktu Masuk &amp; Durasi
                    </dt>
                    <dd className="inline-flex items-center gap-1.5 text-foreground tabular-nums">
                      <Clock3 className="size-3.5 text-campus-blue" aria-hidden="true" />
                      <span>
                        {formatTanggalWIB(selectedTx.waktu_masuk)} (
                        {formatDurasiParkir(selectedTx.waktu_masuk)})
                      </span>
                    </dd>
                  </div>
                </dl>

                {/* Foto Kamera Gerbang Masuk via Signed URL */}
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-foreground">
                    Foto Tangkapan Kamera Gerbang Masuk
                  </p>
                  <EntryCapturePreview
                    filePath={selectedTx.foto_masuk_url}
                    platNomor={selectedTx.plat_masuk}
                  />
                </div>

                {/* Checklist Verifikasi STNK Fisik */}
                <div className="space-y-2 rounded-lg border border-border bg-card p-4">
                  <p className="text-sm font-semibold text-primary">
                    Checklist Verifikasi Wajib Petugas
                  </p>

                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      checked={checkPlateMatch}
                      onChange={(e) => setCheckPlateMatch(e.target.checked)}
                      className="mt-1 size-4 shrink-0 accent-[#1D63DC]"
                    />
                    <span className="text-sm text-foreground">
                      Plat nomor fisik kendaraan cocok dengan data transaksi{' '}
                      <strong className="tabular-nums">
                        ({selectedTx.plat_masuk})
                      </strong>{' '}
                      dan foto tangkapan gerbang masuk.
                    </span>
                  </label>

                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      checked={checkStnkPhysical}
                      onChange={(e) => setCheckStnkPhysical(e.target.checked)}
                      className="mt-1 size-4 shrink-0 accent-[#1D63DC]"
                    />
                    <span className="text-sm text-foreground">
                      STNK asli kendaraan dan kartu identitas (KTM/KTP/pegawai)
                      telah diperiksa langsung di pos petugas.
                    </span>
                  </label>
                </div>

                {/* Catatan Verifikasi STNK */}
                <div className="space-y-1.5">
                  <Label htmlFor="catatan-stnk">
                    Catatan Verifikasi STNK Fisik (Wajib Diisi)
                  </Label>
                  <Textarea
                    id="catatan-stnk"
                    placeholder="Contoh: Ponsel pemilik kehabisan daya. STNK asli dan KTM 20230801001 cocok dengan B 4128 UEU."
                    value={catatanStnk}
                    onChange={(e) => {
                      setCatatanStnk(e.target.value);
                      if (formError) setFormError(null);
                    }}
                  />
                </div>

                {/* Langkah 3: Tombol Selesaikan */}
                <Button
                  type="button"
                  variant="navy"
                  disabled={emergencyMutation.isPending}
                  onClick={handleCompleteEmergency}
                  className="min-h-11 w-full"
                >
                  {emergencyMutation.isPending ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {emergencyMutation.isPending
                      ? 'Menyelesaikan Transaksi Darurat...'
                      : 'Verifikasi & Selesaikan Transaksi Darurat'}
                  </span>
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Riwayat Penanganan Darurat Terbaru */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-primary">
            Riwayat Penanganan Darurat Terbaru
          </CardTitle>
          <CardDescription>
            Catatan insiden bantuan darurat HP mati / tiket hilang yang telah
            diproses petugas.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {historyQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>
                {historyQuery.error instanceof Error
                  ? historyQuery.error.message
                  : 'Gagal memuat riwayat penanganan darurat.'}
              </AlertDescription>
            </Alert>
          ) : historyQuery.isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : incidents.length === 0 ? (
            <EmptyState
              icon={LifeBuoy}
              title="Belum Ada Riwayat Penanganan Darurat"
              description="Setiap transaksi darurat yang diselesaikan akan otomatis tercatat ke tabel insiden dan log aktivitas."
            />
          ) : (
            <>
              {/* Tabel Desktop */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Waktu</TableHead>
                      <TableHead>Tiket &amp; Plat</TableHead>
                      <TableHead>Petugas Verifikator</TableHead>
                      <TableHead>Catatan Verifikasi STNK</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {incidents.map((item) => (
                      <TableRow key={item.id_insiden}>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {formatTanggalWIB(item.created_at)}
                        </TableCell>
                        <TableCell>
                          <p className="font-mono text-xs font-semibold text-primary tabular-nums">
                            {item.transaksi?.kode_tiket ?? '-'}
                          </p>
                          <p className="font-heading text-sm font-bold text-primary tabular-nums">
                            {item.transaksi?.plat_masuk ??
                              item.kendaraan?.plat_nomor ??
                              '-'}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-medium text-foreground">
                            {item.pelapor?.nama ?? '-'}
                          </p>
                          <p className="text-muted-foreground tabular-nums">
                            {item.pelapor?.username ?? '-'}
                          </p>
                        </TableCell>
                        <TableCell className="max-w-sm text-xs text-foreground">
                          {item.catatan ?? item.deskripsi}
                        </TableCell>
                        <TableCell>
                          <Badge variant="success">
                            {STATUS_INSIDEN_LABELS[item.status]}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Kartu Mobile */}
              <div className="space-y-3 md:hidden">
                {incidents.map((item) => (
                  <Card key={item.id_insiden}>
                    <CardContent className="space-y-2 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono font-semibold text-muted-foreground tabular-nums">
                            {item.transaksi?.kode_tiket ?? '-'}
                          </p>
                          <p className="font-heading text-sm font-bold text-primary tabular-nums">
                            {item.transaksi?.plat_masuk ??
                              item.kendaraan?.plat_nomor ??
                              '-'}
                          </p>
                        </div>
                        <Badge variant="success">
                          {STATUS_INSIDEN_LABELS[item.status]}
                        </Badge>
                      </div>
                      <p className="text-foreground">
                        {item.catatan ?? item.deskripsi}
                      </p>
                      <p className="text-muted-foreground tabular-nums">
                        Petugas: {item.pelapor?.nama ?? '-'} ·{' '}
                        {formatTanggalWIB(item.created_at)}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
