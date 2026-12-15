import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase';
import { authorizeLis, type LisAccess } from '../auth';
import { LisError, lisErrorResponse, validateOrderId } from '../shared';
import { maxResultRows, reconcileOrder, type OrderSummary } from './check';
import { reconciliationFixtures } from './fixtures';

async function readPage(db: LisAccess['db'], limit: number, after?: string): Promise<OrderSummary[]> {
  if (!isSupabaseConfigured) {
    return reconciliationFixtures.filter(({ id }) => !after || id > after).slice(0, limit + 1);
  }
  const query = db.from('lab_orders')
    .select('id,status,lab_results(id,fhir_diagnostic_report_id,version,verified_by,verified_at)')
    .order('id', { ascending: true })
    .limit(limit + 1)
    .limit(maxResultRows + 1, { referencedTable: 'lab_results' });
  const { data, error } = await (after ? query.gt('id', after) : query);
  if (error) throw new LisError(503, 'Gagal membaca halaman rekonsiliasi LIS.');
  return data as OrderSummary[];
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const { db, actor } = await authorizeLis(request);
    if (actor.role !== 'demo' && actor.role !== 'lab_analyst' && actor.role !== 'pathologist') {
      throw new LisError(403, 'Rekonsiliasi hanya tersedia untuk analis lab dan patolog.');
    }
    const limitParam = params.get('limit') ?? '25';
    const limit = Number(limitParam);
    if (params.getAll('limit').length > 1 || !/^\d{1,2}$/.test(limitParam) || limit < 1 || limit > 50) {
      throw new LisError(400, 'limit harus berupa bilangan bulat antara 1 dan 50.');
    }
    const cursor = params.get('cursor');
    if (params.getAll('cursor').length > 1) throw new LisError(400, 'Sertakan paling banyak satu cursor.');
    if (cursor !== null) {
      try {
        validateOrderId(cursor);
      } catch {
        throw new LisError(400, 'cursor harus berupa UUID order.');
      }
    }

    const rows = await readPage(db, limit, cursor?.toLowerCase());
    const orders = rows.slice(0, limit);
    const findings = orders.flatMap((order) => {
      const issues = reconcileOrder(order);
      return issues.length ? [{ order_id: order.id, order_status: order.status, issues }] : [];
    });
    return NextResponse.json({
      source: isSupabaseConfigured ? 'supabase' : 'mock-fallback',
      scanned_orders: orders.length,
      next_cursor: rows.length > limit ? orders.at(-1)?.id ?? null : null,
      findings,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return lisErrorResponse(error);
  }
}
