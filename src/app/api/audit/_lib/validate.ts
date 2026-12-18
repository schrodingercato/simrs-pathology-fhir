import { isUserRole } from '@/lib/access-matrix';
import type { RecordAuditParams } from '@/lib/audit';

/** Batas panjang kolom mengikuti skema tabel `audit_logs` (supabase/schema.sql). */
const LIMITS = {
  actorName: 150,
  actorRole: 60,
  action: 80,
  resourceType: 60,
  resourceId: 100,
} as const;

const MAX_METADATA_BYTES = 8 * 1024;
const ACTION_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/** Peran sistem (bukan pengguna) yang sah mencatat audit, mis. bridge otomatis. */
const SYSTEM_ACTORS = new Set(['Interoperability Bridge', 'LIS Analyzer', 'Sistem']);

export type AuditValidation =
  | { ok: true; value: RecordAuditParams }
  | { ok: false; errors: string[] };

export function validateAuditBody(body: unknown): AuditValidation {
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: ['Body harus berupa objek JSON.'] };
  }
  const b = body as Record<string, unknown>;
  const errors: string[] = [];

  const text = (key: keyof typeof LIMITS): string => {
    const value = b[key];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`Field \`${key}\` wajib diisi.`);
      return '';
    }
    const trimmed = value.trim();
    if (trimmed.length > LIMITS[key]) {
      errors.push(`Field \`${key}\` maksimal ${LIMITS[key]} karakter.`);
    }
    return trimmed;
  };

  const actorName = text('actorName');
  const actorRole = text('actorRole');
  const action = text('action');
  const resourceType = text('resourceType');
  const resourceId = text('resourceId');

  if (action && !ACTION_PATTERN.test(action)) {
    errors.push('Field `action` harus UPPER_SNAKE_CASE, mis. `RESULT_REVIEWED`.');
  }
  if (actorRole && !isUserRole(actorRole) && !SYSTEM_ACTORS.has(actorRole)) {
    errors.push(`Peran \`${actorRole}\` tidak dikenal.`);
  }

  let metadata: Record<string, unknown> = {};
  if (b.metadata !== undefined && b.metadata !== null) {
    if (typeof b.metadata !== 'object' || Array.isArray(b.metadata)) {
      errors.push('Field `metadata` harus berupa objek.');
    } else {
      metadata = b.metadata as Record<string, unknown>;
      if (JSON.stringify(metadata).length > MAX_METADATA_BYTES) {
        errors.push('Field `metadata` terlalu besar (maks. 8 KB).');
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { actorName, actorRole, action, resourceType, resourceId, metadata },
  };
}
