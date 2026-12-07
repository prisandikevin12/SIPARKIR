import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { PublicHeader } from '@/components/layout/PublicHeader';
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
const CivitasEcoPointPage = lazy(
  () => import('@/features/civitas/CivitasEcoPointPage'),
);
const PetugasGatePage = lazy(
  () => import('@/features/petugas/PetugasGatePage'),
);
const PetugasEmergencyPage = lazy(
  () => import('@/features/petugas/PetugasEmergencyPage'),
);
const AdminDashboardPage = lazy(
  () => import('@/features/admin/AdminDashboardPage'),
);
const AdminVehicleVerificationPage = lazy(
  () => import('@/features/admin/AdminVehicleVerificationPage'),
);
const GuestRegisterPage = lazy(
  () => import('@/features/tamu/GuestRegisterPage'),
);
const GuestTicketPage = lazy(() => import('@/features/tamu/GuestTicketPage'));
const PetugasViolationsPage = lazy(
  () => import('@/features/petugas/PetugasViolationsPage'),
);
const AdminAreasPage = lazy(() => import('@/features/admin/AdminAreasPage'));
const AdminUsersPage = lazy(() => import('@/features/admin/AdminUsersPage'));
const AdminSanctionsPage = lazy(
  () => import('@/features/admin/AdminSanctionsPage'),
);
const AdminTransactionsPage = lazy(
  () => import('@/features/admin/AdminTransactionsPage'),
);
const AdminLogsPage = lazy(() => import('@/features/admin/AdminLogsPage'));
const PimpinanDashboardPage = lazy(
  () => import('@/features/pimpinan/PimpinanDashboardPage'),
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
        <Route path="/tamu/daftar" element={<GuestRegisterPage />} />
        <Route path="/tamu/tiket/:token" element={<GuestTicketPage />} />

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
          <Route path="/civitas/eco-point" element={<CivitasEcoPointPage />} />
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
          <Route path="/petugas/darurat" element={<PetugasEmergencyPage />} />
          <Route
            path="/petugas/pelanggaran"
            element={<PetugasViolationsPage />}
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
          <Route path="/admin/area" element={<AdminAreasPage />} />
          <Route path="/admin/pengguna" element={<AdminUsersPage />} />
          <Route path="/admin/sanksi" element={<AdminSanctionsPage />} />
          <Route path="/admin/transaksi" element={<AdminTransactionsPage />} />
          <Route path="/admin/log" element={<AdminLogsPage />} />
        </Route>

        {/* Rute Pimpinan (& Admin) */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['pimpinan', 'admin']}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/pimpinan" element={<PimpinanDashboardPage />} />
        </Route>

        {/* Fallback 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
