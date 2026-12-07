import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import {
  OCCUPANCY_LABELS,
  STATUS_AREA_LABELS,
  STATUS_KENDARAAN_LABELS,
  STATUS_PENGGUNA_LABELS,
  STATUS_TRANSAKSI_LABELS,
  type OccupancyLevel,
  type StatusAreaParkir,
  type StatusKendaraan,
  type StatusPengguna,
  type StatusTransaksi,
} from '@/types/domain';

type StatusBadgeProps =
  | { kind: 'occupancy'; value: OccupancyLevel; className?: string }
  | { kind: 'kendaraan'; value: StatusKendaraan; className?: string }
  | { kind: 'transaksi'; value: StatusTransaksi; className?: string }
  | { kind: 'pengguna'; value: StatusPengguna; className?: string }
  | { kind: 'area'; value: StatusAreaParkir; className?: string };

interface StatusStyle {
  label: string;
  variant: NonNullable<BadgeProps['variant']>;
  icon: LucideIcon;
}

function resolveStatusStyle(props: StatusBadgeProps): StatusStyle {
  switch (props.kind) {
    case 'occupancy':
      switch (props.value) {
        case 'tersedia':
          return { label: OCCUPANCY_LABELS.tersedia, variant: 'success', icon: CheckCircle2 };
        case 'hampir_penuh':
          return { label: OCCUPANCY_LABELS.hampir_penuh, variant: 'warning', icon: AlertTriangle };
        case 'penuh':
          return { label: OCCUPANCY_LABELS.penuh, variant: 'destructive', icon: Ban };
        case 'tutup':
          return { label: OCCUPANCY_LABELS.tutup, variant: 'secondary', icon: Lock };
      }
    case 'kendaraan':
      switch (props.value) {
        case 'disetujui':
          return { label: STATUS_KENDARAAN_LABELS.disetujui, variant: 'success', icon: CheckCircle2 };
        case 'menunggu':
          return { label: STATUS_KENDARAAN_LABELS.menunggu, variant: 'warning', icon: Clock };
        case 'ditolak':
          return { label: STATUS_KENDARAAN_LABELS.ditolak, variant: 'destructive', icon: XCircle };
      }
    case 'transaksi':
      switch (props.value) {
        case 'aktif':
          return { label: STATUS_TRANSAKSI_LABELS.aktif, variant: 'default', icon: Clock };
        case 'menunggu_pembayaran':
          return { label: STATUS_TRANSAKSI_LABELS.menunggu_pembayaran, variant: 'warning', icon: Clock };
        case 'lunas':
          return { label: STATUS_TRANSAKSI_LABELS.lunas, variant: 'success', icon: CheckCircle2 };
        case 'selesai':
          return { label: STATUS_TRANSAKSI_LABELS.selesai, variant: 'secondary', icon: CheckCircle2 };
        case 'anomali':
          return { label: STATUS_TRANSAKSI_LABELS.anomali, variant: 'destructive', icon: ShieldAlert };
      }
    case 'pengguna':
      switch (props.value) {
        case 'aktif':
          return { label: STATUS_PENGGUNA_LABELS.aktif, variant: 'success', icon: CheckCircle2 };
        case 'terkunci':
          return { label: STATUS_PENGGUNA_LABELS.terkunci, variant: 'destructive', icon: Lock };
        case 'nonaktif':
          return { label: STATUS_PENGGUNA_LABELS.nonaktif, variant: 'secondary', icon: Ban };
      }
    case 'area':
      switch (props.value) {
        case 'aktif':
          return { label: STATUS_AREA_LABELS.aktif, variant: 'success', icon: CheckCircle2 };
        case 'penuh':
          return { label: STATUS_AREA_LABELS.penuh, variant: 'destructive', icon: Ban };
        case 'tutup':
          return { label: STATUS_AREA_LABELS.tutup, variant: 'secondary', icon: Lock };
      }
  }
}

export function StatusBadge(props: StatusBadgeProps) {
  const { label, variant, icon: Icon } = resolveStatusStyle(props);

  return (
    <Badge variant={variant} className={props.className}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
}
