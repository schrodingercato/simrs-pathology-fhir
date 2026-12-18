import { roleHeaders } from '@/lib/access-matrix';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_LOINC_CATALOG,
  MOCK_PATIENTS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  LabOrder,
  LabResult,
  LoincTest,
  OrderPriority,
  Patient,
  Specimen,
} from '@/types/simrs';
import type { DataSource, DokterDataBundle, OrderRecord } from './types';

/**
 * Lapisan data Portal Dokter.
 * Seluruh fungsi di sini aman dipanggil tanpa kredensial `.env.local`:
 * bila `isSupabaseConfigured` false atau query gagal, data fallback
 * dari `src/lib/mock-data.ts` dipakai sehingga halaman tidak pernah crash.
 */

interface Loaded<T> {
  data: T;
  source: DataSource;
}

export async function fetchPatients(): Promise<Loaded<Patient[]>> {
  if (!isSupabaseConfigured) {
    return { data: MOCK_PATIENTS, source: 'mock-fallback' };
  }
  const { data, error } = await supabase
    .from('patients')
    .select('*')
    .order('mrn', { ascending: true });
  if (error || !data || data.length === 0) {
    return { data: MOCK_PATIENTS, source: 'mock-fallback' };
  }
  return { data: data as Patient[], source: 'supabase' };
}

export async function fetchLoincCatalog(): Promise<Loaded<LoincTest[]>> {
  if (!isSupabaseConfigured) {
    return { data: MOCK_LOINC_CATALOG, source: 'mock-fallback' };
  }
  const { data, error } = await supabase
    .from('loinc_catalog')
    .select('*')
    .order('pathology_type', { ascending: false })
    .order('test_name', { ascending: true });
  if (error || !data || data.length === 0) {
    return { data: MOCK_LOINC_CATALOG, source: 'mock-fallback' };
  }
  return { data: data as LoincTest[], source: 'supabase' };
}

/** Mengambil daftar order melalui REST API internal `GET /api/orders`. */
export async function fetchOrders(): Promise<Loaded<LabOrder[]>> {
  try {
    const response = await fetch('/api/orders', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as {
      source?: DataSource;
      data?: LabOrder[];
    };
    return {
      data: json.data ?? [],
      source: json.source === 'supabase' ? 'supabase' : 'mock-fallback',
    };
  } catch {
    return { data: MOCK_LAB_ORDERS, source: 'mock-fallback' };
  }
}

/** Mengambil hasil lab (tabel `lab_results`) untuk sekumpulan order. */
export async function fetchResults(orderIds: string[]): Promise<LabResult[]> {
  if (!isSupabaseConfigured || orderIds.length === 0) {
    return MOCK_LAB_RESULTS.filter((r) => orderIds.includes(r.order_id));
  }
  const { data, error } = await supabase
    .from('lab_results')
    .select('*')
    .in('order_id', orderIds)
    .order('version', { ascending: false });
  if (error || !data) {
    return MOCK_LAB_RESULTS.filter((r) => orderIds.includes(r.order_id));
  }
  return data as LabResult[];
}

/** Mengambil data spesimen (tabel `specimens`) untuk sekumpulan order. */
export async function fetchSpecimens(orderIds: string[]): Promise<Specimen[]> {
  if (!isSupabaseConfigured || orderIds.length === 0) {
    return MOCK_SPECIMENS.filter((s) => orderIds.includes(s.order_id));
  }
  const { data, error } = await supabase
    .from('specimens')
    .select('*')
    .in('order_id', orderIds);
  if (error || !data) {
    return MOCK_SPECIMENS.filter((s) => orderIds.includes(s.order_id));
  }
  return data as Specimen[];
}

/**
 * Menggabungkan order dengan pasien, katalog LOINC, hasil terbaru (versi
 * tertinggi) dan spesimen terakhir agar siap dipakai di UI.
 */
export function mergeOrderRecords(
  orders: LabOrder[],
  results: LabResult[],
  specimens: Specimen[],
  patients: Patient[],
  catalog: LoincTest[]
): OrderRecord[] {
  return orders
    .map((order) => {
      const latestResult =
        results
          .filter((r) => r.order_id === order.id)
          .sort((a, b) => b.version - a.version)[0] ?? null;
      const specimen =
        specimens
          .filter((s) => s.order_id === order.id)
          .sort(
            (a, b) =>
              new Date(b.received_at ?? 0).getTime() -
              new Date(a.received_at ?? 0).getTime()
          )[0] ?? null;
      return {
        ...order,
        patient: order.patient ?? patients.find((p) => p.id === order.patient_id),
        loinc_test:
          order.loinc_test ?? catalog.find((c) => c.code === order.loinc_code),
        result: latestResult,
        specimen,
      };
    })
    .sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
}

/** Memuat seluruh data Portal Dokter secara paralel. */
export async function loadDokterData(): Promise<DokterDataBundle> {
  const [patients, catalog, orders] = await Promise.all([
    fetchPatients(),
    fetchLoincCatalog(),
    fetchOrders(),
  ]);
  const orderIds = orders.data.map((o) => o.id);
  const [results, specimens] = await Promise.all([
    fetchResults(orderIds),
    fetchSpecimens(orderIds),
  ]);

  const source: DataSource =
    patients.source === 'supabase' && orders.source === 'supabase'
      ? 'supabase'
      : 'mock-fallback';

  return {
    patients: patients.data,
    catalog: catalog.data,
    orders: mergeOrderRecords(
      orders.data,
      results,
      specimens,
      patients.data,
      catalog.data
    ),
    source,
  };
}

export interface DokterAuditPayload {
  actorName: string;
  actorRole: string;
  action: 'CRITICAL_VALUE_ACKNOWLEDGED' | 'PRINT_DIAGNOSTIC_REPORT' | 'RESULT_REVIEWED';
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
}

/**
 * Mencatat aksi dokter pengirim ke audit trail melalui endpoint bersama
 * `POST /api/audit` (yang memanggil `recordAuditLog`). Gagal mencatat
 * tidak boleh memblokir alur klinis, sehingga error hanya dikembalikan.
 */
export async function recordDokterAudit(
  payload: DokterAuditPayload
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal mencatat audit.',
    };
  }
}

