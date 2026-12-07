import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { PhasePlaceholderPage } from '@/components/shared/PhasePlaceholderPage';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ProtectedRoute } from '@/features/auth/ProtectedRoute';

const PublicSlotsPage = lazy(() => import('@/features/public/PublicSlotsPage'));
const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'));
const CivitasDashboardPage = lazy(
  () => import('@/features/civitas/CivitasDashboardPage'),
);
const CivitasVehiclesPage = lazy(
  () => import('@/features/civitas/CivitasVehiclesPage'),
);
const CivitasTicketsPage = lazy(
  () => import('@/features/civitas/CivitasTicketsPage'),
);
const PetugasGatePage = lazy(
  () => import('@/features/petugas/PetugasGatePage'),
);
const AdminDashboardPage = lazy(
  () => import('@/features/admin/AdminDashboardPage'),
);
const AdminVehicleVerificationPage = lazy(
  () => import('@/features/admin/AdminVehicleVerificationPage'),
);

function RouteLoader() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2
        className="size-6 animate-spin text-campus-blue"
        aria-hidden="true"
      />
      <span>Memuat halaman...</span>
    </div>
  );
}

function PublicPhaseStub({
  title,
  phase,
  description,
}: {
  title: string;
  phase: 'Fase 3' | 'Fase 4' | 'Fase 5';
  description: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <PhasePlaceholderPage
          title={title}
          phase={phase}
          description={description}
        />
      </main>
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full">
          <CardHeader>
            <CardTitle className="text-xl text-primary">
              Halaman Tidak Ditemukan (404)
            </CardTitle>
            <CardDescription>
              Alamat rute yang Anda buka tidak tersedia di aplikasi SIPARKIR.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="navy" className="min-h-11">
              <Link to="/">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Kembali ke Beranda Slot Kampus</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        {/* Rute Publik */}
        <Route path="/" element={<PublicSlotsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/tamu/daftar"
          element={
            <PublicPhaseStub
              title="Pendaftaran Kunjungan Tamu"
              phase="Fase 5"
              description="Formulir pendaftaran kendaraan tamu kampus dan penerbitan Karcis Digital QR akan hadir pada Fase 5."
            />
          }
        />
        <Route
          path="/tamu/tiket/:token"
          element={
            <PublicPhaseStub
              title="Karcis Digital & Pembayaran QRIS Tamu"
              phase="Fase 5"
              description="Tampilan tiket digital tamu dan checkout QRIS Sandbox akan hadir pada Fase 5."
            />
          }
        />

        {/* Rute Civitas */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['civitas']}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/civitas" element={<CivitasDashboardPage />} />
          <Route path="/civitas/kendaraan" element={<CivitasVehiclesPage />} />
          <Route path="/civitas/tiket" element={<CivitasTicketsPage />} />
          <Route
            path="/civitas/eco-point"
            element={
              <PhasePlaceholderPage
                title="Dompet & Penukaran Eco-Point"
                phase="Fase 4"
                description="Riwayat perolehan +20 poin EV dan penukaran 100 poin parkir gratis akan tersedia pada Fase 4."
              />
            }
          />
        </Route>

        {/* Rute Petugas Parkir */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['petugas']}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/petugas/gerbang" element={<PetugasGatePage />} />
          <Route
            path="/petugas/darurat"
            element={
              <PhasePlaceholderPage
                title="Bantuan Darurat HP Mati / Hilang"
                phase="Fase 4"
                description="Pencarian transaksi aktif via NIM/plat, preview foto masuk, dan checklist STNK fisik akan tersedia pada Fase 4."
              />
            }
          />
          <Route
            path="/petugas/pelanggaran"
            element={
              <PhasePlaceholderPage
                title="Pencatatan Pelanggaran & Insiden"
                phase="Fase 5"
                description="Unggah bukti pelanggaran ke private storage dan resolusi insiden gerbang akan tersedia pada Fase 5."
              />
            }
          />
        </Route>

        {/* Rute Administrator */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route
            path="/admin/verifikasi"
            element={<AdminVehicleVerificationPage />}
          />
          <Route
            path="/admin/area"
            element={
              <PhasePlaceholderPage
                title="Manajemen Area Parkir, Tarif & Batas Kendaraan"
                phase="Fase 5"
                description="Pengelolaan kapasitas area, tarif flat, dan konfigurasi pengaturan sistem akan tersedia pada Fase 5."
              />
            }
          />
          <Route
            path="/admin/pengguna"
            element={
              <PhasePlaceholderPage
                title="Manajemen Pengguna & Pembukaan Kunci Akun"
                phase="Fase 5"
                description="Pengelolaan akun civitas/petugas serta tombol buka kunci akun terkunci akan tersedia pada Fase 5."
              />
            }
          />
          <Route
            path="/admin/sanksi"
            element={
              <PhasePlaceholderPage
                title="Pelanggaran & Penerbitan Sanksi"
                phase="Fase 5"
                description="Penerbitan sanksi peringatan, denda, dan blokir akses gerbang akan tersedia pada Fase 5."
              />
            }
          />
          <Route
            path="/admin/transaksi"
            element={
              <PhasePlaceholderPage
                title="Daftar & Pencarian Transaksi Parkir"
                phase="Fase 5"
                description="Penelusuran seluruh riwayat transaksi masuk dan keluar gerbang akan tersedia pada Fase 5."
              />
            }
          />
          <Route
            path="/admin/log"
            element={
              <PhasePlaceholderPage
                title="Log Aktivitas Audit Sistem"
                phase="Fase 5"
                description="Rekam jejak audit seluruh aksi kritikal SIPARKIR akan tersedia pada Fase 5."
              />
            }
          />
        </Route>

        {/* Rute Pimpinan (& Admin) */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['pimpinan', 'admin']}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route
            path="/pimpinan"
            element={
              <PhasePlaceholderPage
                title="Dashboard Eksekutif & Ekspor Laporan PDF/Excel"
                phase="Fase 5"
                description="Grafik tren okupansi harian, rekap pendapatan, rasio anomali, serta ekspor PDF & Excel akan tersedia pada Fase 5."
              />
            }
          />
        </Route>

        {/* Fallback 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
