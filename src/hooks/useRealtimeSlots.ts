import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getOccupancyPercentage } from '@/lib/formatters';
import { queryKeys } from '@/lib/queryClient';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AreaParkir } from '@/types/domain';

export type RealtimeStatus = 'connecting' | 'live' | 'disconnected';

export function useRealtimeSlots() {
  const qc = useQueryClient();
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    isSupabaseConfigured ? 'connecting' : 'disconnected',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const query = useQuery<AreaParkir[]>({
    queryKey: queryKeys.areaParkir,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('area_parkir')
        .select('*')
        .order('nama', { ascending: true });

      if (error) {
        throw new Error(error.message);
      }

      setLastSyncedAt(new Date());
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setRealtimeStatus('disconnected');
      return;
    }

    setRealtimeStatus('connecting');

    const channel = supabase
      .channel('siparkir-public-slots')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'area_parkir' },
        () => {
          setLastSyncedAt(new Date());
          void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transaksi_parkir' },
        () => {
          setLastSyncedAt(new Date());
          void qc.invalidateQueries({ queryKey: queryKeys.areaParkir });
          void qc.invalidateQueries({ queryKey: queryKeys.transaksi.all });
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          setRealtimeStatus('disconnected');
        } else {
          setRealtimeStatus('connecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  const summary = useMemo(() => {
    const areas = query.data ?? [];
    let totalKapasitas = 0;
    let totalTerisi = 0;
    let jumlahAreaAktif = 0;

    for (const area of areas) {
      totalKapasitas += area.kapasitas;
      totalTerisi += area.slot_terisi;
      if (area.status !== 'tutup') {
        jumlahAreaAktif += 1;
      }
    }

    const totalTersedia = Math.max(0, totalKapasitas - totalTerisi);
    const okupansiPersen = getOccupancyPercentage(totalTerisi, totalKapasitas);

    return {
      totalKapasitas,
      totalTerisi,
      totalTersedia,
      okupansiPersen,
      jumlahAreaAktif,
      jumlahAreaTotal: areas.length,
    };
  }, [query.data]);

  return {
    areas: query.data ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
    realtimeStatus,
    lastSyncedAt,
    summary,
  };
}
