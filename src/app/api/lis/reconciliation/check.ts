import type { LabOrder, LabResult } from '@/types/simrs';

export type ResultSummary = Pick<LabResult, 'id' | 'fhir_diagnostic_report_id' | 'version' | 'verified_by' | 'verified_at'>;
export type OrderSummary = Pick<LabOrder, 'id' | 'status'> & { lab_results: ResultSummary[] };
export const maxResultRows = 100;

export function reconcileOrder(order: OrderSummary) {
  const results = order.lab_results;
  const closed = order.status === 'final' || order.status === 'amended';

  if (results.length > maxResultRows) return ['result_history_limit_exceeded'];
  if (!results.length) {
    return closed || order.status === 'preliminary' ? ['missing_result'] : [];
  }
  if (results.some(({ version }) => !Number.isSafeInteger(version) || version < 1)) return ['invalid_result_version'];

  // A stable FHIR report identifier establishes lineage. A null identifier establishes none.
  const latestByReport = new Map<string, ResultSummary[]>();
  for (const result of results) {
    const reportId = result.fhir_diagnostic_report_id?.trim();
    const key = reportId ? `report:${reportId}` : `row:${result.id}`;
    const latest = latestByReport.get(key);
    if (!latest || result.version > latest[0].version) {
      latestByReport.set(key, [result]);
    } else if (result.version === latest[0].version) {
      latest.push(result);
    }
  }
  const groups = [...latestByReport.values()];
  if (groups.some((group) => group.length > 1)) return ['duplicate_active_results'];
  const candidates = groups.flat();
  if (candidates.length > 1) {
    return [order.status !== 'amended' && candidates.every((item) => item.version === candidates[0].version)
      ? 'duplicate_active_results'
      : 'ambiguous_result_lineage'];
  }

  const [active] = candidates;
  const hasVerifier = Boolean(active.verified_by?.trim());
  const hasTimestamp = Boolean(active.verified_at);
  const verified = hasVerifier && Number.isFinite(Date.parse(active.verified_at ?? ''));
  const hasVerificationData = hasVerifier || hasTimestamp;
  if (!verified && (closed || hasVerificationData)) return ['incomplete_verification'];
  if (!closed && verified) return ['verified_result_on_unfinalized_order'];
  return [];
}
