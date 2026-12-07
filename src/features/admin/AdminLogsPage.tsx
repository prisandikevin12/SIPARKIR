import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertCircle, Eye, RefreshCw, Search } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { formatTanggalWIB } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { Json } from '@/types/database';
import type { PeranPengguna } from '@/types/domain';

interface AuditLogRow {
  id_log: string;
  id_pengguna: string | null;
  aksi: string;
  objek: string;
  detail: Json;
  waktu: string;
  pengguna: {
    nama: string;
    username: string;
    peran: PeranPengguna;
  } | null;
}

export default function AdminLogsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState('semua');
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);

  const logsQuery = useQuery<AuditLogRow[]>({
    queryKey: queryKeys.logAktivitas.all,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('log_aktivitas')
        .select(
          `
          id_log,
          id_pengguna,
          aksi,
          objek,
          detail,
          waktu,
          pengguna(nama, username, peran)
        `,
        )
        .order('waktu', { ascending: false })
        .limit(200);

      if (error) throw new Error(error.message);
      return (data as unknown as AuditLogRow[] | null) ?? [];
    },
  });

  const logs = logsQuery.data ?? [];

  const distinctActions = useMemo(() => {
    const set = new Set<string>();
    for (const row of logs) {
      set.add(row.aksi);
    }
    return Array.from(set).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return logs.filter((row) => {
      if (actionFilter !== 'semua' && row.aksi !== actionFilter) return false;
      if (!keyword) return true;
      return (
        row.aksi.toLowerCase().includes(keyword) ||
        row.objek.toLowerCase().includes(keyword) ||
        (row.pengguna?.username ?? '').toLowerCase().includes(keyword) ||
        (row.pengguna?.nama ?? '').toLowerCase().includes(keyword) ||
        JSON.stringify(row.detail).toLowerCase().includes(keyword)
      );
    });
  }, [actionFilter, logs, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-primary sm:text-2xl">
            Log Aktivitas &amp; Audit Trail Sistem
          </h1>
          <p className="text-sm text-muted-foreground">
            Rekam jejak permanen seluruh operasi kritikal: login, gerbang
            ANPR, Anti-Ghost Ticket, pembayaran, dan verifikasi STNK.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={logsQuery.isFetching}
          onClick={() => {
            void logsQuery.refetch();
          }}
          className="min-h-11 shrink-0"
        >
          <RefreshCw
            className={cn('size-4', logsQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-7">
          <Search
            className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Cari aksi, objek, pengguna, atau detail log"
            placeholder="Cari objek, aksi, username, atau detail..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-11 pl-9"
          />
        </div>

        <div className="md:col-span-5">
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger aria-label="Filter jenis aksi audit" className="h-11">
              <SelectValue placeholder="Semua Aksi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semua">Semua Jenis Aksi</SelectItem>
              {distinctActions.map((aksi) => (
                <SelectItem key={aksi} value={aksi}>
                  {aksi}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {logsQuery.isError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Gagal Memuat Log Aktivitas</AlertTitle>
          <AlertDescription>
            {logsQuery.error instanceof Error
              ? logsQuery.error.message
              : 'Terjadi kesalahan saat membaca log_aktivitas.'}
          </AlertDescription>
        </Alert>
      )}

      {logsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="Tidak Ada Entri Log"
          description="Belum ada catatan log aktivitas yang sesuai dengan filter Anda."
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu (WIB)</TableHead>
                  <TableHead>Aksi</TableHead>
                  <TableHead>Pelaku</TableHead>
                  <TableHead>Objek</TableHead>
                  <TableHead className="text-right">Detail JSON</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((row) => (
                  <TableRow key={row.id_log}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatTanggalWIB(row.waktu, { includeSeconds: true })}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.aksi.includes('MISMATCH') ||
                          row.aksi.includes('TERKUNCI')
                            ? 'destructive'
                            : row.aksi.includes('DARURAT')
                              ? 'warning'
                              : 'outline'
                        }
                        className="font-mono text-[11px]"
                      >
                        {row.aksi}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.pengguna ? (
                        <div>
                          <p className="font-medium text-foreground">
                            {row.pengguna.nama}
                          </p>
                          <p className="text-muted-foreground tabular-nums">
                            {row.pengguna.username}
                          </p>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          Sistem / Tamu
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate font-mono text-xs text-muted-foreground">
                      {row.objek}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedLog(row)}
                        className="min-h-9"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        <span>Detail</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-3 md:hidden">
            {filteredLogs.map((row) => (
              <Card key={row.id_log}>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {row.aksi}
                    </Badge>
                    <span className="text-muted-foreground tabular-nums">
                      {formatTanggalWIB(row.waktu)}
                    </span>
                  </div>
                  <p className="font-mono text-muted-foreground">
                    {row.objek}
                  </p>
                  <p className="text-foreground">
                    Pelaku: {row.pengguna?.nama ?? 'Sistem / Tamu'}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedLog(row)}
                    className="min-h-10 w-full"
                  >
                    Lihat Detail JSON
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-mono text-base">
              {selectedLog?.aksi ?? ''}
            </DialogTitle>
            <DialogDescription>
              {selectedLog
                ? `${formatTanggalWIB(selectedLog.waktu, { includeSeconds: true })} · ${selectedLog.objek}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedLog && (
            <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-slate-950 p-4 font-mono text-xs text-slate-100">
              {JSON.stringify(selectedLog.detail, null, 2)}
            </pre>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedLog(null)}
              className="min-h-11"
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
