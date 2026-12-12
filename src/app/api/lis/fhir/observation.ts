import type { SynopticPathologyData } from '@/types/simrs';
import { asObject, asObjects, asText, LisError, LOINC, validateQuantity } from '../shared';

const fhirId = /^[A-Za-z0-9.-]{1,64}$/;
const synopticSystem = 'urn:simrs:pathology:synoptic-field';
const observationStatuses = ['registered', 'preliminary', 'final', 'amended', 'corrected'];
const textFields = new Set([
  'histologic_type', 'nottingham_grade', 'margins', 'lymph_node_status', 'ptnm_stage', 'bethesda_category',
]);

type Resource = Record<string, unknown>;

export function rejectModifiers(item: Resource) {
  if (item.modifierExtension !== undefined) {
    throw new LisError(422, 'modifierExtension tidak didukung oleh profil LIS.');
  }
}

export function readReferences(value: unknown, resourceType: 'ServiceRequest' | 'Patient') {
  if (value === undefined) return [];
  const pattern = new RegExp(`^(?:https?://[^/]+(?:/[^/?#]+)*/)?${resourceType}/([A-Za-z0-9.-]{1,64})(?:/_history/[^/?#]+)?$`);
  const references = readArray(value);
  return references.map((item) => {
    const match = asText(item.reference)?.match(pattern);
    if (!match) throw new LisError(422, `Referensi ${resourceType} tidak didukung.`);
    return match[1];
  });
}

function readArray(value: unknown): Resource[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.length || asObjects(value).length !== value.length) {
    throw new LisError(400, 'Elemen FHIR berulang harus berisi objek.');
  }
  return asObjects(value);
}

export function loincCodes(concept: unknown) {
  return asObjects(asObject(concept)?.coding).flatMap(({ system, code }) =>
    system === LOINC && typeof code === 'string' && /^\d+-\d$/.test(code) ? [code] : []
  );
}

function observationSources(body: Resource, report: Resource) {
  const contained = readArray(report.contained).filter((item) => item.resourceType === 'Observation');
  const external = readArray(body.observations);
  const links = readArray(report.result);
  const byReference = new Map<string, Resource>();
  for (const [items, prefix] of [[contained, '#'], [external, 'Observation/']] as const) {
    for (const item of items) {
      const id = asText(item.id);
      if (item.resourceType !== 'Observation' || !id || !fhirId.test(id) || byReference.has(prefix + id)) {
        throw new LisError(400, 'ID Observation hilang, tidak valid, atau duplikat.');
      }
      byReference.set(prefix + id, item);
    }
  }

  if (!links.length) {
    // Workbench builds one contained Observation but omits DiagnosticReport.result.
    if (!external.length && contained.length === 1) return contained;
    if (!contained.length && !external.length) return [];
    throw new LisError(422, 'Sertakan DiagnosticReport.result untuk memilih Observation.');
  }
  const references = new Set(links.map(({ reference }) => asText(reference)));
  return [...references].map((reference) => {
    const item = reference && byReference.get(reference);
    if (!item) throw new LisError(422, 'Observation yang dirujuk harus disertakan dalam payload.');
    return item;
  });
}

function codedText(value: unknown) {
  const concept = asObject(value);
  return asText(concept?.text) ?? asObjects(concept?.coding)
    .map((item) => asText(item.display) ?? asText(item.code))
    .find((text) => text !== undefined);
}

function expandObservation(observation: Resource, patientId: string) {
  rejectModifiers(observation);
  if (!observationStatuses.includes(asText(observation.status) ?? '') || asObject(observation.code) === undefined) {
    throw new LisError(422, 'Observation membutuhkan status hasil dan code.');
  }
  if (observation.subject !== undefined && readReferences([observation.subject], 'Patient')[0] !== patientId) {
    throw new LisError(409, 'Pasien Observation tidak cocok dengan DiagnosticReport.');
  }
  return [observation, ...readArray(observation.component).map((component) => {
    rejectModifiers(component);
    if (asObject(component.code) === undefined) throw new LisError(422, 'Observation.component membutuhkan code.');
    return component;
  })];
}

