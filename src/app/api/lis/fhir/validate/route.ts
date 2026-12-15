import { NextResponse } from 'next/server';
import { authorizeLis } from '../../auth';
import { readBody } from '../../shared';
import { atField, fhirHeaders, outcomeError } from '../issue';
import { validateReport } from '../validate';

export async function POST(request: Request) {
  try {
    const access = await authorizeLis(request);
    const body = await readBody(request).catch((error: unknown) => atField(error, 'DiagnosticReport'));
    await validateReport(access, body);
    return NextResponse.json({
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'information', code: 'informational', diagnostics: 'Payload lolos pre-validation LIS.' }],
    }, { headers: fhirHeaders });
  } catch (error) {
    return outcomeError(error, 'Validasi LIS tidak dapat diselesaikan.');
  }
}
