import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  ImageUp,
  Loader2,
  QrCode,
  Square,
  SwitchCamera,
  X,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { playQrScanBeep } from '@/features/petugas/alertAudio';

interface CameraOption {
  id: string;
  label: string;
}

interface QrCameraScannerProps {
  onScanSuccess: (decodedText: string) => void;
  onClose: () => void;
  title?: string;
  hint?: string;
}

export function extractQrPayload(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';

  const guestUrlMatch = trimmed.match(/\/tamu\/tiket\/([^/?#]+)/i);
  if (guestUrlMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(guestUrlMatch[1]).trim().toUpperCase();
      if (decoded) return decoded;
    } catch {
      const fallbackToken = guestUrlMatch[1].trim().toUpperCase();
      if (fallbackToken) return fallbackToken;
    }
  }

  const ticketCodeMatch = trimmed.match(/\b(SP-\d{4}-\d+)\b/i);
  if (ticketCodeMatch?.[1]) {
    return ticketCodeMatch[1].toUpperCase();
  }

  const guestTokenMatch = trimmed.match(/\b(TM-[A-Z0-9-]+)\b/i);
  if (guestTokenMatch?.[1]) {
    return guestTokenMatch[1].toUpperCase();
  }

  const vehicleQrMatch = trimmed.match(/\b(QR-[A-Z0-9-]+)\b/i);
  if (vehicleQrMatch?.[1]) {
    return vehicleQrMatch[1].toUpperCase();
  }

  return trimmed.toUpperCase();
}

function triggerScanFeedback(): void {
  playQrScanBeep();
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(80);
  }
}

function pickFallbackCamera(
  devices: CameraOption[],
  targetFacing: 'environment' | 'user',
): CameraOption | null {
  if (devices.length === 0) return null;

  const preferredPattern =
    targetFacing === 'environment'
      ? /back|rear|environment|belakang/i
      : /front|user|depan/i;

  return (
    devices.find((d) => preferredPattern.test(d.label)) ?? devices[0] ?? null
  );
}

export function QrCameraScanner({
  onScanSuccess,
  onClose,
  title = 'Pemindai QR Karcis Digital',
  hint = 'Aktifkan kamera pos jaga atau pilih berkas PNG QR dari karcis digital.',
}: QrCameraScannerProps) {
  const rawId = useId();
  const containerId = `siparkir-qr-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledScanRef = useRef(false);

  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment',
  );
  const [activeCameraIndex, setActiveCameraIndex] = useState(0);
  const [isScanning, setIsScanning] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const releaseDomStreams = useCallback(() => {
    const container = document.getElementById(containerId);
    if (!container) return;
    const videos = container.querySelectorAll('video');
    videos.forEach((video) => {
      const stream = video.srcObject;
      if (stream instanceof MediaStream) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
      }
      video.srcObject = null;
    });
  }, [containerId]);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) {
      releaseDomStreams();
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
      releaseDomStreams();
      scannerRef.current = null;
      setIsScanning(false);
    }
  }, [releaseDomStreams]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const startCameraWithOptions = async (
    targetFacing: 'environment' | 'user',
    targetDeviceId?: string,
  ) => {
    setErrorMessage(null);
    setIsBusy(true);

    try {
      await stopCamera();
      handledScanRef.current = false;

      const scanner = new Html5Qrcode(containerId, false);
      scannerRef.current = scanner;

      const scanConfig = {
        fps: 10,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const edge = Math.max(
            160,
            Math.min(
              240,
              Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72),
            ),
          );
          return { width: edge, height: edge };
        },
      };

      const onDecoded = (decodedText: string) => {
        if (handledScanRef.current) return;
        const extracted = extractQrPayload(decodedText);
        if (!extracted) return;

        handledScanRef.current = true;
        triggerScanFeedback();
        void stopCamera().then(() => {
          onScanSuccess(extracted);
        });
      };

      const onIgnore = () => {
        // Abaikan frame tanpa QR terbaca
      };

      try {
        await scanner.start(
          targetDeviceId ?? { facingMode: targetFacing },
          scanConfig,
          onDecoded,
          onIgnore,
        );
      } catch (primaryErr) {
        if (targetDeviceId) {
          throw primaryErr;
        }

        const devices = await Html5Qrcode.getCameras().catch(
          () => [] as CameraOption[],
        );
        const fallbackDevice = pickFallbackCamera(devices, targetFacing);
        if (!fallbackDevice) {
          throw primaryErr;
        }

        await stopCamera();
        const fallbackScanner = new Html5Qrcode(containerId, false);
        scannerRef.current = fallbackScanner;
        await fallbackScanner.start(
          fallbackDevice.id,
          scanConfig,
          onDecoded,
          onIgnore,
        );
      }

      const detectedDevices = await Html5Qrcode.getCameras().catch(
        () => [] as CameraOption[],
      );
      setCameras(detectedDevices);
      setFacingMode(targetFacing);

      if (targetDeviceId && detectedDevices.length > 0) {
        const matchedIdx = detectedDevices.findIndex(
          (d) => d.id === targetDeviceId,
        );
        if (matchedIdx >= 0) {
          setActiveCameraIndex(matchedIdx);
        }
      } else if (detectedDevices.length > 0) {
        const preferred = pickFallbackCamera(detectedDevices, targetFacing);
        const preferredIdx = preferred
          ? detectedDevices.findIndex((d) => d.id === preferred.id)
          : 0;
        setActiveCameraIndex(preferredIdx >= 0 ? preferredIdx : 0);
      }

      setIsScanning(true);
    } catch (err) {
      await stopCamera();
      const message =
        err instanceof Error ? err.message : 'Kamera tidak dapat diakses.';
      setErrorMessage(
        `Gagal mengaktifkan kamera pemindai (${message}). Pastikan izin kamera aktif pada HTTPS atau gunakan opsi pindai gambar PNG QR.`,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleSwitchCamera = async () => {
    if (cameras.length < 2) return;
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    const hasFacingLabels = cameras.some((cam) =>
      /back|rear|environment|front|user|depan|belakang/i.test(cam.label),
    );

    if (hasFacingLabels) {
      await startCameraWithOptions(nextFacing);
      return;
    }

    const nextIndex = (activeCameraIndex + 1) % cameras.length;
    setActiveCameraIndex(nextIndex);
    await startCameraWithOptions(nextFacing, cameras[nextIndex].id);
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
        const extracted = extractQrPayload(decoded);
        if (!extracted) {
          setErrorMessage('QR Code tidak terbaca pada gambar yang dipilih.');
          return;
        }
        triggerScanFeedback();
        onScanSuccess(extracted);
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
          <p className="text-sm font-semibold text-primary">{title}</p>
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
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isScanning ? (
          <Button
            type="button"
            variant="navy"
            size="sm"
            disabled={isBusy}
            onClick={() => {
              void startCameraWithOptions(facingMode);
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
          <>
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

            {cameras.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => {
                  void handleSwitchCamera();
                }}
                className="min-h-11"
              >
                <SwitchCamera className="size-4" aria-hidden="true" />
                <span>Ganti Kamera (Depan/Belakang)</span>
              </Button>
            )}
          </>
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
