import { NextRequest, NextResponse } from 'next/server';
import { accessLevel, resolveRequestRole } from '@/lib/access-matrix';
import { recordAuditLog } from '@/lib/audit';
import { parseAuditFilter, queryAuditFacets, queryAuditLogs } from './_lib/query';
import { validateAuditBody } from './_lib/validate';

/**
 * Jejak Audit (Unit IT RS)
 *
 * GET  /api/audit   — daftar jejak audit terfilter. Hanya peran dengan akses
 *                     `audit_trail` (IT RS, Admin SIMRS, Dokter Sp. Patologi).
 *   ?action=SATUSEHAT_*   filter aksi (akhiri `*` untuk awalan)
 *   ?role=...             filter peran aktor
 *   ?q=...                cari nama aktor / id resource / aksi
 *   ?from=YYYY-MM-DD&to=YYYY-MM-DD
 *   ?limit=50&offset=0    paginasi (maks. 200)
 *   ?facets=1             sertakan daftar aksi & peran untuk dropdown
 *
 * POST /api/audit   — mencatat aksi klinis/teknis. Terbuka untuk semua peran
 *                     karena setiap peran wajib meninggalkan jejak (KARS/JCI).
 */
export async function GET(request: NextRequest) {
  const role = resolveRequestRole(request.headers);
  const level = accessLevel(role, 'audit_trail');
  if (level === 'none') {
    return NextResponse.json(
      { error: `Peran ${role ?? '(tidak diketahui)'} tidak berhak melihat jejak audit.` },
      { status: 403 }
    );
  }

  const params = request.nextUrl.searchParams;
  const filter = parseAuditFilter(params);
  const [page, facets] = await Promise.all([
    queryAuditLogs(filter),
    params.get('facets') === '1' ? queryAuditFacets() : Promise.resolve(undefined),
  ]);

  return NextResponse.json({
    ...page,
    limit: filter.limit,
    offset: filter.offset,
    access: level,
    facets,
  });
}

/**
 * Shared Audit Trail endpoint — dipakai untuk mencatat konfirmasi Critical
 * Value Read-Back (Standar Akreditasi KARS/JCI) dan aksi klinis lain.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  }

  const validation = validateAuditBody(body);
  if (!validation.ok) {
    return NextResponse.json(
      { error: 'Data audit tidak valid.', details: validation.errors },
      { status: 400 }
    );
  }

  const result = await recordAuditLog(validation.value);
  return NextResponse.json(result, { status: 201 });
}
