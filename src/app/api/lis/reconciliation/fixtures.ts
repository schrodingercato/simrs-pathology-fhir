import type { OrderSummary, ResultSummary } from './check';

const verified = { verified_by: 'Patolog Demo', verified_at: '2026-01-01T08:00:00Z' };
const pending = { verified_by: null, verified_at: null };

function result(number: number, reportId: string, version: number, signed = false): ResultSummary {
  return {
    id: `44444444-4444-4444-8444-4444444444${String(number).padStart(2, '0')}`,
    fhir_diagnostic_report_id: reportId,
    version,
    ...(signed ? verified : pending),
  };
}

export const reconciliationFixtures: OrderSummary[] = [
  { id: '22222222-2222-4222-8222-222222222291', status: 'ordered', lab_results: [] },
  { id: '22222222-2222-4222-8222-222222222292', status: 'final', lab_results: [] },
  { id: '22222222-2222-4222-8222-222222222293', status: 'preliminary', lab_results: [
    result(91, 'demo-a', 1), result(92, 'demo-b', 1),
  ] },
  { id: '22222222-2222-4222-8222-222222222294', status: 'in_progress', lab_results: [result(93, 'demo-c', 1, true)] },
  { id: '22222222-2222-4222-8222-222222222295', status: 'amended', lab_results: [
    result(94, 'demo-d', 1), result(95, 'demo-d', 2, true),
  ] },
  { id: '22222222-2222-4222-8222-222222222296', status: 'final', lab_results: [result(96, 'demo-e', 1)] },
];
