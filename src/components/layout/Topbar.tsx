import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  ChevronDown,
  LogOut,
  Menu,
  Radio,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getPageTitleByPath } from '@/components/layout/navigation';
import { useAuth } from '@/hooks/useAuth';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PERAN_LABELS, type Notifikasi } from '@/types/domain';

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { profile, signOut } = useAuth();

  const pageTitle = getPageTitleByPath(location.pathname);

  const notificationsQuery = useQuery<Notifikasi[]>({
    queryKey: queryKeys.notifikasi.mine(profile?.id_pengguna ?? 'anon'),
    enabled: isSupabaseConfigured && Boolean(profile?.id_pengguna),
    staleTime: 30_000,
    queryFn: async () => {
      if (!profile) return [];
      const { data, error } = await supabase
        .from('notifikasi')
        .select('*')
        .eq('id_penerima', profile.id_pengguna)
        .order('waktu', { ascending: false })
        .limit(6);

      if (error) return [];
      return data ?? [];
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const { error } = await supabase
        .from('notifikasi')
        .update({ dibaca: true })
        .eq('id_notifikasi', notificationId);

      if (error) {
        throw new Error(error.message);
      }
    },
    onSuccess: () => {
      if (profile) {
        void qc.invalidateQueries({
          queryKey: queryKeys.notifikasi.mine(profile.id_pengguna),
        });
      }
    },
  });

  const notifications = notificationsQuery.data ?? [];
  const unreadCount = notifications.filter((item) => !item.dibaca).length;

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="min-h-11 gap-2 px-3 lg:hidden"
        >
          <Menu className="size-4" aria-hidden="true" />
          <span>Menu</span>
        </Button>

        <h2 className="truncate font-heading text-base font-semibold text-primary sm:text-lg">
          {pageTitle}
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {profile && (
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {PERAN_LABELS[profile.peran]}
          </Badge>
        )}

        {/* Notifikasi Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
              className="relative size-11"
            >
              <Bell className="size-4 text-primary" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Notifikasi Terbaru</span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                  {unreadCount} belum dibaca
                </span>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                Belum ada notifikasi baru.
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto">
                {notifications.map((item) => (
                  <DropdownMenuItem
                    key={item.id_notifikasi}
                    onClick={() => {
                      if (!item.dibaca) {
                        markReadMutation.mutate(item.id_notifikasi);
                      }
                    }}
                    className="flex flex-col items-start gap-1 py-2.5"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <p
                        className={
                          item.dibaca
                            ? 'text-xs text-muted-foreground'
                            : 'text-xs font-medium text-foreground'
                        }
                      >
                        {item.pesan}
                      </p>
                      {!item.dibaca && (
                        <CheckCheck
                          className="mt-0.5 size-3.5 shrink-0 text-campus-blue"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {formatTanggalWIB(item.waktu)}
                    </span>
                  </DropdownMenuItem>
                ))}
              </div>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              aria-label="Menu akun pengguna"
              className="min-h-11 gap-2 px-2"
            >
              <Avatar className="size-8">
                <AvatarFallback>
                  {profile ? getInitials(profile.nama) : 'UE'}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-[140px] truncate text-left text-sm font-medium text-foreground md:block">
                {profile?.nama ?? 'Pengguna'}
              </span>
              <ChevronDown
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="space-y-0.5">
              <p className="truncate text-sm font-semibold text-foreground">
                {profile?.nama}
              </p>
              <p className="truncate text-xs font-normal text-muted-foreground tabular-nums">
                {profile?.username} · {profile ? PERAN_LABELS[profile.peran] : ''}
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/" className="w-full">
                <Radio className="size-4 text-campus-blue" aria-hidden="true" />
                <span>Pantau Slot Kampus</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                void signOut('manual').then(() => {
                  navigate('/login', { replace: true });
                });
              }}
              className="text-destructive focus:bg-red-50 focus:text-destructive"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>Keluar</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
