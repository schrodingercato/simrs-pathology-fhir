import type { LabOrder, OrderPriority, OrderStatus } from '@/types/simrs';

export const TAT_TARGET_MINUTES: Record<OrderPriority, number> = {
  stat: 60,
  urgent: 120,
  routine: 240,
};

export type TatState = 'completed' | 'on_track' | 'warning' | 'overdue';

export interface TatEvaluation {
  elapsedMinutes: number;
  targetMinutes: number;
  elapsedLabel: string;
  targetLabel: string;
  state: TatState;
  stateLabel: string;
}

export function formatMinutesShort(minutes: number): string {
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

/**
 * Mengevaluasi Turnaround Time (TAT) sesuai standar SLA laboratorium klinis
 * (STAT <= 60 mnt, Urgent <= 120 mnt, Routine <= 240 mnt).
 */
export function evaluateTatStatus(
  createdAt: string,
  priority: OrderPriority,
  status: OrderStatus,
  referenceNowMs?: number
): TatEvaluation {
  const targetMinutes = TAT_TARGET_MINUTES[priority] ?? 240;
  const createdMs = new Date(createdAt).getTime();
  const nowMs = referenceNowMs ?? Date.now();
  const elapsedMinutes = Number.isNaN(createdMs)
    ? 0
    : Math.max(0, Math.round((nowMs - createdMs) / 60000));

  const targetLabel = formatMinutesShort(targetMinutes);
  const elapsedLabel = formatMinutesShort(elapsedMinutes);

  if (status === 'final' || status === 'amended' || status === 'rejected') {
    return {
      elapsedMinutes,
      targetMinutes,
      elapsedLabel,
      targetLabel,
      state: 'completed',
      stateLabel: 'Selesai',
    };
  }

  if (elapsedMinutes > targetMinutes) {
    return {
      elapsedMinutes,
      targetMinutes,
      elapsedLabel,
      targetLabel,
      state: 'overdue',
      stateLabel: 'Melewati SLA',
    };
  }

  if (elapsedMinutes >= Math.round(targetMinutes * 0.75)) {
    return {
      elapsedMinutes,
      targetMinutes,
      elapsedLabel,
      targetLabel,
      state: 'warning',
      stateLabel: 'Mendekati SLA',
    };
  }

  return {
    elapsedMinutes,
    targetMinutes,
    elapsedLabel,
    targetLabel,
    state: 'on_track',
    stateLabel: 'Sesuai SLA',
  };
}

/**
 * Membangun payload HL7 FHIR R4 ServiceRequest sesuai profil SATUSEHAT Kemenkes RI.
 */
export function buildSatusehatServiceRequest(
  order: LabOrder,
  organizationId = '10000004'
) {
  const ihsPatient = `P${order.patient?.mrn?.replace(/\D/g, '') || '00000001'}`;
  const isAnatomical = order.loinc_test?.pathology_type === 'anatomical';

  return {
    resourceType: 'ServiceRequest',
    meta: {
      profile: [
        'https://fhir.kemkes.go.id/r4/StructureDefinition/ServiceRequest',
      ],
    },
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/servicerequest/${organizationId}`,
        value: order.order_number,
      },
    ],
    status:
      order.status === 'final' || order.status === 'amended'
        ? 'completed'
        : order.status === 'rejected'
          ? 'revoked'
          : 'active',
    intent: 'original-order',
    priority: order.priority,
    category: [
      {
        coding: [
          {
            system: 'http://snomed.info/sct',
            code: isAnatomical ? '394595002' : '108252007',
            display: isAnatomical
              ? 'Anatomic pathology'
              : 'Laboratory procedure',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: order.loinc_code,
          display: order.loinc_test?.test_name ?? order.loinc_code,
        },
      ],
      text: order.loinc_test?.test_name ?? order.loinc_code,
    },
    subject: {
      reference: `Patient/${ihsPatient}`,
      display: order.patient?.full_name ?? 'Pasien Terdaftar',
    },
    occurrenceDateTime: order.created_at,
    authoredOn: order.created_at,
    requester: {
      reference: 'Practitioner/N10000001',
      display: order.doctor_name,
    },
    performer: [
      {
        reference: `Organization/${organizationId}`,
        display: 'Instalasi Patologi RS',
      },
    ],
    note: order.clinical_notes ? [{ text: order.clinical_notes }] : undefined,
  };
}
