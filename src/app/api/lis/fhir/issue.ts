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
