import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { STORAGE_BUCKETS, type StorageBucketName } from '@/types/domain';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const FALLBACK_SUPABASE_URL = 'https://placeholder.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY = 'placeholder-anon-key';

export const supabase = createClient<Database>(
  supabaseUrl || FALLBACK_SUPABASE_URL,
  supabaseAnonKey || FALLBACK_SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

export { STORAGE_BUCKETS };

export async function createSignedStorageUrl(
  bucket: StorageBucketName,
  path: string,
  expiresInSeconds = 300,
): Promise<string> {
  if (!path) {
    throw new Error('Path berkas tidak boleh kosong.');
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Gagal membuat tautan berkas privat.');
  }

  return data.signedUrl;
}
