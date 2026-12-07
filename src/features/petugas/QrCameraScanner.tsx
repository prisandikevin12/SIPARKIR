import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  ImageUp,
  Loader2,
  QrCode,
  Square,
  X,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface QrCameraScannerProps {
  onScanSuccess: (decodedText: string) => void;
  onClose: () => void;
}

export function QrCameraScanner({
  onScanSuccess,
  onClose,
}: QrCameraScannerProps) {
  const rawId = useId();
  const containerId = `siparkir-qr-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) {
      setIsScanning(false);
      return;
    }

    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Abaikan error cleanup scanner saat unmount
    } finally {
      scannerRef.current = null;
      setIsScanning(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleStartCamera = async () => {
    setErrorMessage(null);
    setIsBusy(true);

    try {
      await stopCamera();
      const scanner = new Html5Qrcode(containerId, false);
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.333,
        },
        (decodedText) => {
          const cleaned = decodedText.trim();
          if (!cleaned) return;
          void stopCamera().then(() => {
            onScanSuccess(cleaned);
          });
        },
        () => {
          // Abaikan frame tanpa QR terbaca
        },
      );

      setIsScanning(true);
    } catch (err) {
      await stopCamera();
      const message =
        err instanceof Error ? err.message : 'Kamera tidak dapat diakses.';
      setErrorMessage(
        `Gagal mengaktifkan kamera pemindai (${message}). Pastikan izin kamera aktif atau gunakan opsi pindai gambar PNG QR.`,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleScanFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setIsBusy(true);

    try {
      await stopCamera();
      const fileScanner = new Html5Qrcode(containerId, false);
      try {
        const decoded = await fileScanner.scanFile(file, false);
        const cleaned = decoded.trim();
        if (!cleaned) {
          setErrorMessage('QR Code tidak terbaca pada gambar yang dipilih.');
          return;
        }
        onScanSuccess(cleaned);
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // Abaikan error clear
        }
      }
    } catch {
      setErrorMessage(
        'QR Code tidak ditemukan pada berkas gambar. Pastikan gambar QR Karcis Digital jelas.',
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="size-4 text-campus-blue" aria-hidden="true" />
          <p className="text-sm font-semibold text-primary">
            Pemindai QR Karcis Digital
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Tutup pemindai QR"
          onClick={() => {
            void stopCamera().then(onClose);
          }}
          className="min-h-9 px-2.5"
        >
          <X className="size-4" aria-hidden="true" />
          <span>Tutup</span>
        </Button>
      </div>

      {errorMessage && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <div
        id={containerId}
        className="overflow-hidden rounded-lg border border-dashed border-input bg-slate-950/5"
      />

      {!isScanning && (
        <p className="text-xs text-muted-foreground">
          Aktifkan kamera pos jaga atau pilih berkas PNG QR dari karcis digital.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isScanning ? (
          <Button
            type="button"
            variant="navy"
            size="sm"
            disabled={isBusy}
            onClick={() => {
              void handleStartCamera();
            }}
            className="min-h-11"
          >
            {isBusy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="size-4" aria-hidden="true" />
            )}
            <span>Aktifkan Kamera</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              void stopCamera();
            }}
            className="min-h-11"
          >
            <Square className="size-4" aria-hidden="true" />
            <span>Hentikan Kamera</span>
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isBusy}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-11"
        >
          <ImageUp className="size-4" aria-hidden="true" />
          <span>Pindai dari Gambar QR</span>
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            void handleScanFile(e);
          }}
        />
      </div>
    </div>
  );
}
