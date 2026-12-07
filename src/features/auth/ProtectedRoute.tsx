import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldX } from 'lucide-react';
import { getDefaultRouteForRole } from '@/components/layout/navigation';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { PERAN_LABELS, type PeranPengguna } from '@/types/domain';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: PeranPengguna[];
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const location = useLocation();
  const { session, profile, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-sm text-muted-foreground">
        <Loader2
          className="size-6 animate-spin text-campus-blue"
          aria-hidden="true"
        />
        <p>Memverifikasi sesi dan hak akses...</p>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(profile.peran)) {
    const homeRoute = getDefaultRouteForRole(profile.peran);

    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md border-red-200">
          <CardHeader>
            <div className="mb-2 flex size-11 items-center justify-center rounded-lg bg-red-50 text-destructive">
              <ShieldX className="size-6" aria-hidden="true" />
            </div>
            <CardTitle className="text-lg text-primary">
              Akses Ditolak (403)
            </CardTitle>
            <CardDescription>
              Peran Anda ({PERAN_LABELS[profile.peran]}) tidak memiliki izin untuk
              membuka halaman ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="navy" className="min-h-11">
              <Link to={homeRoute}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Ke Beranda {PERAN_LABELS[profile.peran]}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/">Pantau Slot Kampus</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return <>{children}</>;
}
