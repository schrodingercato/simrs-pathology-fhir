import { NextRequest, NextResponse } from 'next/server';
import { canView, resolveRequestRole } from '@/lib/access-matrix';
import { buildSatusehatServiceRequest } from '@/lib/clinical';
import type { LabOrder, LabResult } from '@/types/simrs';
import { prevalidateSatusehat } from '../_lib/prevalidate';

/**
 * POST /api/satusehat/validate — dry-run: cek kelengkapan payload terhadap
 * profil SATUSEHAT tanpa mengirim apa pun ke Kemenkes. Boleh untuk peran
 * yang punya akses lihat (IT RS & Admin SIMRS).
 */
export async function POST(request: NextRequest) {
  let body: { order?: LabOrder; result?: LabResult | null; actorRole?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  }

  const role = resolveRequestRole(request.headers, body.actorRole);
  if (!canView(role, 'fhir_satusehat')) {
    return NextResponse.json(
      { error: `Peran ${role ?? '(tidak diketahui)'} tidak berhak mengakses modul SATUSEHAT.` },
      { status: 403 }
    );
  }

  const report = prevalidateSatusehat(body.order, body.result);
  return NextResponse.json({
    ...report,
    payload: body.order
      ? buildSatusehatServiceRequest(
          body.order,
          process.env.SATUSEHAT_ORGANIZATION_ID?.trim() || '10000004'
        )
      : null,
  });
}
