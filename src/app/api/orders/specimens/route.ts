import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { MOCK_SPECIMENS } from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Specimen, SpecimenStatus } from '@/types/simrs';

/**
 * SANDBOX ANGGOTA 3: REST API SPECIMENS (src/app/api/orders/specimens/route.ts)
 * ----------------------------------------------------------------------------
 * Kerangka endpoint GET & POST untuk penerimaan, pelacakan barcode, dan
 * penolakan spesimen berstandar SNOMED CT.
 */
export async function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get('order_id');

  if (!isSupabaseConfigured) {
    const filtered = orderId
      ? MOCK_SPECIMENS.filter((s) => s.order_id === orderId)
      : MOCK_SPECIMENS;

    return NextResponse.json({
      source: 'mock-fallback',
      count: filtered.length,
      data: filtered,
    });
  }

  let query = supabase
    .from('specimens')
    .select('*')
    .order('received_at', { ascending: false });

  if (orderId) {
    query = query.eq('order_id', orderId);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: 'Gagal mengambil data specimens', detail: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    source: 'supabase',
    count: data?.length ?? 0,
    data: data ?? [],
  });
}

interface RegisterSpecimenBody {
  order_id?: string;
  snomed_code?: string;
  status?: SpecimenStatus;
  rejection_reason?: string;
  handled_by?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RegisterSpecimenBody;

    if (!body.order_id || !body.snomed_code) {
      return NextResponse.json(
        {
          error:
            'Field wajib tidak lengkap: order_id dan snomed_code wajib diisi.',
        },
        { status: 400 }
      );
    }

    const status: SpecimenStatus = body.status ?? 'acceptable';
    const handledBy = body.handled_by ?? 'Rina Marlina, A.Md.AK (ATLM)';
    const barcode = `SPEC-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000)
    )}`;
    const now = new Date().toISOString();

    if (!isSupabaseConfigured) {
      const simulatedSpecimen: Specimen = {
        id: crypto.randomUUID(),
        barcode,
        order_id: body.order_id,
        snomed_code: body.snomed_code,
        status,
        rejection_reason: body.rejection_reason ?? null,
        collected_at: now,
        received_at: now,
        handled_by: handledBy,
      };

      const audit = await recordAuditLog({
        actorName: handledBy,
        actorRole: 'Analis Lab / ATLM',
        action: status === 'rejected' ? 'REJECT_SPECIMEN' : 'RECEIVE_SPECIMEN',
        resourceType: 'specimens',
        resourceId: barcode,
        metadata: {
          order_id: body.order_id,
          snomed_code: body.snomed_code,
          status,
        },
      });

      return NextResponse.json(
        {
          source: 'mock-fallback',
          data: simulatedSpecimen,
          audit: audit.log,
        },
        { status: 201 }
      );
    }

    const { data, error } = await supabase
      .from('specimens')
      .insert({
        barcode,
        order_id: body.order_id,
        snomed_code: body.snomed_code,
        status,
        rejection_reason: body.rejection_reason ?? null,
        collected_at: now,
        received_at: now,
        handled_by: handledBy,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Gagal menyimpan spesimen', detail: error.message },
        { status: 500 }
      );
    }

    const nextOrderStatus =
      status === 'rejected' ? 'rejected' : 'specimen_collected';
    await supabase
      .from('lab_orders')
      .update({ status: nextOrderStatus })
      .eq('id', body.order_id);

    const audit = await recordAuditLog({
      actorName: handledBy,
      actorRole: 'Analis Lab / ATLM',
      action: status === 'rejected' ? 'REJECT_SPECIMEN' : 'RECEIVE_SPECIMEN',
      resourceType: 'specimens',
      resourceId: data.barcode,
      metadata: {
        order_id: body.order_id,
        snomed_code: body.snomed_code,
        status,
        order_status_updated_to: nextOrderStatus,
      },
    });

    return NextResponse.json(
      {
        source: 'supabase',
        data,
        audit: audit.log,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
