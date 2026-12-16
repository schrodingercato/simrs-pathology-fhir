import type {
  FHIRServiceRequest,
  LoincTest,
  OrderPriority,
  Patient,
} from '@/types/simrs';

/**
 * Membangun pratinjau resource HL7 FHIR R4 `ServiceRequest` dari draf
 * order CPOE sebelum dikirim, agar dokter dapat melihat struktur data
 * interoperabilitas (LOINC, SNOMED CT, prioritas, requester).
 */
export function buildDraftServiceRequest(params: {
  patient: Patient;
  test: LoincTest;
  priority: OrderPriority;
  doctorName: string;
  clinicalNotes: string;
  diagnosisCode?: string;
  orderNumber?: string;
  serviceRequestId?: string;
  authoredOn?: string;
}): FHIRServiceRequest {
  const isAnatomical = params.test.pathology_type === 'anatomical';
  const notes: Array<{ text: string }> = [];
  if (params.clinicalNotes.trim()) notes.push({ text: params.clinicalNotes.trim() });
  if (params.diagnosisCode?.trim()) {
    notes.push({ text: `Diagnosis kerja (ICD-10): ${params.diagnosisCode.trim()}` });
  }

  return {
    resourceType: 'ServiceRequest',
    id: params.serviceRequestId ?? 'draft',
    identifier: [
      {
        system: 'urn:simrs-patologi:order-number',
        value: params.orderNumber ?? '(dibuat otomatis oleh server)',
      },
    ],
    status: params.serviceRequestId ? 'active' : 'draft',
    intent: 'order',
    category: [
      {
        coding: [
          {
            system: 'http://snomed.info/sct',
            code: isAnatomical ? '394595002' : '108252007',
            display: isAnatomical ? 'Anatomic pathology' : 'Laboratory procedure',
          },
        ],
      },
    ],
    priority: params.priority,
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: params.test.code,
          display: params.test.test_name,
        },
      ],
      text: params.test.test_name,
    },
    subject: {
      reference: `Patient/${params.patient.id}`,
      display: `${params.patient.full_name} (${params.patient.mrn})`,
    },
    authoredOn: params.authoredOn ?? new Date().toISOString(),
    requester: {
      reference: 'Practitioner/dokter-pengirim',
      display: params.doctorName,
    },
    specimen: [
      {
        reference: `Specimen/snomed-${params.test.snomed_specimen_code}`,
        display: params.test.specimen_name,
      },
    ],
    note: notes.length ? notes : undefined,
  };
}
