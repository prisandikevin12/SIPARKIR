import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  LockOpen,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Ticket,
} from 'lucide-react';
import { toast } from 'sonner';
import { PublicHeader } from '@/components/layout/PublicHeader';
import { EmptyState } from '@/components/shared/EmptyState';
import { QrTicketCard } from '@/components/shared/QrTicketCard';
import { QrisPaymentModal } from '@/components/shared/QrisPaymentModal';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatDurasiParkir,
  formatRupiah,
  formatTanggalWIB,
} from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import {
  METODE_PEMBAYARAN_LABELS,
  type GuestTicketResult,
} from '@/types/domain';

export default function GuestTicketPage() {
  const { token = '' } = useParams<{ token: string }>();
  const qc = useQueryClient();

  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const normalizedToken = decodeURIComponent(token).trim().toUpperCase();

  const ticketQuery = useQuery<GuestTicketResult>({
    queryKey: queryKeys.transaksi.guestTicket(normalizedToken || 'empty'),
    enabled: isSupabaseConfigured && Boolean(normalizedToken),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('rpc_get_guest_ticket', {
        p_token_tiket: normalizedToken,
      });

      if (error) throw new Error(error.message);
      return data as unknown as GuestTicketResult;
    },
  });

  const handleCopyTicketLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      toast.success('Tautan tiket tamu berhasil disalin.');
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toast.error('Gagal menyalin tautan tiket.');
    }
  };

  const ticket = ticketQuery.data;
  const isFound = Boolean(ticket && ticket.found);
  const resolvedTicket = ticket && ticket.found ? ticket : null;

  const isPaid = Boolean(
    resolvedTicket &&
      (resolvedTicket.status_transaksi === 'selesai' ||
        resolvedTicket.status_kunjungan === 'selesai' ||
        resolvedTicket.status_transaksi === 'lunas' ||
        resolvedTicket.pembayaran_terakhir?.status === 'lunas'),
  );
  const isAnomaly = resolvedTicket?.status_transaksi === 'anomali';

  const guestTicketQrUrl =
    resolvedTicket && typeof window !== 'undefined'
      ? `${window.location.origin}/tamu/tiket/${encodeURIComponent(resolvedTicket.token_tiket)}`
      : resolvedTicket
        ? `/tamu/tiket/${encodeURIComponent(resolvedTicket.token_tiket)}`
        : '';

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 min-h-9">
              <Link to="/tamu/daftar">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Pendaftaran Tamu</span>
              </Link>
            </Button>
            <h1 className="font-heading text-2xl font-bold text-primary">
              Karcis Digital Parkir Tamu
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void handleCopyTicketLink();
              }}
              className="min-h-10"
            >
              {linkCopied ? (
                <Check className="size-4 text-success" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              <span>{linkCopied ? 'Tautan Tersalin' : 'Salin Tautan Tiket'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={ticketQuery.isFetching}
              onClick={() => {
                void ticketQuery.refetch();
              }}
              className="min-h-10"
            >
              <RefreshCw
                className={cn('size-4', ticketQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </Button>
          </div>
        </div>

        {ticketQuery.isError && (
          <Alert variant="destructive" className="mb-6">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>Gagal Memuat Tiket Tamu</AlertTitle>
            <AlertDescription>
              {ticketQuery.error instanceof Error
                ? ticketQuery.error.message
                : 'Terjadi kesalahan saat membaca data tiket.'}
            </AlertDescription>
          </Alert>
        )}

        {ticketQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Skeleton className="h-80 w-full rounded-xl lg:col-span-5" />
            <Skeleton className="h-80 w-full rounded-xl lg:col-span-7" />
          </div>
        ) : !isFound || !resolvedTicket ? (
          <EmptyState
            icon={Ticket}
            title="Tiket Tamu Tidak Ditemukan"
            description={`Tidak ada data kunjungan tamu untuk token atau kode tiket "${normalizedToken}".`}
            action={
              <Button asChild variant="navy" className="min-h-11">
                <Link to="/tamu/daftar">Kembali ke Pendaftaran Tamu</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {isPaid && (
              <Alert variant="success" className="border-emerald-300 bg-emerald-50">
                <LockOpen className="size-5" aria-hidden="true" />
                <AlertTitle className="text-base font-bold text-emerald-950">
                  LUNAS / PALANG TERBUKA
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-emerald-950 tabular-nums">
                  <p>
                    Pembayaran untuk tiket{' '}
                    <strong>{resolvedTicket.kode_tiket}</strong> telah
                    terverifikasi. Silakan tunjukkan QR ini saat melewati gerbang
                    keluar kampus.
                  </p>
                  {resolvedTicket.pembayaran_terakhir && (
                    <p className="text-xs">
                      Metode:{' '}
                      <strong>
                        {
                          METODE_PEMBAYARAN_LABELS[
                            resolvedTicket.pembayaran_terakhir.metode
                          ]
                        }
                      </strong>{' '}
                      · Jumlah:{' '}
                      <strong>
                        {formatRupiah(resolvedTicket.pembayaran_terakhir.jumlah)}
                      </strong>
                      {resolvedTicket.pembayaran_terakhir.referensi_sandbox
                        ? ` · Ref: ${resolvedTicket.pembayaran_terakhir.referensi_sandbox}`
                        : ''}
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {isAnomaly && (
              <Alert variant="destructive">
                <ShieldAlert className="size-4" aria-hidden="true" />
                <AlertTitle>Transaksi Dalam Pemeriksaan Petugas</AlertTitle>
                <AlertDescription>
                  Tiket {resolvedTicket.kode_tiket} berstatus anomali di gerbang
                  keluar. Silakan temui petugas pos jaga terdekat dengan membawa
                  STNK kendaraan.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <QrTicketCard
                  title={`Karcis Digital ${resolvedTicket.kode_tiket}`}
                  subtitle={`Token Tamu: ${resolvedTicket.token_tiket}`}
                  code={resolvedTicket.kode_tiket}
                  qrValue={guestTicketQrUrl}
                  downloadFileName={`tiket-tamu-${resolvedTicket.kode_tiket}`}
                  metadata={[
                    { label: 'Plat Nomor', value: resolvedTicket.plat_nomor },
                    { label: 'Area Parkir', value: resolvedTicket.nama_area },
                    {
                      label: 'Waktu Masuk',
                      value: formatTanggalWIB(resolvedTicket.waktu_masuk),
                    },
                    {
                      label: 'Tarif Parkir',
                      value: formatRupiah(resolvedTicket.biaya),
                    },
                  ]}
                />
              </div>

              <div className="lg:col-span-7">
                <Card className="h-full">
                  <CardHeader className="border-b border-border pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base text-primary">
                          Informasi Kunjungan Tamu
                        </CardTitle>
                        <CardDescription>
                          Universitas Esa Unggul, Kampus Kebon Jeruk
                        </CardDescription>
                      </div>
                      <StatusBadge
                        kind="transaksi"
                        value={resolvedTicket.status_transaksi}
                      />
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5 pt-5">
                    <dl className="grid grid-cols-1 gap-3.5 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Nama Tamu
                        </dt>
                        <dd className="font-medium text-foreground">
                          {resolvedTicket.nama}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Plat Nomor
                        </dt>
                        <dd className="font-heading font-bold text-primary tabular-nums">
                          {resolvedTicket.plat_nomor}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">
                          Tujuan Kunjungan
                        </dt>
                        <dd className="font-medium text-foreground">
                          {resolvedTicket.tujuan}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Area Parkir
                        </dt>
                        <dd className="font-medium text-foreground">
                          {resolvedTicket.nama_area}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Durasi Parkir
                        </dt>
                        <dd className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                          <Clock3
                            className="size-3.5 text-campus-blue"
                            aria-hidden="true"
                          />
                          <span>
                            {formatDurasiParkir(
                              resolvedTicket.waktu_masuk,
                              resolvedTicket.waktu_keluar,
                            )}
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Waktu Masuk
                        </dt>
                        <dd className="text-xs font-medium text-foreground tabular-nums">
                          {formatTanggalWIB(resolvedTicket.waktu_masuk)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Waktu Keluar
                        </dt>
                        <dd className="text-xs font-medium text-foreground tabular-nums">
                          {resolvedTicket.waktu_keluar
                            ? formatTanggalWIB(resolvedTicket.waktu_keluar)
                            : 'Belum keluar'}
                        </dd>
                      </div>
                    </dl>

                    {!isPaid && !isAnomaly && (
                      <div className="space-y-3 border-t border-border pt-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium text-muted-foreground">
                            Total Biaya Parkir
                          </span>
                          <span className="font-heading text-2xl font-bold text-primary tabular-nums">
                            {formatRupiah(resolvedTicket.biaya)}
                          </span>
                        </div>

                        <Button
                          type="button"
                          onClick={() => setQrisModalOpen(true)}
                          className="min-h-11 w-full bg-campus-blue text-white hover:bg-campus-blue/90"
                        >
                          <QrCode className="size-4" aria-hidden="true" />
                          <span>
                            Bayar via QRIS Sandbox (
                            {formatRupiah(resolvedTicket.biaya)})
                          </span>
                        </Button>

                        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                          <Banknote
                            className="mt-0.5 size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <p>
                            Ingin membayar tunai? Tunjukkan QR Karcis Digital di
                            samping kepada petugas pos keluar untuk konfirmasi
                            pembayaran tunai.
                          </p>
                        </div>
                      </div>
                    )}

                    {isPaid && (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-sm font-medium text-emerald-950">
                        <CheckCircle2
                          className="size-4 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <span>
                          Status transaksi: Selesai &amp; Lunas. Terima kasih
                          telah berkunjung.
                        </span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>

            <QrisPaymentModal
              open={qrisModalOpen}
              onOpenChange={setQrisModalOpen}
              idTransaksi={resolvedTicket.id_transaksi}
              kodeTiket={resolvedTicket.kode_tiket}
              platNomor={resolvedTicket.plat_nomor}
              namaArea={resolvedTicket.nama_area}
              nominal={resolvedTicket.biaya}
              tokenTiket={resolvedTicket.token_tiket}
              onSuccess={() => {
                void qc.invalidateQueries({
                  queryKey: queryKeys.transaksi.guestTicket(normalizedToken),
                });
                void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
