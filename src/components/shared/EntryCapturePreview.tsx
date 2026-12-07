import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FileWarning, ImageOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { createSignedStorageUrl, STORAGE_BUCKETS } from '@/lib/supabase';
import { cn } from '@/lib/utils';

interface EntryCapturePreviewProps {
  filePath: string | null | undefined;
  platNomor?: string;
  className?: string;
}

export function EntryCapturePreview({
  filePath,
  platNomor,
  className,
}: EntryCapturePreviewProps) {
  const signedQuery = useQuery({
    queryKey: ['signed-url', STORAGE_BUCKETS.ENTRY_CAPTURES, filePath ?? 'none'],
    enabled: Boolean(filePath),
    staleTime: 4 * 60_000,
    gcTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      if (!filePath) return null;
      return createSignedStorageUrl(STORAGE_BUCKETS.ENTRY_CAPTURES, filePath, 300);
    },
  });

  if (!filePath) {
    return (
      <div
        className={cn(
          'flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-sm text-muted-foreground',
          className,
        )}
      >
        <ImageOff className="size-6 text-muted-foreground" aria-hidden="true" />
        <p>Tidak ada foto tangkapan gerbang masuk untuk transaksi ini.</p>
      </div>
    );
  }

  if (signedQuery.isLoading) {
    return (
      <div className={cn('space-y-2', className)}>
        <Skeleton className="aspect-[16/10] w-full rounded-lg" />
        <p className="text-xs text-muted-foreground">
          Membuat tautan foto gerbang privat...
        </p>
      </div>
    );
  }

  if (signedQuery.isError || !signedQuery.data) {
    return (
      <div
        className={cn(
          'flex aspect-[16/10] w-full flex-col items-center justify-center gap-3 rounded-lg border border-red-200 bg-red-50/70 p-4 text-center text-sm text-red-900',
          className,
        )}
      >
        <FileWarning className="size-6 text-destructive" aria-hidden="true" />
        <p>
          {signedQuery.error instanceof Error
            ? signedQuery.error.message
            : 'Gagal memuat foto tangkapan gerbang.'}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void signedQuery.refetch();
          }}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          <span>Muat Ulang</span>
        </Button>
      </div>
    );
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div className="overflow-hidden rounded-lg border border-border bg-slate-100">
        <img
          src={signedQuery.data}
          alt={
            platNomor
              ? `Foto gerbang masuk ${platNomor}`
              : 'Foto tangkapan kamera gerbang masuk'
          }
          width={800}
          height={500}
          className="aspect-[16/10] w-full object-contain"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Tangkapan gerbang privat (Signed URL berlaku 5 menit).</span>
        <a
          href={signedQuery.data}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-campus-blue hover:underline"
        >
          <span>Buka Ukuran Penuh</span>
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
