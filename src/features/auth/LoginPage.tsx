import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  ParkingSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { getDefaultRouteForRole } from '@/components/layout/navigation';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DEMO_ACCOUNTS, type DemoAccountPreset } from '@/features/auth/demoAccounts';
import { useAuth } from '@/hooks/useAuth';
import { formatTanggalWIB } from '@/lib/formatters';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  PERAN_LABELS,
  type LoginAttemptRecordResult,
  type LoginLockoutCheckResult,
} from '@/types/domain';

const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Masukkan NIM, NIP, username, atau email yang valid.'),
  password: z.string().min(1, 'Kata sandi wajib diisi.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function formatSecondsCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, refreshProfile } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lockoutState, setLockoutState] = useState<{
    lockedUntil: string | null;
    secondsLeft: number;
  } | null>(null);

  const fromState = (location.state as { from?: string } | null)?.from;

  useEffect(() => {
    if (profile) {
      navigate(getDefaultRouteForRole(profile.peran), { replace: true });
    }
  }, [navigate, profile]);

  useEffect(() => {
    if (!lockoutState || lockoutState.secondsLeft <= 0) return;

    const timer = window.setInterval(() => {
      setLockoutState((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) return null;
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [lockoutState]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: '',
      password: '',
    },
  });

  const handleFillDemo = (preset: DemoAccountPreset) => {
    setValue('identifier', preset.username, { shouldValidate: true });
    setValue('password', preset.password, { shouldValidate: true });
    setAuthError(null);
    setLockoutState(null);
    toast.info(`Kredensial ${preset.label} diisi ke form. Klik Masuk untuk autentikasi.`);
  };

  const onSubmit = async (values: LoginFormValues) => {
    if (!isSupabaseConfigured) {
      setAuthError('Konfigurasi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diisi.');
      return;
    }

    setAuthError(null);

    // 1. Periksa status penguncian akun (5x gagal login)
    const { data: rawCheck, error: checkError } = await supabase.rpc(
      'rpc_check_login_lockout',
      { p_username: values.identifier },
    );

    if (checkError) {
      setAuthError(checkError.message);
      return;
    }

    const lockout = rawCheck as unknown as LoginLockoutCheckResult;

    if (lockout.is_locked) {
      const retrySec = Math.max(1, lockout.retry_after_seconds || 900);
      setLockoutState({
        lockedUntil: lockout.locked_until,
        secondsLeft: retrySec,
      });
      setAuthError(
        lockout.locked_until
          ? `Akun dikunci sementara hingga ${formatTanggalWIB(lockout.locked_until)} karena 5 kali gagal login.`
          : 'Akun dikunci sementara karena 5 kali gagal login berturut-turut.',
      );
      return;
    }

    if (lockout.is_inactive) {
      setAuthError('Akun Anda berstatus nonaktif. Silakan hubungi Administrator Parkir.');
      return;
    }

    const emailToUse =
      lockout.email ??
      (values.identifier.includes('@') ? values.identifier.trim().toLowerCase() : null);

    if (!emailToUse) {
      setAuthError('NIM/NIP, username, atau kata sandi tidak valid.');
      return;
    }

    // 2. Autentikasi nyata ke Supabase Auth
    const { data: signInData, error: signInError } =
      await supabase.auth.signInWithPassword({
        email: emailToUse,
        password: values.password,
      });

    if (signInError || !signInData.user) {
      const { data: rawRecord } = await supabase.rpc('rpc_record_login_attempt', {
        p_username: values.identifier,
        p_success: false,
      });

      const attempt = rawRecord as unknown as LoginAttemptRecordResult | null;

      if (attempt?.is_locked) {
        setLockoutState({
          lockedUntil: attempt.locked_until,
          secondsLeft: 15 * 60,
        });
        setAuthError(
          attempt.locked_until
            ? `Batas 5 kali gagal login tercapai. Akun dikunci selama 15 menit hingga ${formatTanggalWIB(attempt.locked_until)}.`
            : 'Batas 5 kali gagal login tercapai. Akun dikunci selama 15 menit.',
        );
      } else if (attempt?.recorded) {
        setAuthError(
          `Kata sandi salah. Sisa percobaan sebelum terkunci: ${attempt.remaining_attempts} dari 5 kali.`,
        );
      } else {
        setAuthError('Kredensial masuk tidak valid. Periksa kembali NIM/NIP dan kata sandi.');
      }
      return;
    }

    // 3. Reset counter gagal login setelah sukses
    await supabase.rpc('rpc_record_login_attempt', {
      p_username: values.identifier,
      p_success: true,
    });

    const loadedProfile = await refreshProfile();
    if (!loadedProfile) {
      setAuthError('Profil akun tidak ditemukan atau tidak aktif.');
      return;
    }

    toast.success(`Selamat datang, ${loadedProfile.nama}.`);

    const defaultRoute = getDefaultRouteForRole(loadedProfile.peran);
    const targetRoute =
      fromState && fromState.startsWith('/') && fromState !== '/login'
        ? fromState
        : defaultRoute;

    navigate(targetRoute, { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        <Card className="border-border shadow-xs">
          <CardHeader className="space-y-2 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-white">
                <ParkingSquare className="size-5" aria-hidden="true" />
              </span>
              <div>
                <CardTitle className="text-xl text-primary">
                  Masuk ke SIPARKIR
                </CardTitle>
                <CardDescription>
                  Gunakan NIM, NIP, username petugas, atau email kampus.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {lockoutState && (
              <Alert variant="destructive">
                <Lock className="size-4" aria-hidden="true" />
                <AlertTitle>Akun Terkunci Sementara</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>
                    Terlalu banyak percobaan gagal berturut-turut (maksimal 5 kali).
                  </p>
                  <p className="font-semibold tabular-nums">
                    Coba lagi dalam {formatSecondsCountdown(lockoutState.secondsLeft)}
                    {lockoutState.lockedUntil
                      ? ` (Buka kunci: ${formatTanggalWIB(lockoutState.lockedUntil)})`
                      : ''}
                  </p>
                </AlertDescription>
              </Alert>
            )}

            {authError && !lockoutState && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertTitle>Gagal Masuk</AlertTitle>
                <AlertDescription>{authError}</AlertDescription>
              </Alert>
            )}

            <form
              noValidate
              onSubmit={handleSubmit(onSubmit)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="identifier">NIM / NIP / Username atau Email</Label>
                <Input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="Contoh: 20230801001 atau admin.ueu"
                  className="h-11"
                  aria-invalid={Boolean(errors.identifier)}
                  {...register('identifier')}
                />
                {errors.identifier && (
                  <p className="text-xs font-medium text-destructive">
                    {errors.identifier.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password">Kata Sandi</Label>
                  <Link
                    to="/reset-password"
                    className="text-xs font-medium text-campus-blue hover:underline"
                  >
                    Lupa kata sandi?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    className="h-11 pr-11"
                    aria-invalid={Boolean(errors.password)}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? 'Sembunyikan kata sandi'
                        : 'Tampilkan kata sandi'
                    }
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1 top-1 inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs font-medium text-destructive">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
              >
                {isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="size-4" aria-hidden="true" />
                )}
                <span>{isSubmitting ? 'Memproses...' : 'Masuk'}</span>
              </Button>
            </form>

            {/* Panel Collapsible Akun Demo Presentasi */}
            <div className="rounded-lg border border-border bg-muted/40">
              <button
                type="button"
                aria-expanded={demoOpen}
                onClick={() => setDemoOpen((prev) => !prev)}
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-medium text-primary hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center gap-2">
                  <KeyRound className="size-4 text-campus-blue" aria-hidden="true" />
                  <span>Akun Demo Presentasi</span>
                </span>
                {demoOpen ? (
                  <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
              </button>

              {demoOpen && (
                <div className="space-y-2 border-t border-border p-3">
                  <p className="text-xs text-muted-foreground">
                    Memilih akun di bawah hanya mengisi form login. Autentikasi tetap
                    berjalan melalui Supabase Auth dan proteksi lockout.
                  </p>
                  <div className="space-y-2">
                    {DEMO_ACCOUNTS.map((preset) => (
                      <div
                        key={preset.username}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card p-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {preset.label}
                            </p>
                            <Badge variant="outline" className="text-[10px]">
                              {PERAN_LABELS[preset.peran]}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                            {preset.username}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="min-h-9 shrink-0"
                          onClick={() => handleFillDemo(preset)}
                        >
                          Isi Form
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>

          <CardFooter className="flex flex-col gap-2 border-t border-border pt-4 text-center text-sm text-muted-foreground">
            <p>
              Civitas belum punya akun?{' '}
              <Link
                to="/register"
                className="font-semibold text-campus-blue hover:underline"
              >
                Daftar Akun Civitas
              </Link>
            </p>
            <Link to="/" className="text-xs text-muted-foreground hover:text-primary hover:underline">
              Kembali ke Pemantauan Slot Publik
            </Link>
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}
