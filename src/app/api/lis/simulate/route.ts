import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { MOCK_LOINC_CATALOG } from '@/lib/mock-data';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { FHIRDiagnosticReport, FHIRObservationSummary, LoincTest } from '@/types/simrs';
import { authorizeLis, type LisAccess } from '../auth';
import { processResult } from '../results';
import { assertAnalyticEligibility } from '../eligibility';
import { numericDomainError } from '../numeric-domain';
import {
  asText, catalogUcum, evaluateAbnormalFlag, findOrder, INTERPRETATION, interpretationCodes,
  LisError, lisErrorResponse, LOINC, readBody, serviceRequestId, UCUM,
} from '../shared';

async function findTest(db: LisAccess['db'], code: string): Promise<LoincTest | undefined> {
  if (!isSupabaseConfigured) return MOCK_LOINC_CATALOG.find((item) => item.code === code);
  const { data, error } = await db.from('loinc_catalog').select('*').eq('code', code).maybeSingle();
  if (error) throw new LisError(500, 'Gagal mengambil katalog LOINC.');
  return data as LoincTest | null ?? undefined;
}

function generateValue(test: LoincTest, forceCritical: boolean) {
  if (forceCritical) {
    const threshold = test.critical_high ?? test.critical_low;
    if (threshold === null) throw new LisError(422, 'Pemeriksaan ini tidak memiliki ambang nilai kritis.');
    return threshold;
  }
  if (test.ref_low !== null && test.ref_high !== null) {
    return test.ref_low / 2 + test.ref_high / 2;
  }
  return test.ref_low ?? test.ref_high ?? 10;
}

