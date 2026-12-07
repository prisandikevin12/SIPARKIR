import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { Clock3, LogOut, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { queryClient } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Pengguna } from '@/types/domain';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const WARNING_BEFORE_MS = 60 * 1000;
const WARNING_TRIGGER_MS = IDLE_TIMEOUT_MS - WARNING_BEFORE_MS;

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Pengguna | null;
  isLoading: boolean;
  isProfileLoading: boolean;
  refreshProfile: () => Promise<Pengguna | null>;
  signOut: (reason?: 'manual' | 'idle') => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(!isSupabaseConfigured);
  const [profile, setProfile] = useState<Pengguna | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);

  const [idleWarningOpen, setIdleWarningOpen] = useState(false);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(60);

  const warningTimerRef = useRef<number | null>(null);
  const logoutTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const idleWarningOpenRef = useRef(false);

  useEffect(() => {
    idleWarningOpenRef.current = idleWarningOpen;
  }, [idleWarningOpen]);

  const clearIdleTimers = useCallback(() => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (logoutTimerRef.current !== null) {
      window.clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const signOut = useCallback(
    async (reason: 'manual' | 'idle' = 'manual') => {
      clearIdleTimers();
      setIdleWarningOpen(false);
      setProfile(null);
      setSession(null);
      queryClient.clear();

      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }

      if (reason === 'idle') {
        toast.warning('Sesi Anda berakhir otomatis setelah 30 menit tidak aktif.');
      }
    },
    [clearIdleTimers],
  );

  const fetchProfileById = useCallback(
    async (userId: string): Promise<Pengguna | null> => {
      if (!isSupabaseConfigured) return null;

      setIsProfileLoading(true);
      try {
        const { data, error } = await supabase
          .from('pengguna')
          .select('*')
          .eq('id_pengguna', userId)
          .maybeSingle();

        if (error) {
          toast.error('Gagal memuat profil pengguna.');
          return null;
        }

        if (!data) {
          setProfile(null);
          return null;
        }

        if (data.status === 'nonaktif') {
          toast.error('Akun Anda berstatus nonaktif. Hubungi Administrator Parkir.');
          await supabase.auth.signOut();
          setProfile(null);
          setSession(null);
          queryClient.clear();
          return null;
        }

        if (data.status === 'terkunci') {
          toast.error('Akun Anda sedang terkunci sementara. Silakan coba lagi nanti.');
          await supabase.auth.signOut();
          setProfile(null);
          setSession(null);
          queryClient.clear();
          return null;
        }

        setProfile(data);
        return data;
      } finally {
        setIsProfileLoading(false);
      }
    },
    [],
  );

  const refreshProfile = useCallback(async (): Promise<Pengguna | null> => {
    const uid = session?.user?.id;
    if (!uid) return null;
    return fetchProfileById(uid);
  }, [fetchProfileById, session?.user?.id]);

  // Sinkronisasi Supabase Auth session tanpa async query di dalam callback onAuthStateChange
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsAuthReady(true);
      return;
    }

    let isMounted = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSession(data.session ?? null);
      setIsAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession ?? null);
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        setIdleWarningOpen(false);
        queryClient.clear();
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Ambil profil pengguna dari public.pengguna saat session.user.id berubah
  const userId = session?.user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setIsProfileLoading(false);
      return;
    }
    void fetchProfileById(userId);
  }, [fetchProfileById, userId]);

  const scheduleIdleTimers = useCallback(() => {
    clearIdleTimers();
    const logoutDeadline = Date.now() + IDLE_TIMEOUT_MS;

    warningTimerRef.current = window.setTimeout(() => {
      setIdleWarningOpen(true);
      setIdleSecondsLeft(Math.max(1, Math.ceil((logoutDeadline - Date.now()) / 1000)));

      countdownIntervalRef.current = window.setInterval(() => {
        const remaining = Math.max(0, Math.ceil((logoutDeadline - Date.now()) / 1000));
        setIdleSecondsLeft(remaining);
      }, 1000);
    }, WARNING_TRIGGER_MS);

    logoutTimerRef.current = window.setTimeout(() => {
      void signOut('idle');
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimers, signOut]);

  const handleStaySignedIn = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdleWarningOpen(false);
    setIdleSecondsLeft(60);
    scheduleIdleTimers();
  }, [scheduleIdleTimers]);

  // Pelacak aktivitas idle 30 menit (NKF-01)
  useEffect(() => {
    if (!userId) {
      clearIdleTimers();
      setIdleWarningOpen(false);
      return;
    }

    lastActivityRef.current = Date.now();
    scheduleIdleTimers();

    const handleActivity = () => {
      if (idleWarningOpenRef.current) return;
      const now = Date.now();
      if (now - lastActivityRef.current < 1000) return;
      lastActivityRef.current = now;
      scheduleIdleTimers();
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
      'click',
    ];

    for (const eventName of events) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }

    return () => {
      clearIdleTimers();
      for (const eventName of events) {
        window.removeEventListener(eventName, handleActivity);
      }
    };
  }, [clearIdleTimers, scheduleIdleTimers, userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isLoading: !isAuthReady || (Boolean(session?.user) && isProfileLoading && !profile),
      isProfileLoading,
      refreshProfile,
      signOut,
    }),
    [isAuthReady, isProfileLoading, profile, refreshProfile, session, signOut],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}

      <Dialog
        open={idleWarningOpen}
        onOpenChange={(open) => {
          if (open) setIdleWarningOpen(true);
        }}
      >
        <DialogContent hideCloseButton>
          <DialogHeader>
            <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-amber-50 text-warning">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </div>
            <DialogTitle>Sesi Akan Berakhir Otomatis</DialogTitle>
            <DialogDescription>
              Demi keamanan akun parkir kampus (NKF-01), sistem akan mengeluarkan Anda
              setelah 30 menit tanpa aktivitas.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm">
            <span className="flex items-center gap-2 font-medium text-amber-950">
              <Clock3 className="size-4 text-warning" aria-hidden="true" />
              Waktu tersisa sebelum keluar
            </span>
            <span className="font-heading text-lg font-bold text-warning tabular-nums">
              {idleSecondsLeft} detik
            </span>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void signOut('manual');
              }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Keluar Sekarang
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={handleStaySignedIn}
            >
              Tetap Masuk
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
