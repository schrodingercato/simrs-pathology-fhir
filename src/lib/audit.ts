import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { AuditLog } from '@/types/simrs';

export interface RecordAuditParams {
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}

export interface RecordAuditResult {
  ok: boolean;
  persisted: boolean;
  log: AuditLog;
  error?: string;
}

/**
 * Mencatat setiap aktivitas klinis maupun teknis ke tabel `audit_logs`.
 * Wajib dipanggil setiap kali terjadi operasi create, update, specimen verification,
 * atau finalisasi hasil patologi.
 */
export async function recordAuditLog(
  params: RecordAuditParams
): Promise<RecordAuditResult> {
  const entry: AuditLog = {
    id: crypto.randomUUID(),
    actor_name: params.actorName,
    actor_role: params.actorRole,
    action: params.action,
    resource_type: params.resourceType,
    resource_id: params.resourceId,
    metadata: params.metadata ?? {},
    created_at: new Date().toISOString(),
  };

  if (!isSupabaseConfigured) {
    return {
      ok: true,
      persisted: false,
      log: entry,
    };
  }

  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .insert({
        actor_name: entry.actor_name,
        actor_role: entry.actor_role,
        action: entry.action,
        resource_type: entry.resource_type,
        resource_id: entry.resource_id,
        metadata: entry.metadata,
      })
      .select()
      .single();

    if (error) {
      console.warn('[AuditLog] Gagal menyimpan ke Supabase:', error.message);
      return {
        ok: false,
        persisted: false,
        log: entry,
        error: error.message,
      };
    }

    return {
      ok: true,
      persisted: true,
      log: data as AuditLog,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown audit error';
    console.warn('[AuditLog] Exception:', message);
    return {
      ok: false,
      persisted: false,
      log: entry,
      error: message,
    };
  }
}
