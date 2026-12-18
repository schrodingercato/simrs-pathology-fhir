import type { SynopticPathologyData } from '@/types/simrs';
import { asObject, asObjects, asText, LisError, LOINC, validateQuantity } from '../shared';
import { atField, FhirIssue } from './issue';

const fhirId = /^[A-Za-z0-9.-]{1,64}$/;
export const synopticSystem = 'urn:simrs:pathology:synoptic-field';
const observationStatuses = ['registered', 'preliminary', 'final', 'amended', 'corrected'];
export const textFields = new Set([
  'histologic_type', 'nottingham_grade', 'margins', 'lymph_node_status', 'ptnm_stage', 'bethesda_category',
]);

type Resource = Record<string, unknown>;

export function rejectModifiers(item: Resource, path: string) {
  if (item.modifierExtension !== undefined) {
    throw new FhirIssue(422, 'modifierExtension tidak didukung oleh profil LIS.', `${path}.modifierExtension`);
  }
}

export function readReferences(value: unknown, resourceType: 'ServiceRequest' | 'Patient' | 'Specimen', path: string) {
  if (value === undefined) return [];
  const pattern = new RegExp(`^(?:https?://[^/]+(?:/[^/?#]+)*/)?${resourceType}/([A-Za-z0-9.-]{1,64})(?:/_history/[^/?#]+)?$`);
  const references = readArray(value, path);
  return references.map((item) => {
    const match = asText(item.reference)?.match(pattern);
    if (!match) throw new FhirIssue(422, `Referensi ${resourceType} tidak didukung.`, path);
    return match[1];
  });
}

function readArray(value: unknown, path: string): Resource[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.length || asObjects(value).length !== value.length) {
    throw new FhirIssue(400, 'Elemen FHIR berulang harus berisi objek.', path);
  }
  return asObjects(value);
}

export function loincCodes(concept: unknown) {
  return asObjects(asObject(concept)?.coding).flatMap(({ system, code }) =>
    system === LOINC && typeof code === 'string' && /^\d+-\d$/.test(code) ? [code] : []
  );
}

function observationSources(body: Resource, report: Resource, root: string) {
  const contained = readArray(report.contained, `${root}.contained`).filter((item) => item.resourceType === 'Observation');
  const external = readArray(body.observations, 'observations');
  const links = readArray(report.result, `${root}.result`);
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

function expandObservation(observation: Resource, patientId: string, path: string) {
  rejectModifiers(observation, path);
  if (!observationStatuses.includes(asText(observation.status) ?? '')) {
    throw new FhirIssue(422, 'Status Observation tidak valid.', `${path}.status`, observation.status === undefined ? 'required' : 'value');
  }
  if (!codedText(observation.code)) {
    throw new FhirIssue(422, 'Observation membutuhkan code.', `${path}.code`, 'required');
  }
  if (observation.subject !== undefined && readReferences([observation.subject], 'Patient', `${path}.subject`)[0] !== patientId) {
    throw new FhirIssue(409, 'Pasien Observation tidak cocok dengan DiagnosticReport.', `${path}.subject`);
  }
  return [observation, ...readArray(observation.component, `${path}.component`).map((component, index) => {
    const componentPath = `${path}.component[${index}]`;
    rejectModifiers(component, componentPath);
    if (!codedText(component.code)) throw new FhirIssue(422, 'Observation.component membutuhkan code.', `${componentPath}.code`, 'required');
    return component;
  })];
}

function readSynoptic(body: Resource, elements: Resource[], paths: Map<Resource, string>): SynopticPathologyData | null {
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
      const size = (() => {
        try {
          return validateQuantity(quantity, 'cm');
        } catch (error) {
          atField(error, `${paths.get(item)}.valueQuantity`);
        }
      })();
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
  if (synoptic.slide_caption !== undefined && !asText(synoptic.slide_caption)) {
    throw new LisError(422, 'Keterangan preparat harus berupa teks.');
  }
  if (synoptic.slide_image_data_url !== undefined && (typeof synoptic.slide_image_data_url !== 'string' ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(synoptic.slide_image_data_url))) {
    throw new LisError(422, 'Foto preparat harus berupa data gambar JPEG, PNG, atau WebP.');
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

export function mapObservation(
  body: Resource, report: Resource, patientId: string, loinc: string, anatomical: boolean, root: string,
  checkSpecimen: (reference: Resource, path: string) => void,
) {
  const observations = observationSources(body, report, root);
  const paths = new Map<Resource, string>();
  const elements = observations.flatMap((item) => {
    const containedIndex = asObjects(report.contained).indexOf(item);
    const path = containedIndex >= 0 ? `${root}.contained[${containedIndex}]` : `observations[${asObjects(body.observations).indexOf(item)}]`;
    if (item.specimen !== undefined) {
      const reference = asObject(item.specimen);
      if (!reference) throw new FhirIssue(400, 'Observation.specimen harus berupa Reference.', `${path}.specimen`);
      checkSpecimen(reference, `${path}.specimen`);
    }
    const expanded = expandObservation(item, patientId, path);
    expanded.forEach((element, index) => paths.set(element, index ? `${path}.component[${index - 1}]` : path));
    return expanded;
  });
  const valued = elements.filter((item) => Object.keys(item).some((key) => /^value[A-Z]/.test(key)));
  const primary = valued.filter((item) => loincCodes(item.code).includes(loinc));
  if (primary.length > 1) throw new LisError(422, 'Terdapat lebih dari satu hasil untuk kode LOINC order.');
  const item = primary[0];
  if (valued.some((value) => value !== item && (!anatomical ||
    !asObjects(asObject(value.code)?.coding).some(({ system }) => system === synopticSystem)))) {
    throw new LisError(422, 'Laporan memuat hasil tambahan yang belum dipetakan.');
  }
  const synoptic = anatomical ? readSynoptic(body, elements, paths) : null;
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
  return { quantity, quantityPath: item ? `${paths.get(item)}.valueQuantity` : `${root}.result`, text, synoptic };
}
