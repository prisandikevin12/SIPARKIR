import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Car,
  Clock3,
  History,
  Loader2,
  ParkingSquare,
  Search,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { PublicHeader } from '@/components/layout/PublicHeader';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useRealtimeSlots } from '@/hooks/useRealtimeSlots';
import {
  formatRupiah,
  formatTanggalWIB,
  isValidPlatIndonesia,
  normalizePlatNomor,
} from '@/lib/formatters';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  JENIS_AREA_LABELS,
  type GuestVisitRegistrationResult,
} from '@/types/domain';

const RECENT_GUEST_TOKENS_KEY = 'siparkir_recent_guest_tokens';
const LAST_GUEST_SUBMIT_KEY = 'siparkir_guest_last_submit_at';
const GUEST_COOLDOWN_SECONDS = 15;

function getRemainingCooldownSeconds(): number {
  try {
    const raw = window.localStorage.getItem(LAST_GUEST_SUBMIT_KEY);
    if (!raw) return 0;
    const lastMs = Number(raw);
    if (!Number.isFinite(lastMs)) return 0;
    const elapsedSec = Math.floor((Date.now() - lastMs) / 1000);
    return Math.max(0, GUEST_COOLDOWN_SECONDS - elapsedSec);
  } catch {
    return 0;
  }
}

function saveLastGuestSubmitTime(): void {
  try {
    window.localStorage.setItem(LAST_GUEST_SUBMIT_KEY, String(Date.now()));
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi
  }
}

interface RecentGuestTokenItem {
  token_tiket: string;
  kode_tiket: string;
  plat_nomor: string;
  waktu_masuk: string;
}

function readRecentTokens(): RecentGuestTokenItem[] {
  try {
    const raw = window.localStorage.getItem(RECENT_GUEST_TOKENS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentGuestTokenItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as RecentGuestTokenItem).token_tiket === 'string' &&
        typeof (item as RecentGuestTokenItem).plat_nomor === 'string',
    );
  } catch {
    return [];
  }
}

function saveRecentToken(entry: RecentGuestTokenItem): RecentGuestTokenItem[] {
  const existing = readRecentTokens().filter(
    (item) => item.token_tiket !== entry.token_tiket,
  );
  const next = [entry, ...existing].slice(0, 5);
  try {
    window.localStorage.setItem(RECENT_GUEST_TOKENS_KEY, JSON.stringify(next));
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi
  }
  return next;
}

const guestSchema = z.object({
  plat_nomor: z
    .string()
    .trim()
    .refine(
      isValidPlatIndonesia,
      'Format plat nomor Indonesia tidak valid (contoh: B 9021 TAM).',
    ),
  nama: z.string().trim().min(2, 'Nama lengkap tamu minimal 2 karakter.'),
  tujuan: z.string().trim().min(3, 'Tujuan kunjungan minimal 3 karakter.'),
  id_area: z.string().min(1, 'Pilih area parkir yang tersedia.'),
});

type GuestFormValues = z.infer<typeof guestSchema>;

