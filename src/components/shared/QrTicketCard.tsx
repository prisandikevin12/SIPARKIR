import { useRef, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface QrMetaRow {
  label: string;
  value: string;
}

interface QrTicketCardProps {
  title: string;
  subtitle?: string;
  code: string;
  qrValue?: string;
  downloadFileName?: string;
  metadata?: QrMetaRow[];
  size?: number;
  className?: string;
}

export function QrTicketCard({
  title,
  subtitle,
  code,
  qrValue,
  downloadFileName,
  metadata = [],
  size = 192,
  className,
}: QrTicketCardProps) {
  const qrWrapperRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const encodedValue = qrValue ?? code;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success('Kode QR berhasil disalin.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Gagal menyalin kode QR.');
    }
  };

  const handleDownloadPng = () => {
    const canvas = qrWrapperRef.current?.querySelector('canvas');
    if (!canvas) {
      toast.error('QR Code belum siap untuk diunduh.');
      return;
    }

    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    const safeName = (downloadFileName ?? code)
      .replace(/[^A-Za-z0-9_-]/g, '-')
      .toLowerCase();
    link.href = dataUrl;
    link.download = `${safeName}.png`;
    link.click();
    toast.success('Gambar QR Code berhasil diunduh.');
  };

  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardHeader className="border-b border-border bg-muted/40 pb-4">
        <CardTitle className="text-base text-primary">{title}</CardTitle>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
      </CardHeader>

      <CardContent className="flex flex-col items-center gap-4 pt-5">
        <div
          ref={qrWrapperRef}
          className="rounded-xl border border-border bg-white p-3 shadow-xs"
        >
          <QRCodeCanvas
            value={encodedValue}
            size={size}
            level="M"
            marginSize={4}
            bgColor="#FFFFFF"
            fgColor="#0F294A"
            title={`Kode QR ${code}`}
          />
        </div>

        <div className="w-full rounded-lg border border-border bg-muted/50 px-3 py-2 text-center">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Kode Unik QR
          </p>
          <p className="mt-0.5 break-all font-mono text-sm font-semibold text-primary tabular-nums">
            {code}
          </p>
        </div>

        {metadata.length > 0 && (
          <dl className="w-full space-y-2 border-t border-border pt-3 text-sm">
            {metadata.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3"
              >
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="text-right font-medium text-foreground tabular-nums">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void handleCopy();
            }}
          >
            {copied ? (
              <Check className="size-4 text-success" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
          </Button>
          <Button
            type="button"
            variant="navy"
            className="min-h-11"
            onClick={handleDownloadPng}
          >
            <Download className="size-4" aria-hidden="true" />
            <span>Unduh QR (PNG)</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
