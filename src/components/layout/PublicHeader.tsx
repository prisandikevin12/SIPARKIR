import { Link } from 'react-router-dom';
import { LayoutDashboard, LogIn, LogOut, ParkingSquare, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getDefaultRouteForRole } from '@/components/layout/navigation';
import { useAuth } from '@/hooks/useAuth';

export function PublicHeader() {
  const { profile, signOut } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-primary text-primary-foreground">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-campus-blue text-white">
            <ParkingSquare className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-heading text-base font-bold tracking-tight text-white">
              SIPARKIR
            </span>
            <span className="hidden truncate text-xs text-slate-300 sm:block">
              Universitas Esa Unggul · Kebon Jeruk
            </span>
          </span>
        </Link>

        <nav
          aria-label="Navigasi publik"
          className="flex shrink-0 items-center gap-2"
        >
          {profile ? (
            <>
              <Button
                asChild
                size="sm"
                className="min-h-11 bg-campus-blue px-3.5 text-white hover:bg-campus-blue/90"
              >
                <Link to={getDefaultRouteForRole(profile.peran)}>
                  <LayoutDashboard className="size-4" aria-hidden="true" />
                  <span>Dashboard Saya</span>
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-slate-200 hover:bg-white/10 hover:text-white"
                onClick={() => {
                  void signOut('manual');
                }}
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </Button>
            </>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-slate-100 hover:bg-white/10 hover:text-white"
              >
                <Link to="/tamu/daftar">
                  <UserPlus className="size-4" aria-hidden="true" />
                  <span className="sm:hidden">Tamu</span>
                  <span className="hidden sm:inline">Kunjungan Tamu</span>
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="min-h-11 bg-campus-blue px-4 text-white hover:bg-campus-blue/90"
              >
                <Link to="/login">
                  <LogIn className="size-4" aria-hidden="true" />
                  <span>Masuk</span>
                </Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