export default function GuestRegisterPage() {
  const navigate = useNavigate();
  const { areas, isLoading: isAreasLoading } = useRealtimeSlots();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() =>
    getRemainingCooldownSeconds(),
  );
  const [lookupToken, setLookupToken] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [recentTokens, setRecentTokens] = useState<RecentGuestTokenItem[]>(() =>
    readRecentTokens(),
  );

  const form = useForm<GuestFormValues>({
    resolver: zodResolver(guestSchema),
    defaultValues: {
      plat_nomor: '',
      nama: '',
      tujuan: '',
      id_area: '',
    },
  });

  const currentAreaId = form.watch('id_area');
  useEffect(() => {
    if (currentAreaId || areas.length === 0) return;
    const preferredGuestArea =
      areas.find(
        (a) =>
          a.jenis_kendaraan === 'campuran' &&
          a.status !== 'tutup' &&
          a.slot_terisi < a.kapasitas,
      ) ??
      areas.find((a) => a.status !== 'tutup' && a.slot_terisi < a.kapasitas);

    if (preferredGuestArea) {
      form.setValue('id_area', preferredGuestArea.id_area);
    }
  }, [areas, currentAreaId, form]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds(getRemainingCooldownSeconds());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const onSubmit = async (values: GuestFormValues) => {
    // Jebakan honeypot bot: hentikan diam-diam tanpa memanggil backend
    if (honeypot.trim().length > 0) {
      return;
    }

    if (cooldownSeconds > 0) {
      setSubmitError(
        `Mohon tunggu ${cooldownSeconds} detik sebelum mengirim pendaftaran kunjungan baru.`,
      );
      return;
    }

    if (!isSupabaseConfigured) {
      setSubmitError('Konfigurasi Supabase belum tersedia pada environment.');
      return;
    }

    setSubmitError(null);
    const normalizedPlat = normalizePlatNomor(values.plat_nomor);

    const { data, error } = await supabase.rpc('rpc_register_guest_visit', {
      p_plat: normalizedPlat,
      p_nama: values.nama.trim(),
      p_tujuan: values.tujuan.trim(),
      p_id_area: values.id_area,
    });

    if (error) {
      setSubmitError(error.message);
      return;
    }

    saveLastGuestSubmitTime();
    setCooldownSeconds(GUEST_COOLDOWN_SECONDS);

    const result = data as unknown as GuestVisitRegistrationResult;
    setRecentTokens(
      saveRecentToken({
        token_tiket: result.token_tiket,
        kode_tiket: result.kode_tiket,
        plat_nomor: result.plat_nomor,
        waktu_masuk: result.waktu_masuk,
      }),
    );

    toast.success(
      `Kunjungan tamu tercatat! Karcis Digital ${result.kode_tiket} diterbitkan.`,
    );
    navigate(`/tamu/tiket/${encodeURIComponent(result.token_tiket)}`);
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupToken.trim().toUpperCase();
    if (cleaned.length < 4) {
      setLookupError('Masukkan token tiket tamu (TM-...) atau kode tiket (SP-...).');
      return;
    }
    setLookupError(null);
    navigate(`/tamu/tiket/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <div className="mb-6 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Akses Tamu Tanpa Akun</Badge>
            <Badge variant="secondary">100% Paperless Digital Ticketing</Badge>
          </div>
          <h1 className="font-heading text-2xl font-bold text-primary sm:text-3xl">
            Pendaftaran Kunjungan Parkir Tamu
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Daftarkan kendaraan tamu Universitas Esa Unggul untuk memperoleh
            Karcis Digital QR dan kemudahan pembayaran QRIS Sandbox atau tunai.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Form Pendaftaran Tamu */}
          <Card className="lg:col-span-7">
            <CardHeader className="border-b border-border pb-4">
              <CardTitle className="flex items-center gap-2 text-base text-primary">
                <Car className="size-4 text-campus-blue" aria-hidden="true" />
                <span>Formulir Kendaraan Tamu</span>
              </CardTitle>
              <CardDescription>
                Lengkapi data kunjungan untuk menerbitkan Karcis Digital QR
                secara otomatis.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              {submitError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" aria-hidden="true" />
                  <AlertTitle>Pendaftaran Kunjungan Gagal</AlertTitle>
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}

              <form
                noValidate
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                {/* Honeypot anti-bot tersembunyi */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none fixed -left-[9999px] top-0 h-0 w-0 overflow-hidden opacity-0"
                >
                  <label htmlFor="guest-company-website">Situs Web</label>
                  <input
                    id="guest-company-website"
                    name="company_website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tamu-plat">Plat Nomor Kendaraan</Label>
                  <Input
                    id="tamu-plat"
                    type="text"
                    placeholder="Contoh: B 9021 TAM"
                    className="h-11 font-mono text-base font-semibold uppercase tabular-nums"
                    {...form.register('plat_nomor', {
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                        e.target.value = e.target.value.toUpperCase();
                      },
                      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
                        form.setValue(
                          'plat_nomor',
                          normalizePlatNomor(e.target.value),
                          { shouldValidate: true },
                        );
                      },
                    })}
                  />
                  {form.formState.errors.plat_nomor && (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.plat_nomor.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tamu-nama">Nama Lengkap Pengunjung</Label>
                  <Input
                    id="tamu-nama"
                    type="text"
                    placeholder="Nama sesuai kartu identitas"
                    className="h-11"
                    {...form.register('nama')}
                  />
                  {form.formState.errors.nama && (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.nama.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tamu-tujuan">Tujuan Kunjungan</Label>
                  <Input
                    id="tamu-tujuan"
                    type="text"
                    placeholder="Contoh: Administrasi Akademik Gedung Kemala"
                    className="h-11"
                    {...form.register('tujuan')}
                  />
                  {form.formState.errors.tujuan && (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.tujuan.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tamu-area">Area Parkir Tersedia</Label>
                  {isAreasLoading ? (
                    <Skeleton className="h-11 w-full" />
                  ) : (
                    <Controller
                      control={form.control}
                      name="id_area"
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger id="tamu-area" className="h-11">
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
                                  {avail} · {formatRupiah(area.tarif_flat)}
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
                  {form.formState.errors.id_area && (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.id_area.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={form.formState.isSubmitting || cooldownSeconds > 0}
                  className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
                >
                  {form.formState.isSubmitting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Ticket className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {form.formState.isSubmitting
                      ? 'Menerbitkan Karcis Digital...'
                      : cooldownSeconds > 0
                        ? `Tunggu ${cooldownSeconds} detik...`
                        : 'Daftar & Terbitkan Karcis Digital QR'}
                  </span>
                </Button>

                <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
                  <ShieldCheck
                    className="size-3.5 shrink-0 text-success"
                    aria-hidden="true"
                  />
                  <span>
                    Formulir dilindungi validasi anti-spam dan batas pendaftaran
                    otomatis.
                  </span>
                </p>
              </form>
            </CardContent>
          </Card>

          {/* Kolom Kanan: Cek Tiket Tamu & Riwayat Perangkat */}
          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader className="border-b border-border pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-primary">
                  <Search className="size-4 text-campus-blue" aria-hidden="true" />
                  <span>Cek Tiket Tamu</span>
                </CardTitle>
                <CardDescription>
                  Sudah mendaftar? Masukkan token tiket (mis. TM-DEMO-UEU001)
                  atau kode tiket (SP-...).
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4 pt-5">
                <form
                  noValidate
                  onSubmit={handleLookupSubmit}
                  className="space-y-3"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="lookup-token">Token atau Kode Tiket</Label>
                    <Input
                      id="lookup-token"
                      type="text"
                      placeholder="Contoh: TM-DEMO-UEU001"
                      value={lookupToken}
                      onChange={(e) => {
                        setLookupToken(e.target.value.toUpperCase());
                        if (lookupError) setLookupError(null);
                      }}
                      className="h-11 font-mono uppercase tabular-nums"
                    />
                    {lookupError && (
                      <p className="text-xs font-medium text-destructive">
                        {lookupError}
                      </p>
                    )}
                  </div>
                  <Button
                    type="submit"
                    variant="navy"
                    className="min-h-11 w-full"
                  >
                    <span>Buka Karcis Digital</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </form>

                {recentTokens.length > 0 && (
                  <div className="space-y-2 border-t border-border pt-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <History className="size-3.5" aria-hidden="true" />
                      <span>Tiket Terbaru di Perangkat Ini</span>
                    </p>
                    <ul className="space-y-2">
                      {recentTokens.map((item) => (
                        <li key={item.token_tiket}>
                          <Link
                            to={`/tamu/tiket/${encodeURIComponent(item.token_tiket)}`}
                            className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs transition-colors hover:bg-muted"
                          >
                            <div className="min-w-0">
                              <p className="font-heading font-bold text-primary tabular-nums">
                                {item.plat_nomor}
                              </p>
                              <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                                {item.token_tiket} · {item.kode_tiket}
                              </p>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                              <Clock3 className="size-3" aria-hidden="true" />
                              <span>{formatTanggalWIB(item.waktu_masuk, { includeTime: false })}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="bg-muted/30">
              <CardContent className="flex items-start gap-3 p-4 text-xs text-muted-foreground">
                <ParkingSquare
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Ingin memantau slot kosong terlebih dahulu?
                  </p>
                  <p>
                    Periksa ketersediaan area motor, mobil, atau tamu secara
                    langsung di{' '}
                    <Link
                      to="/"
                      className="font-semibold text-campus-blue hover:underline"
                    >
                      Beranda Slot Real-Time
                    </Link>
                    .
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
