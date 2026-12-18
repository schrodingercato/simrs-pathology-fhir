import { createClient } from '@supabase/supabase-js';
import { canAct, resolveRequestRole } from '@/lib/access-matrix';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { LisError } from './shared';

export async function authorizeLis(request: Request) {
  if (!isSupabaseConfigured) {
    return { db: supabase, actor: { id: 'demo', role: 'demo' as const } };
  }

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return authorizeSimulationRole(request);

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

/**
 * Login web ini memakai pemilihan peran (Mode Simulasi / Praktik), bukan
 * Supabase Auth, sehingga tidak ada token JWT. Tanpa token, akses LIS
 * diberikan berdasarkan peran aktif yang dikirim UI lewat header
 * `x-simrs-role`, mengikuti matriks hak akses:
 * - Input hasil (ATLM)  → `lab_analyst`
 * - Sign-off (Patolog)  → `pathologist`
 * Nama praktisi dikirim lewat header `x-simrs-actor`. Peran lain ditolak
 * 403. Bila ada token Supabase Auth, jalur JWT di atas tetap dipakai.
 */
function authorizeSimulationRole(request: Request) {
  const role = resolveRequestRole(request.headers);
  if (!role) throw new LisError(401, 'Peran pengguna atau token Supabase Auth wajib untuk akses LIS.');

  let lisRole: 'lab_analyst' | 'pathologist';
  if (canAct(role, 'lab_sign_off')) lisRole = 'pathologist';
  else if (canAct(role, 'lab_input_hasil')) lisRole = 'lab_analyst';
  else throw new LisError(403, `Peran ${role} tidak memiliki akses LIS.`);

  // Nama praktisi aktif dipakai sebagai aktor audit & `verified_by`.
  const rawName = request.headers.get(ACTOR_HEADER);
  let actorName = role;
  if (rawName) {
    try {
      actorName = decodeURIComponent(rawName).slice(0, 150) || role;
    } catch {
      actorName = role;
    }
  }
  return { db: supabase, actor: { id: actorName, role: lisRole } };
}

/** Header nama praktisi aktif (di-encode URI) untuk login simulasi. */
export const ACTOR_HEADER = 'x-simrs-actor';

export type LisAccess = Awaited<ReturnType<typeof authorizeLis>>;
