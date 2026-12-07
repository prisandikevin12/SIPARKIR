import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  LockOpen,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/hooks/useAuth';
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  PERAN_LABELS,
  type AdminUnlockUserResult,
  type Pengguna,
  type PeranPengguna,
  type StatusPengguna,
} from '@/types/domain';

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const qc = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'semua' | PeranPengguna>('semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | StatusPengguna>(
    'semua',
  );
  const [statusToggleTarget, setStatusToggleTarget] = useState<{
    target: Pengguna;
    nextStatus: 'aktif' | 'nonaktif';
  } | null>(null);

  const usersQuery = useQuery<Pengguna[]>({
    queryKey: queryKeys.pengguna.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pengguna')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const unlockMutation = useMutation({
    mutationFn: async (idPengguna: string) => {
      const { data, error } = await supabase.rpc('rpc_admin_unlock_user', {
        p_id_pengguna: idPengguna,
      });

      if (error) throw new Error(error.message);
      return data as unknown as AdminUnlockUserResult;
    },
    onSuccess: (res) => {
      toast.success(`Kunci akun ${res.username} berhasil dibuka.`);
      void qc.invalidateQueries({ queryKey: queryKeys.pengguna.all });
      void qc.invalidateQueries({ queryKey: ['admin', 'overview-counts'] });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuka kunci akun.',
      );
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (params: {
      idPengguna: string;
      nextStatus: 'aktif' | 'nonaktif';
    }) => {
      const { error } = await supabase
        .from('pengguna')
        .update({ status: params.nextStatus })
        .eq('id_pengguna', params.idPengguna);

      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success('Status akun pengguna berhasil diperbarui.');
      setStatusToggleTarget(null);
      void qc.invalidateQueries({ queryKey: queryKeys.pengguna.all });
    },
    onError: (err) => {
      setStatusToggleTarget(null);
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengubah status pengguna.',
      );
    },
  });

  const users = usersQuery.data ?? [];

  const filteredUsers = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'semua' && u.peran !== roleFilter) return false;
      if (statusFilter !== 'semua' && u.status !== statusFilter) return false;
      if (!keyword) return true;
      return (
        u.nama.toLowerCase().includes(keyword) ||
        u.username.toLowerCase().includes(keyword) ||
        u.email.toLowerCase().includes(keyword)
      );
    });
  }, [roleFilter, searchTerm, statusFilter, users]);

  const lockedCount = users.filter((u) => u.status === 'terkunci').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
              Manajemen Pengguna &amp; Kunci Akun
            </h1>
            {lockedCount > 0 && (
              <Badge variant="destructive" className="tabular-nums">
                {lockedCount} Terkunci
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Kelola status aktif pengguna dan buka kunci akun yang terkunci
            otomatis setelah 5 kali gagal login.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={usersQuery.isFetching}
          onClick={() => {
            void usersQuery.refetch();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn('size-4', usersQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search
            className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Cari nama, NIM/NIP, atau email pengguna"
            placeholder="Cari nama, NIM/NIP, atau email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-11 pl-9"
          />
        </div>

        <div className="md:col-span-3">
          <Select
            value={roleFilter}
            onValueChange={(v) => setRoleFilter(v as 'semua' | PeranPengguna)}
          >
            <SelectTrigger aria-label="Filter peran pengguna" className="h-11">
              <SelectValue placeholder="Semua Peran" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semua">Semua Peran</SelectItem>
              <SelectItem value="civitas">Civitas Akademika</SelectItem>
              <SelectItem value="petugas">Petugas Parkir</SelectItem>
              <SelectItem value="admin">Administrator</SelectItem>
              <SelectItem value="pimpinan">Pimpinan</SelectItem>
              <SelectItem value="tamu">Tamu Kampus</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-3">
          <Select
            value={statusFilter}
            onValueChange={(v) =>
              setStatusFilter(v as 'semua' | StatusPengguna)
            }
          >
            <SelectTrigger aria-label="Filter status akun" className="h-11">
              <SelectValue placeholder="Semua Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semua">Semua Status</SelectItem>
              <SelectItem value="aktif">Aktif</SelectItem>
              <SelectItem value="terkunci">Terkunci (5x Gagal)</SelectItem>
              <SelectItem value="nonaktif">Nonaktif</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {usersQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Daftar Pengguna</AlertTitle>
          <AlertDescription>
            {usersQuery.error instanceof Error
              ? usersQuery.error.message
              : 'Terjadi kesalahan saat membaca tabel pengguna.'}
          </AlertDescription>
        </Alert>
      )}

      {usersQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Tidak Ada Pengguna Ditemukan"
          description="Sesuaikan kata kunci pencarian atau filter peran/status."
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama &amp; Email</TableHead>
                  <TableHead>NIM / NIP / Username</TableHead>
                  <TableHead>Peran</TableHead>
                  <TableHead>Eco-Point</TableHead>
                  <TableHead>Status &amp; Keamanan</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id_pengguna === currentUser?.id;
                  return (
                    <TableRow key={u.id_pengguna}>
                      <TableCell>
                        <p className="font-medium text-foreground">{u.nama}</p>
                        <p className="text-xs text-muted-foreground">
                          {u.email}
                        </p>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-primary tabular-nums">
                        {u.username}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{PERAN_LABELS[u.peran]}</Badge>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {u.eco_points} poin
                      </TableCell>
                      <TableCell className="space-y-1">
                        <StatusBadge kind="pengguna" value={u.status} />
                        {u.status === 'terkunci' && u.locked_until && (
                          <p className="text-[11px] text-destructive tabular-nums">
                            Hingga {formatTanggalWIB(u.locked_until)}
                          </p>
                        )}
                        {u.failed_login_attempts > 0 &&
                          u.status !== 'terkunci' && (
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              Gagal login: {u.failed_login_attempts}x
                            </p>
                          )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {u.status === 'terkunci' && (
                            <Button
                              type="button"
                              variant="default"
                              size="sm"
                              disabled={unlockMutation.isPending}
                              onClick={() => unlockMutation.mutate(u.id_pengguna)}
                              className="min-h-9 bg-campus-blue text-white hover:bg-campus-blue/90"
                            >
                              <LockOpen className="size-3.5" aria-hidden="true" />
                              <span>Buka Kunci</span>
                            </Button>
                          )}

                          {u.status !== 'terkunci' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isSelf}
                              onClick={() =>
                                setStatusToggleTarget({
                                  target: u,
                                  nextStatus:
                                    u.status === 'aktif' ? 'nonaktif' : 'aktif',
                                })
                              }
                              className="min-h-9"
                            >
                              {u.status === 'aktif' ? (
                                <>
                                  <UserX
                                    className="size-3.5 text-destructive"
                                    aria-hidden="true"
                                  />
                                  <span>Nonaktifkan</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck
                                    className="size-3.5 text-success"
                                    aria-hidden="true"
                                  />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-3 md:hidden">
            {filteredUsers.map((u) => {
              const isSelf = u.id_pengguna === currentUser?.id;
              return (
                <Card key={u.id_pengguna}>
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-heading text-sm font-bold text-primary">
                          {u.nama}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {u.username} · {u.email}
                        </p>
                      </div>
                      <StatusBadge kind="pengguna" value={u.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{PERAN_LABELS[u.peran]}</Badge>
                      <span className="font-semibold text-foreground tabular-nums">
                        {u.eco_points} Eco-Point
                      </span>
                    </div>

                    {u.status === 'terkunci' ? (
                      <Button
                        type="button"
                        disabled={unlockMutation.isPending}
                        onClick={() => unlockMutation.mutate(u.id_pengguna)}
                        className="min-h-11 w-full bg-campus-blue text-white"
                      >
                        <LockOpen className="size-4" aria-hidden="true" />
                        <span>Buka Kunci Akun</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSelf}
                        onClick={() =>
                          setStatusToggleTarget({
                            target: u,
                            nextStatus:
                              u.status === 'aktif' ? 'nonaktif' : 'aktif',
                          })
                        }
                        className="min-h-11 w-full"
                      >
                        {u.status === 'aktif' ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(statusToggleTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusToggleTarget(null);
        }}
        title={
          statusToggleTarget?.nextStatus === 'nonaktif'
            ? 'Nonaktifkan Akun Pengguna?'
            : 'Aktifkan Kembali Akun?'
        }
        description={
          statusToggleTarget
            ? `Akun ${statusToggleTarget.target.nama} (${statusToggleTarget.target.username}) akan diubah statusnya menjadi ${statusToggleTarget.nextStatus}.`
            : ''
        }
        confirmLabel="Ya, Ubah Status"
        variant={
          statusToggleTarget?.nextStatus === 'nonaktif'
            ? 'destructive'
            : 'default'
        }
        isLoading={toggleStatusMutation.isPending}
        onConfirm={() => {
          if (statusToggleTarget) {
            toggleStatusMutation.mutate({
              idPengguna: statusToggleTarget.target.id_pengguna,
              nextStatus: statusToggleTarget.nextStatus,
            });
          }
        }}
      />
    </div>
  );
}
