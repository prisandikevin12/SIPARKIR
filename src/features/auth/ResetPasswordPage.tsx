import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

const requestResetSchema = z.object({
  email: z.string().trim().email('Masukkan alamat email yang valid.'),
});

const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Kata sandi baru minimal 8 karakter.')
      .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'Kata sandi harus mengandung huruf dan angka.'),
    confirmPassword: z.string().min(1, 'Konfirmasi kata sandi wajib diisi.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok.',
    path: ['confirmPassword'],
  });

type RequestResetValues = z.infer<typeof requestResetSchema>;
type UpdatePasswordValues = z.infer<typeof updatePasswordSchema>;

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() =>
    window.location.hash.includes('type=recovery'),
  );
  const [requestSent, setRequestSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const requestForm = useForm<RequestResetValues>({
    resolver: zodResolver(requestResetSchema),
    defaultValues: { email: '' },
  });

  const updateForm = useForm<UpdatePasswordValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const handleRequestReset = async (values: RequestResetValues) => {
    if (!isSupabaseConfigured) {
      setErrorMessage('Konfigurasi Supabase belum tersedia.');
      return;
    }

    setErrorMessage(null);

    const { error } = await supabase.auth.resetPasswordForEmail(
      values.email.trim().toLowerCase(),
      {
        redirectTo: `${window.location.origin}/reset-password`,
      },
    );

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setRequestSent(true);
    toast.success('Tautan pemulihan kata sandi telah dikirim.');
  };

  const handleUpdatePassword = async (values: UpdatePasswordValues) => {
    setErrorMessage(null);

    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    toast.success('Kata sandi berhasil diperbarui. Silakan masuk kembali.');
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        <Card className="border-border shadow-xs">
          <CardHeader className="space-y-1.5">
            <CardTitle className="text-xl text-primary">
              {isRecoveryMode ? 'Buat Kata Sandi Baru' : 'Pemulihan Kata Sandi'}
            </CardTitle>
            <CardDescription>
              {isRecoveryMode
                ? 'Masukkan kata sandi baru untuk akun SIPARKIR Anda.'
                : 'Masukkan email terdaftar untuk menerima tautan reset kata sandi dari Supabase Auth.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {errorMessage && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertTitle>Terjadi Kesalahan</AlertTitle>
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            {isRecoveryMode ? (
              <form
                noValidate
                onSubmit={updateForm.handleSubmit(handleUpdatePassword)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">Kata Sandi Baru</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter (huruf dan angka)"
                    className="h-11"
                    {...updateForm.register('password')}
                  />
                  {updateForm.formState.errors.password && (
                    <p className="text-xs font-medium text-destructive">
                      {updateForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">
                    Konfirmasi Kata Sandi Baru
                  </Label>
                  <Input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi baru"
                    className="h-11"
                    {...updateForm.register('confirmPassword')}
                  />
                  {updateForm.formState.errors.confirmPassword && (
                    <p className="text-xs font-medium text-destructive">
                      {updateForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={updateForm.formState.isSubmitting}
                  className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
                >
                  {updateForm.formState.isSubmitting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <KeyRound className="size-4" aria-hidden="true" />
                  )}
                  <span>Simpan Kata Sandi Baru</span>
                </Button>
              </form>
            ) : requestSent ? (
              <Alert variant="success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <AlertTitle>Email Reset Terkirim</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>
                    Silakan buka kotak masuk email Anda dan klik tautan pemulihan
                    untuk mengatur kata sandi baru.
                  </p>
                  <Button asChild variant="navy" className="min-h-11 w-full">
                    <Link to="/login">Kembali ke Halaman Masuk</Link>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <form
                noValidate
                onSubmit={requestForm.handleSubmit(handleRequestReset)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email">Email Terdaftar</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    placeholder="nama@esaunggul.ac.id"
                    className="h-11"
                    {...requestForm.register('email')}
                  />
                  {requestForm.formState.errors.email && (
                    <p className="text-xs font-medium text-destructive">
                      {requestForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={requestForm.formState.isSubmitting}
                  className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
                >
                  {requestForm.formState.isSubmitting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mail className="size-4" aria-hidden="true" />
                  )}
                  <span>Kirim Tautan Reset</span>
                </Button>
              </form>
            )}
          </CardContent>

          <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted-foreground">
            <Link to="/login" className="font-medium text-campus-blue hover:underline">
              Kembali ke Halaman Masuk
            </Link>
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}
