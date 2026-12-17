import { asObject, LisError, type OrderWithSpecimens } from './shared';
import { isEligibleSpecimen, isSignedOrder } from './eligibility-client';

export function assertAnalyticEligibility(
  order: OrderWithSpecimens,
  action: 'preliminary' | 'final' | 'amended',
  demoReceipt?: unknown,
) {
  if (action === 'preliminary' && isSignedOrder(order.status)) {
    throw new LisError(409, 'Hasil sudah disahkan. Gunakan alur revisi oleh patolog.');
  }

  const receipt = asObject(demoReceipt);
  const expectedCode = order.loinc_test?.snomed_specimen_code;
  // Orders demo is stateless. This receipt only represents local synthetic data.
  const collectedInDemo = order.status === 'ordered' && receipt?.order_id === order.id &&
    receipt.status === 'acceptable' && Boolean(expectedCode) && receipt.snomed_code === expectedCode;
  if (order.status === 'rejected' || (order.status === 'ordered' && !collectedInDemo)) {
    throw new LisError(409, 'Order belum memiliki penerimaan spesimen yang layak.');
  }

  if (!isSignedOrder(order.status) && !collectedInDemo && !order.specimens.some((item) => isEligibleSpecimen(item, expectedCode))) {
    throw new LisError(409, 'Analitik memerlukan spesimen layak dengan kode SNOMED CT yang sesuai.');
  }
}

