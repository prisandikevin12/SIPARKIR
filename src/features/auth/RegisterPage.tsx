import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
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

const registerSchema = z
  .object({
    nama: z.string().trim().min(3, 'Nama lengkap minimal 3 karakter.'),
    username: z
      .string()
      .trim()
      .min(4, 'NIM/NIP minimal 4 karakter.')
      .max(30, 'NIM/NIP maksimal 30 karakter.')
      .regex(
        /^[A-Za-z0-9._-]+$/,
        'NIM/NIP hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
      ),
    email: z.string().trim().email('Format alamat email tidak valid.'),
    password: z
      .string()
      .min(8, 'Kata sandi minimal 8 karakter.')
      .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'Kata sandi harus mengandung huruf dan angka.'),
    confirmPassword: z.string().min(1, 'Konfirmasi kata sandi wajib diisi.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok.',
    path: ['confirmPassword'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      nama: '',
      username: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    if (!isSupabaseConfigured) {
      setSubmitError('Konfigurasi Supabase belum tersedia pada environment.');
      return;
    }

    setSubmitError(null);

    const { data, error } = await supabase.auth.signUp({
      email: values.email.trim().toLowerCase(),
      password: values.password,
      options: {
        data: {
          nama: values.nama.trim(),
          username: values.username.trim(),
        },
      },
    });

    if (error) {
      setSubmitError(error.message);
      return;
    }

    if (data.session) {
      toast.success('Akun civitas berhasil didaftarkan.');
      navigate('/civitas', { replace: true });
      return;
    }

    setNeedsEmailVerification(true);
    toast.success('Pendaftaran berhasil. Periksa email Anda untuk konfirmasi akun.');
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        <Card className="border-border shadow-xs">
          <CardHeader className="space-y-1.5">
            <CardTitle className="text-xl text-primary">
              Registrasi Akun Civitas
            </CardTitle>
            <CardDescription>
              Daftarkan akun mahasiswa, dosen, atau staf Universitas Esa Unggul
              untuk pengajuan kendaraan dan Karcis Digital QR.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {submitError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertTitle>Pendaftaran Gagal</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            {needsEmailVerification ? (
              <Alert variant="success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <AlertTitle>Cek Email Konfirmasi</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>
                    Tautan konfirmasi telah dikirim ke email Anda. Setelah
                    konfirmasi selesai, silakan masuk menggunakan NIM/NIP atau
                    email.
                  </p>
                  <Button asChild variant="navy" className="min-h-11 w-full">
                    <Link to="/login">Ke Halaman Masuk</Link>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <form
                noValidate
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="nama">Nama Lengkap</Label>
                  <Input
                    id="nama"
                    type="text"
                    autoComplete="name"
                    placeholder="Nama lengkap sesuai KTM/pegawai"
                    className="h-11"
                    aria-invalid={Boolean(errors.nama)}
                    {...register('nama')}
                  />
                  {errors.nama && (
                    <p className="text-xs font-medium text-destructive">
                      {errors.nama.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="username">NIM / NIP</Label>
                  <Input
                    id="username"
                    type="text"
                    autoComplete="username"
                    placeholder="Contoh: 20230801099"
                    className="h-11"
                    aria-invalid={Boolean(errors.username)}
                    {...register('username')}
                  />
                  {errors.username && (
                    <p className="text-xs font-medium text-destructive">
                      {errors.username.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Kampus</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="nama@student.esaunggul.ac.id"
                    className="h-11"
                    aria-invalid={Boolean(errors.email)}
                    {...register('email')}
                  />
                  {errors.email && (
                    <p className="text-xs font-medium text-destructive">
                      {errors.email.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Kata Sandi</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter (huruf dan angka)"
                    className="h-11"
                    aria-invalid={Boolean(errors.password)}
                    {...register('password')}
                  />
                  {errors.password && (
                    <p className="text-xs font-medium text-destructive">
                      {errors.password.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Konfirmasi Kata Sandi</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    className="h-11"
                    aria-invalid={Boolean(errors.confirmPassword)}
                    {...register('confirmPassword')}
                  />
                  {errors.confirmPassword && (
                    <p className="text-xs font-medium text-destructive">
                      {errors.confirmPassword.message}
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
                    <UserPlus className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {isSubmitting ? 'Mendaftarkan...' : 'Daftar Akun Civitas'}
                  </span>
                </Button>
              </form>
            )}
          </CardContent>

          <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted-foreground">
            <p>
              Sudah punya akun?{' '}
              <Link
                to="/login"
                className="font-semibold text-campus-blue hover:underline"
              >
                Masuk di sini
              </Link>
            </p>
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}
