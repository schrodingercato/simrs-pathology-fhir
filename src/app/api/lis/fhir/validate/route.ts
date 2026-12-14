import { NextResponse } from 'next/server';
import { authorizeLis } from '../../auth';
import { LisError, readBody } from '../../shared';
import { atField, FhirIssue } from '../issue';
import { validateReport } from '../validate';

const issueCodes: Record<number, string> = {
  400: 'structure', 401: 'login', 403: 'forbidden', 404: 'not-found',
  409: 'conflict', 422: 'value', 503: 'transient',
};

export async function POST(request: Request) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/fhir+json', 'Cache-Control': 'no-store',
  };
  try {
    const access = await authorizeLis(request);
    const body = await readBody(request).catch((error: unknown) => atField(error, 'DiagnosticReport'));
    await validateReport(access, body);
    return NextResponse.json({
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'information', code: 'informational', diagnostics: 'Payload lolos pre-validation LIS.' }],
    }, { headers });
  } catch (error) {
    const status = error instanceof LisError ? error.status : 500;
    if (status === 401) headers['WWW-Authenticate'] = 'Bearer';
    return NextResponse.json({
      resourceType: 'OperationOutcome',
      issue: [{
        severity: 'error',
        code: (error instanceof FhirIssue ? error.code : undefined) ?? issueCodes[status] ?? 'exception',
        diagnostics: status < 500 && error instanceof LisError ? error.message : 'Validasi LIS tidak dapat diselesaikan.',
        expression: error instanceof FhirIssue ? [error.expression] : undefined,
      }],
    }, { status, headers });
  }
}
