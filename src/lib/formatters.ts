import type { AreaParkir, OccupancyLevel } from '@/types/domain';

const rupiahFormatter = new Intl.NumberFormat('id-ID');

export function formatRupiah(amount: number): string {
  const safeValue = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safeValue < 0) {
    return `-Rp${rupiahFormatter.format(Math.abs(safeValue))}`;
  }
  return `Rp${rupiahFormatter.format(safeValue)}`;
}

const WIB_TIMEZONE = 'Asia/Jakarta';

function parseDateInput(input: string | Date): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatTanggalWIB(
  input: string | Date,
  options?: { includeTime?: boolean; includeSeconds?: boolean },
): string {
  const date = parseDateInput(input);
  if (!date) return '-';

  const includeTime = options?.includeTime ?? true;
  const includeSeconds = options?.includeSeconds ?? false;

  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

  if (!includeTime) {
    return formattedDate;
  }

  const formattedTime = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  })
    .format(date)
    .replace(/\./g, ':');

  return `${formattedDate}, ${formattedTime} WIB`;
}

export function formatWaktuWIB(input: string | Date): string {
  const date = parseDateInput(input);
  if (!date) return '-';

  const formattedTime = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(/\./g, ':');

  return `${formattedTime} WIB`;
}

export function formatDurasiParkir(
  waktuMasuk: string | Date,
  waktuKeluar?: string | Date | null,
): string {
  const start = parseDateInput(waktuMasuk);
  const end = waktuKeluar ? parseDateInput(waktuKeluar) : new Date();

  if (!start || !end) return '-';

  const diffMinutes = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000));
  const hours = Math.floor(diffMinutes / 60);
  const minutes = diffMinutes % 60;

  if (hours === 0) {
    return `${minutes} menit`;
  }
  if (minutes === 0) {
    return `${hours} jam`;
  }
  return `${hours} jam ${minutes} menit`;
}

export function normalizePlatNomor(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  const compact = trimmed.replace(/[^A-Z0-9]/g, '');
  const match = compact.match(/^([A-Z]{1,2})([0-9]{1,4})([A-Z]{0,3})$/);

  if (match) {
    const [, prefix, digits, suffix] = match;
    return suffix ? `${prefix} ${digits} ${suffix}` : `${prefix} ${digits}`;
  }

  return trimmed.replace(/\s+/g, ' ');
}

export function isValidPlatIndonesia(raw: string): boolean {
  const compact = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{1,2}[0-9]{1,4}[A-Z]{0,3}$/.test(compact);
}

export function getOccupancyPercentage(slotTerisi: number, kapasitas: number): number {
  if (kapasitas <= 0) return 0;
  const pct = Math.round((slotTerisi / kapasitas) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function getOccupancyLevel(
  area: Pick<AreaParkir, 'slot_terisi' | 'kapasitas' | 'status'>,
): OccupancyLevel {
  if (area.status === 'tutup') return 'tutup';
  if (area.status === 'penuh' || area.slot_terisi >= area.kapasitas) return 'penuh';
  const pct = getOccupancyPercentage(area.slot_terisi, area.kapasitas);
  if (pct >= 85) return 'hampir_penuh';
  return 'tersedia';
}
