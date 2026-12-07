import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

/**
 * Menandakan apakah kredensial Supabase sudah dikonfigurasi di .env.local.
 * Jika false, aplikasi dan API tetap berjalan menggunakan data fallback aman.
 */
export const isSupabaseConfigured =
  rawUrl.startsWith('https://') &&
  !rawUrl.includes('placeholder.supabase.co') &&
  rawAnonKey.length > 20;

const FALLBACK_URL = 'https://placeholder.supabase.co';
const FALLBACK_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder-anon-key-for-safe-render';

/**
 * Client Supabase dengan fallback aman agar Next.js SSR maupun browser
 * tidak mengalami crash saat kredensial .env.local belum diisi.
 */
export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? rawUrl : FALLBACK_URL,
  isSupabaseConfigured ? rawAnonKey : FALLBACK_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);
