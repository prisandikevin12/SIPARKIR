import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, ImageUp, Trash2, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

const MAX_CAPTURE_BYTES = 5 * 1024 * 1024;
const ALLOWED_CAPTURE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

interface GatePhotoCaptureProps {
  value: File | null;
  onChange: (file: File | null) => void;
}

export function GatePhotoCapture({ value, onChange }: GatePhotoCaptureProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    if (!value) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(value);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [value]);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, [stopStream]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen]);

  const handleOpenWebcam = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Browser tidak mendukung akses webcam. Gunakan unggah gambar.');
      return;
    }

    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setErrorMsg(
        'Izin kamera ditolak atau webcam tidak ditemukan. Anda tetap dapat mengunggah foto dari perangkat.',
      );
    }
  };

  const handleSnapFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setErrorMsg('Kamera belum siap mengambil gambar.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setErrorMsg('Gagal memproses tangkapan kamera.');
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorMsg('Gagal mengonversi foto kamera.');
          return;
        }
        const captured = new File(
          [blob],
          `gate-capture-${Date.now()}.jpg`,
          { type: 'image/jpeg' },
        );
        stopStream();
        onChange(captured);
      },
      'image/jpeg',
      0.86,
    );
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setErrorMsg(null);

    if (!file) return;
    if (!ALLOWED_CAPTURE_MIME.includes(file.type)) {
      setErrorMsg('Format foto harus JPG, PNG, atau WEBP.');
      return;
    }
    if (file.size > MAX_CAPTURE_BYTES) {
      setErrorMsg('Ukuran foto tangkapan gerbang maksimal 5 MB.');
      return;
    }

    stopStream();
    onChange(file);
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">
            Foto Tangkapan Kamera Gerbang (Opsional)
          </p>
          <p className="text-xs text-muted-foreground">
            Disimpan privat di bucket entry-captures untuk verifikasi darurat.
          </p>
        </div>
      </div>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {cameraOpen && (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-lg border border-border bg-slate-950">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              width={640}
              height={360}
              className="aspect-video w-full object-cover"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="navy"
              size="sm"
              onClick={handleSnapFrame}
              className="min-h-11"
            >
              <Camera className="size-4" aria-hidden="true" />
              <span>Tangkap Foto</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={stopStream}
              className="min-h-11"
            >
              <X className="size-4" aria-hidden="true" />
              <span>Tutup Webcam</span>
            </Button>
          </div>
        </div>
      )}

      {previewUrl && !cameraOpen && (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-lg border border-border bg-slate-100">
            <img
              src={previewUrl}
              alt="Pratinjau foto tangkapan gerbang"
              width={640}
              height={400}
              className="aspect-[16/10] w-full object-contain"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{value?.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange(null)}
              className="min-h-9 text-destructive hover:bg-red-50 hover:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span>Hapus Foto</span>
            </Button>
          </div>
        </div>
      )}

      {!cameraOpen && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void handleOpenWebcam();
            }}
            className="min-h-11"
          >
            <Camera className="size-4" aria-hidden="true" />
            <span>Ambil dari Webcam</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-11"
          >
            <ImageUp className="size-4" aria-hidden="true" />
            <span>Unggah Gambar</span>
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={handleFileChange}
          />
        </div>
      )}
    </div>
  );
}
