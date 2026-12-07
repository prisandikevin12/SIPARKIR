import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export interface ParsedSystemSettings {
  maxKendaraanCivitas: number;
  ecoPointPerKunjungan: number;
  ecoPointRedeemThreshold: number;
  ecoPointRedeemValue: number;
  jamBuka: string;
  jamTutup: string;
  tarifFlatDefault: number;
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
}

const DEFAULT_SETTINGS: ParsedSystemSettings = {
  maxKendaraanCivitas: 2,
  ecoPointPerKunjungan: 20,
  ecoPointRedeemThreshold: 100,
  ecoPointRedeemValue: 3000,
  jamBuka: '06:00',
  jamTutup: '22:00',
  tarifFlatDefault: 3000,
  maxFailedLoginAttempts: 5,
  lockoutDurationMinutes: 15,
};

function toPositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function useSystemSettings() {
  const query = useQuery({
    queryKey: queryKeys.pengaturan,
    enabled: isSupabaseConfigured,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pengaturan_sistem')
        .select('*');

      if (error) {
        throw new Error(error.message);
      }

      return data ?? [];
    },
  });

  const settings = useMemo<ParsedSystemSettings>(() => {
    const map = new Map<string, string>();
    for (const row of query.data ?? []) {
      map.set(row.kunci, row.nilai);
    }

    return {
      maxKendaraanCivitas: toPositiveInt(
        map.get('max_kendaraan_civitas'),
        DEFAULT_SETTINGS.maxKendaraanCivitas,
      ),
      ecoPointPerKunjungan: toPositiveInt(
        map.get('eco_point_per_kunjungan'),
        DEFAULT_SETTINGS.ecoPointPerKunjungan,
      ),
      ecoPointRedeemThreshold: toPositiveInt(
        map.get('eco_point_redeem_threshold'),
        DEFAULT_SETTINGS.ecoPointRedeemThreshold,
      ),
      ecoPointRedeemValue: toPositiveInt(
        map.get('eco_point_redeem_value'),
        DEFAULT_SETTINGS.ecoPointRedeemValue,
      ),
      jamBuka: map.get('jam_operasional_buka') ?? DEFAULT_SETTINGS.jamBuka,
      jamTutup: map.get('jam_operasional_tutup') ?? DEFAULT_SETTINGS.jamTutup,
      tarifFlatDefault: toPositiveInt(
        map.get('tarif_flat_default'),
        DEFAULT_SETTINGS.tarifFlatDefault,
      ),
      maxFailedLoginAttempts: toPositiveInt(
        map.get('max_failed_login_attempts'),
        DEFAULT_SETTINGS.maxFailedLoginAttempts,
      ),
      lockoutDurationMinutes: toPositiveInt(
        map.get('lockout_duration_minutes'),
        DEFAULT_SETTINGS.lockoutDurationMinutes,
      ),
    };
  }, [query.data]);

  return {
    ...query,
    settings,
  };
}
