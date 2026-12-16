import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MOCK_LAB_ORDERS, MOCK_SPECIMENS } from '@/lib/mock-data';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { AbnormalFlag, LabOrder, LoincTest, Specimen } from '@/types/simrs';

export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';
export const INTERPRETATION = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation';
export const interpretationCodes = {
  normal: 'N',
  low: 'L',
  high: 'H',
  critical_low: 'LL',
  critical_high: 'HH',
} satisfies Record<AbnormalFlag, string>;

export type OrderWithSpecimens = LabOrder & { specimens: Specimen[] };
const orderSelect = '*, patient:patients(*), loinc_test:loinc_catalog(*), specimens(*)';
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class LisError extends Error {
  constructor(readonly status: number, message: string, readonly operation?: Record<string, unknown>) {
    super(message);
  }
}

export function lisErrorResponse(error: unknown) {
  if (error instanceof LisError) {
    return NextResponse.json(
      { error: error.message, ...error.operation },
      {
        status: error.status,
        headers: error.status === 401
          ? { 'Cache-Control': 'no-store', 'WWW-Authenticate': 'Bearer' }
          : { 'Cache-Control': 'no-store' },
      },
    );
  }
  console.error('[LIS]', error);
  return NextResponse.json({ error: 'Terjadi kesalahan pada LIS.' }, { status: 500 });
}

export function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function asObjects(value: unknown) {
  return Array.isArray(value)
    ? value.map(asObject).filter((item) => item !== undefined)
    : [];
}

export async function readBody(request: Request) {
  const body = asObject(await request.json().catch(() => null));
  if (!body) throw new LisError(400, 'Payload harus berupa objek JSON.');
  return body;
}

export function validateOrderId(orderId: string) {
  if (!uuidPattern.test(orderId)) throw new LisError(400, 'order_id harus berupa UUID.');
}

export function serviceRequestId(order: Pick<LabOrder, 'id' | 'fhir_service_request_id'>) {
  const id = order.fhir_service_request_id;
  return id && /^[A-Za-z0-9.-]{1,64}$/.test(id) ? id : `sr-${order.id}`;
}

export async function findOrder(db: SupabaseClient, orderId: string, byServiceRequest = false): Promise<OrderWithSpecimens | undefined> {
  if (!byServiceRequest) validateOrderId(orderId);
  if (!isSupabaseConfigured) {
    const order = MOCK_LAB_ORDERS.find((item) =>
      byServiceRequest ? serviceRequestId(item) === orderId || item.id === orderId : item.id === orderId
    );
    return order && { ...order, specimens: MOCK_SPECIMENS.filter((item) => item.order_id === order.id) };
  }

  const { data, error } = await db
    .from('lab_orders')
    .select(orderSelect)
    .eq(byServiceRequest ? 'fhir_service_request_id' : 'id', orderId)
    .maybeSingle();
  if (error) throw new LisError(500, 'Gagal mengambil order LIS.');
  if (data) return data as OrderWithSpecimens;

  if (byServiceRequest) {
    const fallbackId = orderId.startsWith('sr-') ? orderId.slice(3) : orderId;
    if (uuidPattern.test(fallbackId)) {
      const order = await findOrder(db, fallbackId);
      if (order && (orderId === order.id || orderId === serviceRequestId(order))) return order;
    }
  }
}

export async function listOrders(db: SupabaseClient) {
  if (!isSupabaseConfigured) {
    return MOCK_LAB_ORDERS.map((order) => ({
      ...order,
      specimens: MOCK_SPECIMENS.filter((item) => item.order_id === order.id),
    }));
  }

  const pageSize = 250;
  const orders: OrderWithSpecimens[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await db
      .from('lab_orders')
      .select(orderSelect)
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (error) throw new LisError(500, 'Gagal membangun FHIR Bundle.');
    const page = data as OrderWithSpecimens[];
    orders.push(...page);
    if (page.length < pageSize) return orders;
  }
}

const supportedUcum = new Set(['g/dL', '%', 'ng/mL', '10*3/uL', 'mg/dL', '1', 'cm']);

function normalizeUcum(unit: string | undefined) {
  return unit === '10^3/uL' ? '10*3/uL' : unit;
}

export function catalogUcum(test: LoincTest) {
  const code = normalizeUcum(asText(test.unit));
  if (!code || !supportedUcum.has(code)) {
    throw new LisError(422, 'Satuan UCUM katalog belum didukung untuk penilaian numerik.');
  }
  return code;
}

export function validateQuantity(quantity: Record<string, unknown>, expectedCode: string) {
  const display = normalizeUcum(asText(quantity.unit));
  // Workbench R4 sends system + unit without code.
  const code = quantity.code === undefined ? display : asText(quantity.code);
  if (
    quantity.system !== UCUM || code !== expectedCode ||
    (quantity.unit !== undefined && display !== expectedCode) ||
    quantity.comparator !== undefined
  ) {
    throw new LisError(422, 'Satuan atau pembanding Observation tidak cocok dengan katalog LOINC.');
  }
  if (typeof quantity.value !== 'number' || !Number.isFinite(quantity.value)) {
    throw new LisError(400, 'Nilai Observation harus berupa angka terbatas.');
  }
  return quantity.value;
}

export function evaluateAbnormalFlag(value: number, test: LoincTest): AbnormalFlag {
  if (test.critical_low !== null && value <= test.critical_low) return 'critical_low';
  if (test.critical_high !== null && value >= test.critical_high) return 'critical_high';
  if (test.ref_low !== null && value < test.ref_low) return 'low';
  if (test.ref_high !== null && value > test.ref_high) return 'high';
  return 'normal';
}