export async function POST(request: NextRequest) {
  try {
    const access = await authorizeLis(request);
    const body = await readBody(request);
    const orderId = asText(body.order_id);
    const loincCode = asText(body.loinc_code);
    const explicitValue = body.simulated_value;
    if (
      (body.order_id !== undefined && !orderId) ||
      (body.loinc_code !== undefined && !loincCode) ||
      (explicitValue !== undefined && (typeof explicitValue !== 'number' || !Number.isFinite(explicitValue))) ||
      (body.force_critical !== undefined && typeof body.force_critical !== 'boolean') ||
      (body.auto_commit !== undefined && typeof body.auto_commit !== 'boolean')
    ) {
      throw new LisError(400, 'order_id, loinc_code, simulated_value, force_critical, atau auto_commit tidak valid.');
    }
    const autoCommit = body.auto_commit === true;
    if (autoCommit && !orderId) throw new LisError(400, 'order_id wajib untuk auto_commit.');

    const order = orderId ? await findOrder(access.db, orderId) : undefined;
    if (orderId && !order) throw new LisError(404, 'Order tidak ditemukan.');
    if (order && loincCode && order.loinc_code !== loincCode) {
      throw new LisError(409, 'Kode LOINC tidak cocok dengan order.');
    }
    if (order) assertAnalyticEligibility(order, 'preliminary', access.actor.role === 'demo' ? body.demo_specimen : undefined);
    const code = loincCode ?? order?.loinc_code ?? '718-7';
    const test = order?.loinc_test ?? await findTest(access.db, code);
    if (!test) throw new LisError(404, `Kode LOINC ${code} tidak ditemukan di katalog.`);

    const anatomical = test.pathology_type === 'anatomical';
    if (anatomical && (explicitValue !== undefined || body.force_critical === true)) {
      throw new LisError(422, 'Pemeriksaan PA ini tidak memiliki hasil numerik untuk simulasi.');
    }

    const numericValue = anatomical ? null : explicitValue ?? generateValue(test, body.force_critical === true);
    if (numericValue !== null) {
      const domainError = numericDomainError(numericValue, test.unit);
      if (domainError) throw new LisError(422, domainError);
    }
    const ucumCode = numericValue === null ? undefined : catalogUcum(test);
    const abnormalFlag = numericValue === null ? 'normal' : evaluateAbnormalFlag(numericValue, test);
    const critical = abnormalFlag === 'critical_low' || abnormalFlag === 'critical_high';
    const unit = test.unit ?? '';
    const resultValue = numericValue === null
      ? `Pemeriksaan ${test.test_name} selesai diproses oleh LIS PA Simulator`
      : `${numericValue} ${test.unit ?? ''}`.trim();
    const now = new Date().toISOString();
    const codedTest = { coding: [{ system: LOINC, code: test.code, display: test.test_name }] };
    const subject = order ? { reference: `Patient/${order.patient_id}` } : undefined;
    const low = test.ref_low === null ? undefined : { value: test.ref_low, unit, system: UCUM, code: ucumCode };
    const high = test.ref_high === null ? undefined : { value: test.ref_high, unit, system: UCUM, code: ucumCode };
    const observation = {
      resourceType: 'Observation',
      id: 'result',
      status: 'preliminary',
      code: codedTest,
      subject,
      effectiveDateTime: now,
      valueString: numericValue === null ? resultValue : undefined,
      valueQuantity: numericValue === null || !ucumCode
        ? undefined
        : { value: numericValue, unit, system: UCUM, code: ucumCode },
      interpretation: numericValue === null ? undefined : [{
        coding: [{ system: INTERPRETATION, code: interpretationCodes[abnormalFlag], display: abnormalFlag.replace('_', ' ') }],
      }],
      referenceRange: numericValue !== null && (low || high) ? [{ low, high }] : undefined,
    } satisfies FHIRObservationSummary & {
      subject?: FHIRDiagnosticReport['subject'];
      effectiveDateTime: string;
      valueQuantity?: NonNullable<FHIRObservationSummary['valueQuantity']> & { code: string };
    };

    const reportKey = autoCommit
      ? createHash('sha256')
        .update(JSON.stringify([order?.id ?? orderId, test.code, resultValue, numericValue, ucumCode, abnormalFlag]))
        .digest('hex').slice(0, 56)
      : crypto.randomUUID();
    const diagnosticReport: Omit<FHIRDiagnosticReport, 'basedOn' | 'subject' | 'performer'> & {
      basedOn?: FHIRDiagnosticReport['basedOn'];
      subject?: FHIRDiagnosticReport['subject'];
      performer: { display: string }[];
    } = {
      resourceType: 'DiagnosticReport',
      id: `dr-sim-${reportKey}`,
      basedOn: orderId ? [{ reference: `ServiceRequest/${order ? serviceRequestId(order) : orderId}` }] : undefined,
      status: 'preliminary',
      category: [{
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
          code: anatomical ? 'PAT' : 'LAB',
          display: anatomical ? 'Pathology' : 'Laboratory',
        }],
      }],
      code: codedTest,
      subject,
      effectiveDateTime: now,
      issued: now,
      performer: [{ display: 'SIMRS Mock LIS Analyzer' }],
      result: [{ reference: `#${observation.id}` }],
      contained: [observation],
      conclusion: critical
        ? `CRITICAL VALUE DETECTED (${abnormalFlag.toUpperCase()}): ${resultValue}`
        : `Simulated result: ${resultValue}`,
    };
    const result = await processResult(access, {
      order_id: order?.id ?? orderId ?? '',
      fhir_diagnostic_report_id: diagnosticReport.id,
      result_value: resultValue,
      numeric_value: numericValue,
      abnormal_flag: abnormalFlag,
      synoptic_data: null,
      pathologist_notes: diagnosticReport.conclusion ?? null,
    }, 'preliminary', { simulate: true, commit: autoCommit });

    return NextResponse.json({
      ...result,
      simulated: true,
      loinc_code: test.code,
      result_value: resultValue,
      numeric_value: numericValue,
      abnormal_flag: abnormalFlag,
      is_critical: critical,
      diagnosticReport,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return lisErrorResponse(error);
  }
}