function readSynoptic(body: Resource, elements: Resource[]): SynopticPathologyData | null {
  const supplied = body.synoptic_data;
  const synoptic: SynopticPathologyData = { ...asObject(supplied) };
  if (supplied != null && !asObject(supplied)) throw new LisError(400, 'synoptic_data harus berupa objek JSON.');
  for (const item of elements) {
    const coding = asObjects(asObject(item.code)?.coding).find(({ system }) => system === synopticSystem);
    if (!coding) continue;
    const key = asText(coding.code);
    if (!key) throw new LisError(422, 'Kode komponen sinoptik wajib diisi.');
    const value = asText(item.valueString) ?? codedText(item.valueCodeableConcept);
    if (key === 'tumor_size_cm') {
      const quantity = asObject(item.valueQuantity);
      if (!quantity) throw new LisError(422, 'Ukuran tumor membutuhkan Quantity UCUM cm.');
      const size = validateQuantity(quantity, 'cm');
      if (size < 0 || (synoptic.tumor_size_cm !== undefined && synoptic.tumor_size_cm !== size)) {
        throw new LisError(422, 'Ukuran tumor tidak valid atau bertentangan dengan data sinoptik.');
      }
      synoptic.tumor_size_cm = size;
    } else if (key === 'ihc_panel_recommended' && value) {
      if (synoptic.ihc_panel_recommended !== undefined && !Array.isArray(synoptic.ihc_panel_recommended)) {
        throw new LisError(400, 'Panel IHC harus berupa array.');
      }
      synoptic.ihc_panel_recommended = [...new Set([...(synoptic.ihc_panel_recommended ?? []), value])];
    } else if (textFields.has(key) && value) {
      if (synoptic[key] !== undefined && synoptic[key] !== value) {
        throw new LisError(422, 'Komponen Observation bertentangan dengan data sinoptik.');
      }
      synoptic[key] = value;
    } else {
      throw new LisError(422, 'Kode atau nilai komponen sinoptik tidak didukung.');
    }
  }
  for (const key of textFields) {
    if (synoptic[key] !== undefined && !asText(synoptic[key])) {
      throw new LisError(400, 'Nilai teks sinoptik tidak valid.');
    }
  }
  if (synoptic.tumor_size_cm !== undefined &&
    (!Number.isFinite(synoptic.tumor_size_cm) || synoptic.tumor_size_cm < 0)) {
    throw new LisError(400, 'Ukuran tumor harus berupa angka nonnegatif.');
  }
  if (synoptic.ihc_panel_recommended !== undefined &&
    (!Array.isArray(synoptic.ihc_panel_recommended) || !synoptic.ihc_panel_recommended.every(asText))) {
    throw new LisError(400, 'Panel IHC harus berupa array teks.');
  }
  return Object.keys(synoptic).length ? synoptic : null;
}

export function mapObservation(body: Resource, report: Resource, patientId: string, loinc: string, anatomical: boolean) {
  const observations = observationSources(body, report);
  const elements = observations.flatMap((item) => expandObservation(item, patientId));
  const valued = elements.filter((item) => Object.keys(item).some((key) => /^value[A-Z]/.test(key)));
  const primary = valued.filter((item) => loincCodes(item.code).includes(loinc));
  if (primary.length > 1) throw new LisError(422, 'Terdapat lebih dari satu hasil untuk kode LOINC order.');
  const item = primary[0];
  if (valued.some((value) => value !== item && (!anatomical ||
    !asObjects(asObject(value.code)?.coding).some(({ system }) => system === synopticSystem)))) {
    throw new LisError(422, 'Laporan memuat hasil tambahan yang belum dipetakan.');
  }
  const synoptic = anatomical ? readSynoptic(body, elements) : null;
  if (!anatomical && body.synoptic_data != null) throw new LisError(422, 'Data sinoptik hanya untuk Patologi Anatomi.');
  if (elements.length && !item && !synoptic) {
    throw new LisError(422, 'Observation tidak memiliki hasil yang cocok dengan kode LOINC order.');
  }
  const quantity = asObject(item?.valueQuantity);
  const text = asText(item?.valueString) ?? codedText(item?.valueCodeableConcept);
  if (item && (Object.keys(item).filter((key) => /^value[A-Z]/.test(key)).length !== 1 || (!quantity && !text))) {
    throw new LisError(422, 'Jenis nilai Observation tidak didukung.');
  }
  if (quantity && anatomical) throw new LisError(422, 'Nilai numerik PA harus berupa komponen sinoptik.');
  return { quantity, text, synoptic };
}
