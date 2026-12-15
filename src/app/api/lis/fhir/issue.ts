import { NextResponse } from 'next/server';
import { LisError } from '../shared';

export class FhirIssue extends LisError {
  constructor(status: number, message: string, readonly expression: string, readonly code?: string) {
    super(status, message);
  }
}

export function atField(error: unknown, expression: string): never {
  if (error instanceof LisError && !(error instanceof FhirIssue)) {
    throw new FhirIssue(error.status, error.message, expression);
  }
  throw error;
}

export const fhirHeaders = { 'Content-Type': 'application/fhir+json', 'Cache-Control': 'no-store' };

const issueCodes: Record<number, string> = {
  400: 'structure', 401: 'login', 403: 'forbidden', 404: 'not-found',
  409: 'conflict', 422: 'value', 503: 'transient',
};

export function outcomeError(error: unknown, fallback: string) {
  const status = error instanceof LisError ? error.status : 500;
  return NextResponse.json({
    resourceType: 'OperationOutcome',
    issue: [{
      severity: 'error',
      code: (error instanceof FhirIssue ? error.code : undefined) ?? issueCodes[status] ?? 'exception',
      diagnostics: status < 500 && error instanceof LisError ? error.message : fallback,
      expression: error instanceof FhirIssue ? [error.expression] : undefined,
    }],
  }, {
    status,
    headers: status === 401 ? { ...fhirHeaders, 'WWW-Authenticate': 'Bearer' } : fhirHeaders,
  });
}
