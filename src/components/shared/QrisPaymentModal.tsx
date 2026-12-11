import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Loader2,
  LockOpen,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatRupiah, formatTanggalWIB } from '@/lib/formatters';
import { supabase } from '@/lib/supabase';
import type { ConfirmPaymentResult } from '@/types/domain';

const SANDBOX_TTL_SECONDS = 5 * 60;

interface QrisPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  idTransaksi: string;
  kodeTiket: string;
  platNomor: string;
  namaArea?: string;
  nominal: number;
  tokenTiket?: string | null;
  onSuccess?: (result: ConfirmPaymentResult) => void;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QrisPaymentModal({
  open,
  onOpenChange,
  idTransaksi,
  kodeTiket,
  platNomor,
  namaArea,
  nominal,
  tokenTiket = null,
  onSuccess,
}: QrisPaymentModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(SANDBOX_TTL_SECONDS);
  const [receipt, setReceipt] = useState<ConfirmPaymentResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifyStage, setVerifyStage] = useState<'idle' | 'callback' | 'confirming'>('idle');

  useEffect(() => {
    if (!open) {
      setVerifyStage('idle');
      return;
    }
    setSecondsLeft(SANDBOX_TTL_SECONDS);
    setReceipt(null);
    setErrorMsg(null);
    setVerifyStage('idle');
  }, [open, idTransaksi]);

  useEffect(() => {
    if (!open || receipt || secondsLeft <= 0) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [open, receipt, secondsLeft]);

  const payMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg(null);
      setVerifyStage('callback');
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 650);
      });
      setVerifyStage('confirming');

      const { data, error } = await supabase.rpc('rpc_confirm_payment', {
        p_id_transaksi: idTransaksi,
        p_metode: 'qris',
        p_pakai_eco_point: false,
        p_token_tiket: tokenTiket ?? null,
      });

      if (error) {
        throw new Error(error.message);
      }

      return data as unknown as ConfirmPaymentResult;
    },
    onSuccess: (result) => {
      setReceipt(result);
      toast.success(
        `Pembayaran QRIS Sandbox lunas (${formatRupiah(result.jumlah_dibayar)}).`,
      );
      onSuccess?.(result);
    },
    onError: (err) => {
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menyelesaikan pembayaran QRIS Sandbox.';
      setErrorMsg(message);
      toast.error(message);
    },
    onSettled: () => {
      setVerifyStage('idle');
    },
  });

  const isExpired = !receipt && secondsLeft <= 0;
  const qrisPayload = `SIPARKIR-QRIS-SANDBOX|${kodeTiket}|${platNomor}|IDR${nominal}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">Mode Sandbox Pembayaran</Badge>
            <Badge variant="outline" className="font-mono tabular-nums">
              {kodeTiket}
            </Badge>
          </div>
          <DialogTitle className="pt-1 text-primary">
            Pembayaran QRIS Kampus
          </DialogTitle>
          <DialogDescription>
            Universitas Esa Unggul, Kampus Kebon Jeruk (Simulasi QRIS Terverifikasi
            via RPC).
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>Pembayaran Gagal</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        {receipt ? (
          <div className="space-y-4">
            <Alert variant="success">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <AlertTitle>Pembayaran LUNAS ({receipt.gate_action})</AlertTitle>
              <AlertDescription className="space-y-1">
                <p>
                  Transaksi <strong>{receipt.kode_tiket}</strong> telah ditutup dan
                  palang gerbang keluar siap dibuka.
                </p>
                {receipt.poin_didapat > 0 && (
                  <p className="font-semibold text-emerald-900 tabular-nums">
                    Bonus Kendaraan Listrik: +{receipt.poin_didapat} Eco-Point
                    (Saldo baru: {receipt.saldo_eco_points_baru} poin).
                  </p>
                )}
              </AlertDescription>
            </Alert>

            <dl className="space-y-2 rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Referensi Sandbox</dt>
                <dd className="font-mono text-xs font-semibold text-primary tabular-nums">
                  {receipt.referensi_sandbox ?? '-'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Total Dibayar</dt>
                <dd className="font-heading font-bold text-primary tabular-nums">
                  {formatRupiah(receipt.jumlah_dibayar)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Waktu Lunas</dt>
                <dd className="text-xs font-medium text-foreground tabular-nums">
                  {formatTanggalWIB(receipt.waktu_keluar)}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-3">
              <div>
                <p className="text-xs text-muted-foreground">Total Tagihan</p>
                <p className="font-heading text-2xl font-bold text-primary tabular-nums">
                  {formatRupiah(nominal)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Batas Waktu</p>
                <p
                  className={
                    isExpired
                      ? 'font-mono text-sm font-bold text-destructive tabular-nums'
                      : 'inline-flex items-center gap-1 font-mono text-sm font-bold text-primary tabular-nums'
                  }
                >
                  <Clock3 className="size-3.5" aria-hidden="true" />
                  <span>{isExpired ? 'Kedaluwarsa' : formatCountdown(secondsLeft)}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-white p-4">
              <QRCodeCanvas
                value={qrisPayload}
                size={196}
                level="M"
                marginSize={4}
                bgColor="#FFFFFF"
                fgColor="#0F294A"
                title={`QRIS Sandbox ${kodeTiket}`}
              />
              <p className="text-center text-xs text-muted-foreground">
                {platNomor}
                {namaArea ? ` · ${namaArea}` : ''}
              </p>
            </div>

            {isExpired ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setSecondsLeft(SANDBOX_TTL_SECONDS)}
                className="min-h-11 w-full"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Perbarui Sesi QRIS Sandbox</span>
              </Button>
            ) : (
              <div className="space-y-2.5">
                {payMutation.isPending && (
                  <div
                    role="status"
                    className="flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-medium text-primary"
                  >
                    <Loader2
                      className="size-3.5 animate-spin text-campus-blue"
                      aria-hidden="true"
                    />
                    <span>
                      {verifyStage === 'callback'
                        ? 'Memverifikasi callback sandbox...'
                        : 'Mengonfirmasi transaksi via RPC...'}
                    </span>
                  </div>
                )}

                <Button
                  type="button"
                  variant="success"
                  disabled={payMutation.isPending}
                  onClick={() => payMutation.mutate()}
                  className="min-h-11 w-full"
                >
                  {payMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <QrCode className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {payMutation.isPending
                      ? verifyStage === 'callback'
                        ? 'Memverifikasi callback sandbox...'
                        : 'Mengonfirmasi pembayaran...'
                      : 'Simulasikan Pembayaran QRIS Berhasil (Sandbox)'}
                  </span>
                </Button>

                <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
                  <ShieldCheck
                    className="mt-0.5 size-3.5 shrink-0 text-campus-blue"
                    aria-hidden="true"
                  />
                  <span>
                    Mode Sandbox: Pada lingkungan produksi, verifikasi dilakukan
                    melalui webhook HMAC server-to-server dari penyedia QRIS.
                  </span>
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant={receipt ? 'navy' : 'outline'}
            onClick={() => onOpenChange(false)}
            className="min-h-11 w-full sm:w-auto"
          >
            {receipt ? (
              <>
                <LockOpen className="size-4" aria-hidden="true" />
                <span>Selesai</span>
              </>
            ) : (
              <span>Tutup</span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
