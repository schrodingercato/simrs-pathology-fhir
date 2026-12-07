import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { MOCK_LOINC_CATALOG } from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  AbnormalFlag,
  FHIRDiagnosticReport,
  LoincTest,
} from '@/types/simrs';

/**
 * SANDBOX ANGGOTA 4: ANALYZER SIMULATOR & CRITICAL VALUE DETECTOR
 * (src/app/api/lis/simulate/route.ts)
 * ----------------------------------------------------------------------------
 * Mensimulasikan pemrosesan alat laboratorium (Hematology/Chemistry Analyzer),
 * mendeteksi nilai kritis (critical_low / critical_high), dan mengembalikan
 * FHIR DiagnosticReport standar.
 */

interface SimulateRequestBody {
  order_id?: string;
  loinc_code?: string;
  simulated_value?: number;
  force_critical?: boolean;
}

function evaluateAbnormalFlag(
  value: number,
  loinc: LoincTest
): AbnormalFlag {
  if (loinc.critical_low !== null && value <= loinc.critical_low) {
    return 'critical_low';
  }
  if (loinc.critical_high !== null && value >= loinc.critical_high) {
    return 'critical_high';
  }
  if (loinc.ref_low !== null && value < loinc.ref_low) {
    return 'low';
  }
  if (loinc.ref_high !== null && value > loinc.ref_high) {
    return 'high';
  }
  return 'normal';
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SimulateRequestBody;
    const loincCode = body.loinc_code ?? '718-7';

    let loincTest: LoincTest | undefined = MOCK_LOINC_CATALOG.find(
      (item) => item.code === loincCode
    );

    if (isSupabaseConfigured) {
      const { data } = await supabase
        .from('loinc_catalog')
        .select('*')
        .eq('code', loincCode)
        .maybeSingle();
      if (data) {
        loincTest = data as LoincTest;
      }
    }

    if (!loincTest) {
      return NextResponse.json(
        { error: `Kode LOINC ${loincCode} tidak ditemukan di katalog.` },
        { status: 404 }
      );
    }

    let numericValue: number | null = null;
    let abnormalFlag: AbnormalFlag = 'normal';
    let resultString = '';

    if (loincTest.pathology_type === 'clinical') {
      const baseMid =
        loincTest.ref_low !== null && loincTest.ref_high !== null
          ? (loincTest.ref_low + loincTest.ref_high) / 2
          : 10;

      if (typeof body.simulated_value === 'number') {
        numericValue = body.simulated_value;
      } else if (body.force_critical) {
        numericValue =
          loincTest.critical_high !== null
            ? Number((loincTest.critical_high * 1.25).toFixed(2))
            : Number(((loincTest.critical_low ?? 5) * 0.8).toFixed(2));
      } else {
        numericValue = Number(baseMid.toFixed(2));
      }

      abnormalFlag = evaluateAbnormalFlag(numericValue, loincTest);
      resultString = `${numericValue} ${loincTest.unit ?? ''}`.trim();
    } else {
      resultString = `Pemeriksaan ${loincTest.test_name} selesai diproses oleh LIS PA Simulator`;
      abnormalFlag = body.force_critical ? 'high' : 'normal';
    }

    const reportId = `dr-sim-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const diagnosticReport: FHIRDiagnosticReport = {
      resourceType: 'DiagnosticReport',
      id: reportId,
      basedOn: body.order_id
        ? [{ reference: `ServiceRequest/${body.order_id}` }]
        : [],
      status: 'preliminary',
      category: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
              code: loincTest.pathology_type === 'anatomical' ? 'PAT' : 'LAB',
              display:
                loincTest.pathology_type === 'anatomical'
                  ? 'Pathology'
                  : 'Laboratory',
            },
          ],
        },
      ],
      code: {
        coding: [
          {
            system: 'http://loinc.org',
            code: loincTest.code,
            display: loincTest.test_name,
          },
        ],
      },
      subject: {
        reference: 'Patient/simulated',
      },
      effectiveDateTime: now,
      issued: now,
      performer: [
        {
          reference: 'Device/lis-analyzer-sim',
          display: 'SIMRS Mock LIS Analyzer v1.0',
        },
      ],
      conclusion:
        abnormalFlag === 'critical_high' || abnormalFlag === 'critical_low'
          ? `CRITICAL VALUE DETECTED (${abnormalFlag.toUpperCase()}): ${resultString}`
          : `Simulated result: ${resultString}`,
    };

    const audit = await recordAuditLog({
      actorName: 'Mock LIS Analyzer',
      actorRole: 'Interoperability System',
      action: 'SIMULATE_ANALYZER_RUN',
      resourceType: 'lab_results',
      resourceId: reportId,
      metadata: {
        order_id: body.order_id ?? null,
        loinc_code: loincTest.code,
        result_value: resultString,
        abnormal_flag: abnormalFlag,
      },
    });

    return NextResponse.json({
      simulated: true,
      loinc_code: loincTest.code,
      result_value: resultString,
      numeric_value: numericValue,
      abnormal_flag: abnormalFlag,
      is_critical:
        abnormalFlag === 'critical_high' || abnormalFlag === 'critical_low',
      diagnosticReport,
      audit: audit.log,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
