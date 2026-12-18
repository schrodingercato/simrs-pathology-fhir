import { roleHeaders } from '@/lib/access-matrix';

/** Bentuk respons API yang dipakai panel Integrasi & Audit (sisi klien). */
export interface PrevalidationIssueView {
  severity: 'error' | 'warning' | 'information';
  field: string;
  message: string;
}

export interface PrevalidationView {
  ok: boolean;
  errors: number;
  warnings: number;
  issues: PrevalidationIssueView[];
  willSend: string[];
}

export interface SyncHistoryView {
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

export interface SyncStatsView {
  total: number;
  success: number;
  failed: number;
  denied: number;
  lastSuccessAt: string | null;
}

export interface SatusehatStatusView {
  configured: boolean;
  mode: 'live-sandbox' | 'simulator';
  endpoint: string;
  organization_id: string;
}

export async function apiJson<T>(
  url: string,
  role: string,
  init?: { method?: 'GET' | 'POST'; body?: unknown }
): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    cache: 'no-store',
    headers: {
      ...roleHeaders(role),
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

/** Label aksi audit yang lebih mudah dibaca saat demo. */
export const ACTION_LABEL: Record<string, string> = {
  CREATE_LAB_ORDER: 'Order dibuat',
  CREATE_PRACTICE_ORDER: 'Order dibuat (praktik)',
  CREATE_PRACTICE_PATIENT: 'Pasien didaftarkan (praktik)',
  REGISTER_PRACTICE_ACCOUNT: 'Akun praktik didaftarkan',
  LOGIN_PRACTICE_ACCOUNT: 'Login akun praktik',
  VERIFY_SPECIMEN: 'Spesimen diverifikasi',
  UPDATE_CLINICAL_RESULT: 'Hasil PK diinput',
  SAVE_SYNOPTIC_PATHOLOGY: 'Laporan sinoptik PA disimpan',
  FINALIZE_DIAGNOSTIC_REPORT: 'Hasil final (sign-off)',
  AMEND_DIAGNOSTIC_REPORT: 'Hasil direvisi',
  CRITICAL_VALUE_READBACK: 'Read-back nilai kritis',
  CRITICAL_VALUE_ACKNOWLEDGED: 'Nilai kritis dikonfirmasi',
  PRINT_DIAGNOSTIC_REPORT: 'Laporan dicetak',
  RESULT_REVIEWED: 'Hasil ditinjau dokter',
  SATUSEHAT_SYNC_LIVE: 'SATUSEHAT terkirim',
  SATUSEHAT_SYNC_SIMULATED: 'SATUSEHAT terkirim (simulator)',
  SATUSEHAT_SYNC_FAILED: 'SATUSEHAT gagal',
  SATUSEHAT_SYNC_REJECTED: 'SATUSEHAT ditolak validasi',
  SATUSEHAT_SYNC_DENIED: 'SATUSEHAT ditolak (hak akses)',
  SATUSEHAT_ENCOUNTER_CREATED: 'SATUSEHAT sebagian (Encounter saja)',
  SATUSEHAT_SANDBOX_VALIDATED: 'Uji koneksi sandbox SATUSEHAT',
  AUDIT_EXPORTED: 'Jejak audit diekspor',
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

/** Warna teks aksi: merah untuk gagal/ditolak, hijau untuk sinkron sukses. */
export function actionTone(action: string): 'bad' | 'good' | 'plain' {
  if (/FAILED|DENIED|REJECTED/.test(action)) return 'bad';
  if (action === 'SATUSEHAT_SYNC_LIVE' || action === 'SATUSEHAT_SYNC_SIMULATED') return 'good';
  return 'plain';
}
