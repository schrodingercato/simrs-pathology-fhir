import { createClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { LisError } from './shared';

export async function authorizeLis(request: Request) {
  if (!isSupabaseConfigured) {
    return { db: supabase, actor: { id: 'demo', role: 'demo' as const } };
  }

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) throw new LisError(401, 'Token Supabase Auth wajib untuk akses LIS.');

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error && (!error.status || error.status >= 500)) {
    throw new LisError(503, 'Supabase Auth tidak dapat memverifikasi sesi.');
  }
  if (error || !user) throw new LisError(401, 'Sesi Supabase Auth tidak valid.');

  const role = user.app_metadata?.lis_role as unknown;
  if (role !== 'lis_integration' && role !== 'lab_analyst' && role !== 'pathologist') {
    throw new LisError(403, 'Akun tidak memiliki akses LIS.');
  }

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
    { accessToken: async () => token },
  );
  return { db, actor: { id: user.id, role } };
}

export type LisAccess = Awaited<ReturnType<typeof authorizeLis>>;
