import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';

interface AuditRequestBody {
  actorName?: string;
  actorRole?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Shared Audit Trail endpoint (Lead) — dipakai untuk mencatat konfirmasi
 * Critical Value Read-Back (Standar Akreditasi KARS/JCI) dan aksi klinis lain.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as AuditRequestBody;
    if (
      !body.actorName ||
      !body.actorRole ||
      !body.action ||
      !body.resourceType ||
      !body.resourceId
    ) {
      return NextResponse.json(
        { error: 'Field audit wajib belum lengkap.' },
        { status: 400 }
      );
    }

    const result = await recordAuditLog({
      actorName: body.actorName,
      actorRole: body.actorRole,
      action: body.action,
      resourceType: body.resourceType,
      resourceId: body.resourceId,
      metadata: body.metadata ?? {},
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
