import type { OrderStatus, Specimen } from '@/types/simrs';

export function isEligibleSpecimen(
  specimen: Pick<Specimen, 'status' | 'snomed_code'>,
  expectedCode: string | undefined,
) {
  return specimen.status === 'acceptable' && (!expectedCode || specimen.snomed_code === expectedCode);
}

export function isSignedOrder(status: OrderStatus) {
  return status === 'final' || status === 'amended';
}
