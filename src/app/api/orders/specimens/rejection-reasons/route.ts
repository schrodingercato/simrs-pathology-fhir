import { NextResponse } from 'next/server';
import { STANDARD_REJECTION_REASONS } from '../../_lib/helpers';

/**
 * DAFTAR ALASAN PENOLAKAN SPESIMEN BAKU (Anggota 3)
 * src/app/api/orders/specimens/rejection-reasons/route.ts
 * ----------------------------------------------------------------------------
 * GET /api/orders/specimens/rejection-reasons
 *
 * Dipakai frontend Workbench Lab untuk menampilkan dropdown alasan penolakan.
 * Kode yang dipilih dikirim ke POST /api/orders/specimens sebagai
 * `rejection_reason_code`.
 */
export function GET() {
  return NextResponse.json({
    data: Object.entries(STANDARD_REJECTION_REASONS).map(([code, label]) => ({
      code,
      label,
    })),
  });
}