export interface SubmitOrderPayload {
  patient_id: string;
  doctor_name: string;
  loinc_code: string;
  clinical_notes: string;
  priority: OrderPriority;
}

export interface SubmitOrderResult {
  ok: boolean;
  order?: LabOrder;
  source?: DataSource;
  error?: string;
}

/** Mengirim order CPOE ke `POST /api/orders`. */
export async function submitLabOrder(
  payload: SubmitOrderPayload
): Promise<SubmitOrderResult> {
  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await response.json()) as {
      data?: LabOrder;
      source?: DataSource;
      error?: string;
      detail?: string;
    };
    if (!response.ok || !json.data) {
      return {
        ok: false,
        error: [json.error, json.detail].filter(Boolean).join(': ') ||
          'Gagal mengirim order ke laboratorium.',
      };
    }
    return {
      ok: true,
      order: json.data,
      source: json.source === 'supabase' ? 'supabase' : 'mock-fallback',
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi kesalahan jaringan saat mengirim order.',
    };
  }
}

export interface EditOrderPayload {
  orderId: string;
  loinc_code: string;
  priority: OrderPriority;
  clinical_notes: string;
  actor_name: string;
  actor_role: string;
}

/** Mengedit order CPOE yang masih berstatus `ordered` via `PATCH /api/orders/[id]`. */
export async function editLabOrder(
  payload: EditOrderPayload
): Promise<SubmitOrderResult> {
  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(payload.orderId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...roleHeaders(payload.actor_role),
        },
        body: JSON.stringify({
          action: 'edit',
          loinc_code: payload.loinc_code,
          priority: payload.priority,
          clinical_notes: payload.clinical_notes,
          actor_name: payload.actor_name,
          actor_role: payload.actor_role,
        }),
      }
    );
    const json = (await response.json()) as {
      data?: LabOrder;
      source?: DataSource;
      error?: string;
      detail?: string;
    };
    if (!response.ok || !json.data) {
      return {
        ok: false,
        error:
          [json.error, json.detail].filter(Boolean).join(': ') ||
          'Gagal memperbarui order.',
      };
    }
    return {
      ok: true,
      order: json.data,
      source: json.source === 'supabase' ? 'supabase' : 'mock-fallback',
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi kesalahan jaringan saat memperbarui order.',
    };
  }
}

export interface CancelOrderPayload {
  orderId: string;
  reason: string;
  actor_name: string;
  actor_role: string;
}

/** Membatalkan order CPOE (sebelum masuk proses analisis) via `PATCH /api/orders/[id]`. */
export async function cancelLabOrder(
  payload: CancelOrderPayload
): Promise<SubmitOrderResult> {
  try {
    const response = await fetch(
      `/api/orders/${encodeURIComponent(payload.orderId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...roleHeaders(payload.actor_role),
        },
        body: JSON.stringify({
          action: 'cancel',
          reason: payload.reason,
          actor_name: payload.actor_name,
          actor_role: payload.actor_role,
        }),
      }
    );
    const json = (await response.json()) as {
      data?: LabOrder;
      source?: DataSource;
      error?: string;
      detail?: string;
    };
    if (!response.ok || !json.data) {
      return {
        ok: false,
        error:
          [json.error, json.detail].filter(Boolean).join(': ') ||
          'Gagal membatalkan order.',
      };
    }
    return {
      ok: true,
      order: json.data,
      source: json.source === 'supabase' ? 'supabase' : 'mock-fallback',
    };
  } catch {
    return {
      ok: false,
      error: 'Terjadi kesalahan jaringan saat membatalkan order.',
    };
  }
}
