export type Gender = 'male' | 'female';
export type PathologyType = 'clinical' | 'anatomical';
export type OrderPriority = 'routine' | 'urgent' | 'stat';
export type OrderStatus =
  | 'ordered'
  | 'specimen_collected'
  | 'in_progress'
  | 'preliminary'
  | 'final'
  | 'amended'
  | 'rejected';

export type SpecimenStatus = 'acceptable' | 'hemolyzed' | 'insufficient' | 'rejected';

export type AbnormalFlag =
  | 'normal'
  | 'low'
  | 'high'
  | 'critical_low'
  | 'critical_high';

export type UserRole =
  | 'Admin SIMRS'
  | 'Dokter Pengirim'
  | 'Analis Lab / ATLM'
  | 'Dokter Spesialis Patologi'
  | 'IT RS / Interoperabilitas';

export interface Patient {
  id: string;
  mrn: string;
  full_name: string;
  birth_date: string;
  gender: Gender;
  blood_type: string | null;
  created_at: string;
}

export interface LoincTest {
  code: string;
  test_name: string;
  pathology_type: PathologyType;
  specimen_name: string;
  snomed_specimen_code: string;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
  critical_low: number | null;
  critical_high: number | null;
}

export interface LabOrder {
  id: string;
  order_number: string;
  fhir_service_request_id: string | null;
  patient_id: string;
  doctor_name: string;
  loinc_code: string;
  clinical_notes: string | null;
  priority: OrderPriority;
  status: OrderStatus;
  created_at: string;
  patient?: Patient;
  loinc_test?: LoincTest;
}

export interface Specimen {
  id: string;
  barcode: string;
  order_id: string;
  snomed_code: string;
  status: SpecimenStatus;
  rejection_reason: string | null;
  collected_at: string | null;
  received_at: string | null;
  handled_by: string | null;
}

export interface SynopticPathologyData {
  histologic_type?: string;
  nottingham_grade?: string;
  tumor_size_cm?: number;
  margins?: string;
  lymph_node_status?: string;
  ptnm_stage?: string;
  ihc_panel_recommended?: string[];
  bethesda_category?: string;
  slide_image_data_url?: string;
  slide_caption?: string;
  [key: string]: unknown;
}

export interface LabResult {
  id: string;
  order_id: string;
  fhir_diagnostic_report_id: string | null;
  result_value: string;
  numeric_value: number | null;
  abnormal_flag: AbnormalFlag;
  synoptic_data: SynopticPathologyData | null;
  pathologist_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  version: number;
}

export interface AuditLog {
  id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

// ============================================================================
// STANDAR INTEROPERABILITAS HL7 FHIR R4
// ============================================================================

export interface FHIRCoding {
  system: string;
  code: string;
  display: string;
}

export interface FHIRCodeableConcept {
  coding: FHIRCoding[];
  text?: string;
}

export interface FHIRReference {
  reference: string;
  display?: string;
}

export interface FHIRServiceRequest {
  resourceType: 'ServiceRequest';
  id: string;
  identifier: Array<{
    system: string;
    value: string;
  }>;
  status: 'draft' | 'active' | 'on-hold' | 'revoked' | 'completed' | 'entered-in-error';
  intent: 'order';
  category: FHIRCodeableConcept[];
  priority: OrderPriority;
  code: FHIRCodeableConcept;
  subject: FHIRReference;
  authoredOn: string;
  requester: FHIRReference;
  specimen?: FHIRReference[];
  note?: Array<{ text: string }>;
}

export interface FHIRObservationSummary {
  resourceType: 'Observation';
  id: string;
  status: 'preliminary' | 'final' | 'amended';
  code: FHIRCodeableConcept;
  valueQuantity?: {
    value: number;
    unit: string;
    system: 'http://unitsofmeasure.org';
  };
  valueString?: string;
  interpretation?: FHIRCodeableConcept[];
  referenceRange?: Array<{
    low?: { value: number; unit: string };
    high?: { value: number; unit: string };
    text?: string;
  }>;
}

export interface FHIRDiagnosticReport {
  resourceType: 'DiagnosticReport';
  id: string;
  basedOn: FHIRReference[];
  status: 'registered' | 'partial' | 'preliminary' | 'final' | 'amended' | 'cancelled';
  category: FHIRCodeableConcept[];
  code: FHIRCodeableConcept;
  subject: FHIRReference;
  effectiveDateTime: string;
  issued: string;
  performer?: FHIRReference[];
  specimen?: FHIRReference[];
  result?: FHIRReference[];
  contained?: FHIRObservationSummary[];
  conclusion?: string;
  conclusionCode?: FHIRCodeableConcept[];
}
