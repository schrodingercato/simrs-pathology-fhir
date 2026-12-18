import { MOCK_AUDIT_LOGS } from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AuditLog } from '@/types/simrs';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
export const EXPORT_LIMIT = 5000;

export interface AuditFilter {
  action: string | null;
  actionPrefix: string | null;
  role: string | null;
  q: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
}

export interface AuditPage {
  source: 'supabase' | 'mock-fallback';
  total: number;
  data: AuditLog[];
}

function toIsoOrNull(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Batas akhir hari bila parameter `to` berupa tanggal saja (YYYY-MM-DD). */
function endOfDayIso(value: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return toIsoOrNull(`${value}T23:59:59.999`);
  return toIsoOrNull(value);
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw ?? '', 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Membaca filter dari query string `GET /api/audit`. */
export function parseAuditFilter(params: URLSearchParams, maxLimit = MAX_LIMIT): AuditFilter {
  const action = params.get('action')?.trim() || null;
  return {
    action: action && !action.endsWith('*') ? action : null,
    actionPrefix: action && action.endsWith('*') ? action.slice(0, -1) : null,
    role: params.get('role')?.trim() || null,
    q: params.get('q')?.trim() || null,
    from: toIsoOrNull(params.get('from')),
    to: endOfDayIso(params.get('to')),
    limit: clampInt(params.get('limit'), DEFAULT_LIMIT, 1, maxLimit),
    offset: clampInt(params.get('offset'), 0, 0, 1_000_000),
  };
}

/** Karakter yang punya arti khusus di filter `or()` PostgREST dibuang. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\]/g, ' ').trim();
}

function matchesFilter(log: AuditLog, f: AuditFilter): boolean {
  if (f.action && log.action !== f.action) return false;
  if (f.actionPrefix && !log.action.startsWith(f.actionPrefix)) return false;
  if (f.role && log.actor_role !== f.role) return false;
  if (f.from && log.created_at < f.from) return false;
  if (f.to && log.created_at > f.to) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const haystack = [log.actor_name, log.resource_id, log.action, JSON.stringify(log.metadata)]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

function queryMock(f: AuditFilter): AuditPage {
  const rows = MOCK_AUDIT_LOGS.filter((log) => matchesFilter(log, f)).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  return {
    source: 'mock-fallback',
    total: rows.length,
    data: rows.slice(f.offset, f.offset + f.limit),
  };
}

/** Mengambil jejak audit terfilter dari Supabase (fallback ke data mock). */
export async function queryAuditLogs(f: AuditFilter): Promise<AuditPage> {
  if (!isSupabaseConfigured) return queryMock(f);

  let query = supabase
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(f.offset, f.offset + f.limit - 1);

  if (f.action) query = query.eq('action', f.action);
  if (f.actionPrefix) query = query.like('action', `${f.actionPrefix}%`);
  if (f.role) query = query.eq('actor_role', f.role);
  if (f.from) query = query.gte('created_at', f.from);
  if (f.to) query = query.lte('created_at', f.to);
  if (f.q) {
    const q = sanitizeSearch(f.q);
    if (q) {
      query = query.or(
        `actor_name.ilike.*${q}*,resource_id.ilike.*${q}*,action.ilike.*${q}*`
      );
    }
  }

  const { data, error, count } = await query;
  if (error) {
    console.warn('[AuditLog] Query gagal, memakai data mock:', error.message);
    return queryMock(f);
  }
  return {
    source: 'supabase',
    total: count ?? data?.length ?? 0,
    data: (data as AuditLog[] | null) ?? [],
  };
}

export interface AuditFacets {
  actions: Array<{ action: string; count: number }>;
  roles: string[];
}

/** Daftar jenis aksi & peran yang pernah tercatat (untuk dropdown filter). */
export async function queryAuditFacets(): Promise<AuditFacets> {
  let rows: Array<Pick<AuditLog, 'action' | 'actor_role'>> = MOCK_AUDIT_LOGS;
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('action, actor_role')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (!error && data) rows = data as typeof rows;
  }
  const counts = new Map<string, number>();
  const roles = new Set<string>();
  for (const row of rows) {
    counts.set(row.action, (counts.get(row.action) ?? 0) + 1);
    roles.add(row.actor_role);
  }
  return {
    actions: [...counts.entries()]
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count),
    roles: [...roles].sort(),
  };
}

function csvCell(value: unknown): string {
  const text =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  // Cegah formula injection saat dibuka di Excel / Google Sheets.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function auditLogsToCsv(logs: AuditLog[]): string {
  const header = [
    'waktu',
    'aktor',
    'peran',
    'aksi',
    'tipe_resource',
    'id_resource',
    'metadata',
  ];
  const rows = logs.map((log) => [
    log.created_at,
    log.actor_name,
    log.actor_role,
    log.action,
    log.resource_type,
    log.resource_id,
    log.metadata,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
