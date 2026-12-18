import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AuditLog } from '@/types/simrs';

/** Aksi audit yang menandakan sinkronisasi SATUSEHAT berhasil. */
export const SYNC_SUCCESS_ACTIONS = ['SATUSEHAT_SYNC_LIVE', 'SATUSEHAT_SYNC_SIMULATED'];
export const SYNC_FAILED_ACTIONS = [
  'SATUSEHAT_SYNC_FAILED',
  'SATUSEHAT_ENCOUNTER_CREATED',
  'SATUSEHAT_SYNC_REJECTED',
];

export interface SyncHistoryEntry {
  id: string;
  at: string;
  action: string;
  outcome: 'success' | 'failed' | 'denied' | 'other';
  actorName: string;
  actorRole: string;
  orderNumber: string | null;
  resourceId: string;
  httpStatus: number | null;
  mode: string | null;
}

export function outcomeOf(action: string): SyncHistoryEntry['outcome'] {
  if (SYNC_SUCCESS_ACTIONS.includes(action)) return 'success';
  if (SYNC_FAILED_ACTIONS.includes(action)) return 'failed';
  if (action === 'SATUSEHAT_SYNC_DENIED') return 'denied';
  return 'other';
}

function toEntry(log: AuditLog): SyncHistoryEntry {
  const meta = log.metadata ?? {};
  const http = meta.http_status;
  return {
    id: log.id,
    at: log.created_at,
    action: log.action,
    outcome: outcomeOf(log.action),
    actorName: log.actor_name,
    actorRole: log.actor_role,
    orderNumber: typeof meta.order_number === 'string' ? meta.order_number : null,
    resourceId: log.resource_id,
    httpStatus: typeof http === 'number' ? http : null,
    mode:
      typeof meta.mode === 'string'
        ? meta.mode
        : log.action === 'SATUSEHAT_SYNC_SIMULATED'
          ? 'simulator'
          : log.action === 'SATUSEHAT_SYNC_LIVE'
            ? 'live-sandbox'
            : null,
  };
}

/**
 * Riwayat sinkronisasi SATUSEHAT, dibaca dari tabel `audit_logs` (setiap
 * pengiriman sudah tercatat di sana), opsional untuk satu nomor order.
 */
export async function querySyncHistory(
  orderNumber?: string | null,
  limit = 50
): Promise<SyncHistoryEntry[]> {
  if (!isSupabaseConfigured) return [];
  let query = supabase
    .from('audit_logs')
    .select('*')
    .like('action', 'SATUSEHAT_%')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (orderNumber) query = query.eq('metadata->>order_number', orderNumber);

  const { data, error } = await query;
  if (error || !data) return [];
  return (data as AuditLog[]).map(toEntry);
}

export interface SyncStats {
  total: number;
  success: number;
  failed: number;
  denied: number;
  lastSuccessAt: string | null;
}

export function summarizeHistory(entries: SyncHistoryEntry[]): SyncStats {
  return {
    total: entries.length,
    success: entries.filter((e) => e.outcome === 'success').length,
    failed: entries.filter((e) => e.outcome === 'failed').length,
    denied: entries.filter((e) => e.outcome === 'denied').length,
    lastSuccessAt: entries.find((e) => e.outcome === 'success')?.at ?? null,
  };
}
