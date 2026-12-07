import { Bike, Car, Clock3, Layers, Zap, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  formatRupiah,
  formatWaktuWIB,
  getOccupancyLevel,
  getOccupancyPercentage,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  JENIS_AREA_LABELS,
  type AreaParkir,
  type JenisAreaParkir,
  type OccupancyLevel,
} from '@/types/domain';

const AREA_ICONS: Record<JenisAreaParkir, LucideIcon> = {
  motor: Bike,
  mobil: Car,
  ev: Zap,
  campuran: Layers,
};

const PROGRESS_BAR_CLASS: Record<OccupancyLevel, string> = {
  tersedia: 'bg-success',
  hampir_penuh: 'bg-warning',
  penuh: 'bg-destructive',
  tutup: 'bg-slate-400',
};

interface SlotAreaCardProps {
  area: AreaParkir;
  className?: string;
}

export function SlotAreaCard({ area, className }: SlotAreaCardProps) {
  const level = getOccupancyLevel(area);
  const pct = getOccupancyPercentage(area.slot_terisi, area.kapasitas);
  const available = Math.max(0, area.kapasitas - area.slot_terisi);
  const TypeIcon = AREA_ICONS[area.jenis_kendaraan];

  return (
    <Card
      className={cn(
        'flex flex-col justify-between transition-colors',
        level === 'tutup' && 'bg-slate-50/80 opacity-85',
        className,
      )}
    >
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-campus-blue">
              <TypeIcon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <CardTitle className="text-base leading-snug text-primary">
                {area.nama}
              </CardTitle>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                Khusus {JENIS_AREA_LABELS[area.jenis_kendaraan]}
              </p>
            </div>
          </div>

          <StatusBadge kind="occupancy" value={level} className="shrink-0" />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Slot Tersedia</p>
            <p className="font-heading text-3xl font-bold leading-none text-primary tabular-nums">
              {level === 'tutup' ? 0 : available}
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground tabular-nums">
            <p className="font-semibold text-foreground">
              {area.slot_terisi} / {area.kapasitas} terisi
            </p>
            <p>{pct}% okupansi</p>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label={`Okupansi ${area.nama}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-300',
              PROGRESS_BAR_CLASS[level],
            )}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">
            Tarif Flat: {formatRupiah(area.tarif_flat)}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock3 className="size-3.5" aria-hidden="true" />
            <span>Diperbarui {formatWaktuWIB(area.updated_at)}</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
