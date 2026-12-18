import { NextRequest, NextResponse } from 'next/server';
import { canView, resolveRequestRole } from '@/lib/access-matrix';
import { querySyncHistory, summarizeHistory } from '../_lib/history';

/**
 * GET /api/satusehat/history — riwayat & statistik sinkronisasi SATUSEHAT
 * untuk monitoring Unit IT RS.
 *   ?order_number=ORD-...   riwayat satu order
 *   ?limit=50               jumlah entri (maks. 200)
 */
export async function GET(request: NextRequest) {
  const role = resolveRequestRole(request.headers);
  if (!canView(role, 'fhir_satusehat')) {
    return NextResponse.json(
      { error: `Peran ${role ?? '(tidak diketahui)'} tidak berhak melihat riwayat SATUSEHAT.` },
      { status: 403 }
    );
  }

  const params = request.nextUrl.searchParams;
  const limit = Math.min(200, Math.max(1, Number.parseInt(params.get('limit') ?? '50', 10) || 50));
  const entries = await querySyncHistory(params.get('order_number'), limit);

  return NextResponse.json({
    stats: summarizeHistory(entries),
    data: entries,
  });
}
