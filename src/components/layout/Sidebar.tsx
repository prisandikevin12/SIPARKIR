import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PanelLeftClose, PanelLeftOpen, ParkingSquare } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getNavGroupsForRole } from '@/components/layout/navigation';
import { useAuth } from '@/hooks/useAuth';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { PERAN_LABELS } from '@/types/domain';

const SIDEBAR_STORAGE_KEY = 'siparkir_sidebar_collapsed';

interface SidebarProps {
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

function SidebarNavContent({
  collapsed,
  onNavigate,
  pendingCount,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  pendingCount: number;
}) {
  const { profile } = useAuth();
  if (!profile) return null;

  const groups = getNavGroupsForRole(profile.peran);

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.title} className="space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const showPendingBadge =
                item.to === '/admin/verifikasi' && pendingCount > 0;

              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={
                      item.to === '/' ||
                      item.to === '/civitas' ||
                      item.to === '/admin' ||
                      item.to === '/pimpinan'
                    }
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        'relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80',
                        collapsed && 'justify-center px-2',
                        isActive
                          ? 'bg-white/15 font-semibold text-white'
                          : 'font-medium text-slate-300 hover:bg-white/10 hover:text-white',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-campus-blue"
                          />
                        )}
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        {!collapsed && (
                          <>
                            <span className="flex-1 truncate">{item.label}</span>
                            {showPendingBadge && (
                              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 tabular-nums">
                                {pendingCount}
                              </span>
                            )}
                            {item.badgePhase && !showPendingBadge && (
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                {item.badgePhase}
                              </span>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function Sidebar({ mobileOpen, onMobileOpenChange }: SidebarProps) {
  const { profile } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Abaikan jika penyimpanan lokal dibatasi browser
    }
  }, [collapsed]);

  const pendingQuery = useQuery({
    queryKey: queryKeys.kendaraan.pending,
    enabled: isSupabaseConfigured && profile?.peran === 'admin',
    staleTime: 30_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('kendaraan')
        .select('id_kendaraan', { count: 'exact', head: true })
        .eq('status', 'menunggu');

      if (error) return 0;
      return count ?? 0;
    },
  });

  const pendingCount = pendingQuery.data ?? 0;

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Navigasi utama"
        className={cn(
          'hidden lg:flex lg:shrink-0 lg:flex-col border-r border-slate-800/40 bg-primary text-primary-foreground transition-[width] duration-200',
          collapsed ? 'lg:w-[72px]' : 'lg:w-64',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-white/10 px-3',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          {!collapsed && (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-campus-blue text-white">
                <ParkingSquare className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-heading text-sm font-bold text-white">
                  SIPARKIR
                </p>
                <p className="truncate text-[11px] text-slate-300">
                  {profile ? PERAN_LABELS[profile.peran] : 'Universitas Esa Unggul'}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            onClick={() => setCollapsed((prev) => !prev)}
            className="inline-flex size-10 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <SidebarNavContent collapsed={collapsed} pendingCount={pendingCount} />
      </aside>

      {/* Mobile Drawer */}
      <Dialog open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <DialogContent
          className="left-0 top-0 h-[100dvh] max-h-[100dvh] w-[280px] max-w-[85vw] translate-x-0 translate-y-0 rounded-none border-y-0 border-l-0 border-r border-slate-800 bg-primary p-0 text-primary-foreground"
        >
          <DialogHeader className="flex h-16 flex-row items-center gap-2.5 space-y-0 border-b border-white/10 px-4 pr-12">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-campus-blue text-white">
              <ParkingSquare className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 text-left">
              <DialogTitle className="truncate text-sm font-bold text-white">
                SIPARKIR
              </DialogTitle>
              <DialogDescription className="truncate text-[11px] text-slate-300">
                {profile ? PERAN_LABELS[profile.peran] : 'Universitas Esa Unggul'}
              </DialogDescription>
            </div>
          </DialogHeader>

          <nav aria-label="Menu navigasi mobile" className="flex flex-1 flex-col overflow-y-auto">
            <SidebarNavContent
              collapsed={false}
              pendingCount={pendingCount}
              onNavigate={() => onMobileOpenChange(false)}
            />
          </nav>
        </DialogContent>
      </Dialog>
    </>
  );
}
