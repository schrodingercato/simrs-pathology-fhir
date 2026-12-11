import { NextResponse } from 'next/server';
import type {
  OrderPriority,
  OrderStatus,
  SpecimenStatus,
} from '@/types/simrs';

/**
 * HELPER BERSAMA ANGGOTA 3 (src/app/api/orders/_lib/helpers.ts)
 * ----------------------------------------------------------------------------
 * Folder berawalan underscore (`_lib`) tidak dijadikan route oleh Next.js,
 * sehingga aman dipakai sebagai tempat validasi & konstanta bersama untuk
 * seluruh endpoint di dalam `src/app/api/orders/`.
 */

export const ORDER_STATUSES: readonly OrderStatus[] = [
  'ordered',
  'specimen_collected',
  'in_progress',
  'preliminary',
  'final',
  'amended',
  'rejected',
];

export const ORDER_PRIORITIES: readonly OrderPriority[] = [
  'routine',
  'urgent',
  'stat',
];

export const SPECIMEN_STATUSES: readonly SpecimenStatus[] = [
  'acceptable',
  'hemolyzed',
  'insufficient',
  'rejected',
];

/** Label Bahasa Indonesia untuk pesan error dan tampilan. */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  ordered: 'Diminta',
  specimen_collected: 'Spesimen Diterima',
  in_progress: 'Sedang Diproses',
  preliminary: 'Hasil Sementara',
  final: 'Hasil Final',
  amended: 'Hasil Direvisi',
  rejected: 'Ditolak',
};

/**
 * Alur status order (state machine) sesuai tahapan laboratorium:
 * Pre-Analitik -> Analitik -> Pasca-Analitik.
 * Status hanya boleh berpindah ke status yang tercantum di sini.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  ordered: ['specimen_collected', 'rejected'],
  specimen_collected: ['in_progress', 'rejected'],
  in_progress: ['preliminary', 'final', 'rejected'],
  preliminary: ['final', 'amended'],
  final: ['amended'],
  amended: ['amended'],
  // Spesimen ditolak -> order dibuka kembali untuk pengambilan ulang.
  rejected: ['ordered'],
};

/**
 * Daftar alasan penolakan spesimen yang baku (kriteria pre-analitik umum).
 * Frontend boleh mengirim salah satu kode ini via `rejection_reason_code`,
 * atau tetap mengirim teks bebas via `rejection_reason`.
 */
export const STANDARD_REJECTION_REASONS: Record<string, string> = {
  HEMOLYZED: 'Sampel hemolisis',
  INSUFFICIENT_VOLUME: 'Volume sampel tidak mencukupi',
  CLOTTED: 'Sampel membeku / terdapat bekuan',
  LABEL_MISMATCH: 'Identitas label tidak sesuai dengan formulir permintaan',
  UNLABELED: 'Wadah sampel tidak berlabel',
  WRONG_CONTAINER: 'Jenis wadah / tabung tidak sesuai',
  INADEQUATE_FIXATION: 'Fiksasi jaringan tidak adekuat (formalin 10%)',
  DELAYED_TRANSPORT: 'Melebihi batas waktu transportasi sampel',
  LEAKING: 'Wadah bocor / terkontaminasi',
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Kode LOINC: angka, tanda hubung, lalu 1 digit pemeriksa (misal 718-7). */
const LOINC_REGEX = /^\d{1,7}-\d$/;
/** SNOMED CT concept ID: 6 sampai 18 digit angka. */
const SNOMED_REGEX = /^\d{6,18}$/;
/** Barcode: huruf besar, angka, dan tanda hubung, 4 sampai 50 karakter. */
const BARCODE_REGEX = /^[A-Z0-9-]{4,50}$/;

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_REGEX.test(value);

export const isLoincCode = (value: unknown): value is string =>
  typeof value === 'string' && LOINC_REGEX.test(value);

export const isSnomedCode = (value: unknown): value is string =>
  typeof value === 'string' && SNOMED_REGEX.test(value);

export const isValidBarcode = (value: unknown): value is string =>
  typeof value === 'string' && BARCODE_REGEX.test(value);

export const isOrderStatus = (value: unknown): value is OrderStatus =>
  typeof value === 'string' &&
  (ORDER_STATUSES as readonly string[]).includes(value);

export const isOrderPriority = (value: unknown): value is OrderPriority =>
  typeof value === 'string' &&
  (ORDER_PRIORITIES as readonly string[]).includes(value);

export const isSpecimenStatus = (value: unknown): value is SpecimenStatus =>
  typeof value === 'string' &&
  (SPECIMEN_STATUSES as readonly string[]).includes(value);

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export function trimOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Mengambil daftar nilai dari query, mendukung `?status=a,b` maupun `?status=a&status=b`. */
export function readListParam(
  params: URLSearchParams,
  key: string
): string[] {
  return params
    .getAll(key)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
}

function randomSuffix(length: number): string {
  return crypto
    .randomUUID()
    .replace(/-/g, '')
    .slice(0, length)
    .toUpperCase();
}

function datePart(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** Contoh: ORD-PAT-20261211-4F9A2C */
export function generateOrderNumber(): string {
  return `ORD-PAT-${datePart()}-${randomSuffix(6)}`;
}

/** Contoh: sr-fhir-1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed (UUID penuh, unik global). */
export function generateFhirServiceRequestId(): string {
  return `sr-fhir-${crypto.randomUUID()}`;
}

/** Contoh: SPEC-20261211-7C21E0 */
export function generateSpecimenBarcode(): string {
  return `SPEC-${datePart()}-${randomSuffix(6)}`;
}

/** Kode error Postgres untuk pelanggaran UNIQUE constraint. */
export const PG_UNIQUE_VIOLATION = '23505';

export function badRequest(
  message: string,
  details?: Record<string, unknown>
) {
  return NextResponse.json(
    { error: message, ...(details ? { details } : {}) },
    { status: 400 }
  );
}

export function notFound(message: string) {
  return NextResponse.json({ error: message }, { status: 404 });
}

export function conflict(message: string, details?: Record<string, unknown>) {
  return NextResponse.json(
    { error: message, ...(details ? { details } : {}) },
    { status: 409 }
  );
}

export function serverError(message: string, detail?: string) {
  return NextResponse.json(
    { error: message, ...(detail ? { detail } : {}) },
    { status: 500 }
  );
}

/** Membaca body JSON dengan aman. Mengembalikan null bila body bukan objek JSON. */
export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}
