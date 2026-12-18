import { NextRequest, NextResponse } from 'next/server';
import { canAct, resolveRequestRole } from '@/lib/access-matrix';
import { recordAuditLog } from '@/lib/audit';
import { auditLogsToCsv, EXPORT_LIMIT, parseAuditFilter, queryAuditLogs } from '../_lib/query';

/**
 * GET /api/audit/export — unduh jejak audit (CSV) dengan filter yang sama
 * seperti `GET /api/audit`. Ekspor data keluar sistem hanya untuk IT RS, dan
 * setiap ekspor ikut dicatat sebagai `AUDIT_EXPORTED`.
 */
export async function GET(request: NextRequest) {
  const role = resolveRequestRole(request.headers);
  if (!canAct(role, 'audit_trail')) {
    return NextResponse.json(
      { error: 'Ekspor jejak audit hanya untuk peran IT RS / Interoperabilitas.' },
      { status: 403 }
    );
  }

  const params = request.nextUrl.searchParams;
  const filter = { ...parseAuditFilter(params, EXPORT_LIMIT), offset: 0 };
  if (!params.get('limit')) filter.limit = EXPORT_LIMIT;
  const page = await queryAuditLogs(filter);

  await recordAuditLog({
    actorName: params.get('actor')?.slice(0, 150) || 'IT RS',
    actorRole: role as string,
    action: 'AUDIT_EXPORTED',
    resourceType: 'audit_logs',
    resourceId: `export-${new Date().toISOString().slice(0, 10)}`,
    metadata: {
      rows: page.data.length,
      filter: Object.fromEntries(params.entries()),
    },
  });

  const csv = auditLogsToCsv(page.data);
  const filename = `jejak-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(`﻿${csv}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
