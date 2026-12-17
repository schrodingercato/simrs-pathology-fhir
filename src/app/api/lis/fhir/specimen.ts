import { asObject, asObjects, asText, type OrderWithSpecimens } from '../shared';
import { FhirIssue } from './issue';
import { readReferences, rejectModifiers } from './observation';
import { isEligibleSpecimen } from '../eligibility-client';

export function validateSpecimens(
  report: Record<string, unknown>,
  order: OrderWithSpecimens | undefined,
  patientId: string,
  root: string,
) {
  const references = (value: unknown, path: string) => {
    if (value === undefined) return [];
    const items = asObjects(value);
    if (!Array.isArray(value) || !items.length || items.length !== value.length) {
      throw new FhirIssue(400, 'specimen harus berupa array Reference.', path);
    }
    return items;
  };
  const checkReference = (entry: Record<string, unknown>, path: string) => {
    const reference = asText(entry.reference);
    const contained = reference?.startsWith('#')
      ? asObjects(report.contained).find((item) => item.resourceType === 'Specimen' && `#${item.id}` === reference)
      : undefined;
    const id = reference?.startsWith('#') ? contained?.id : readReferences([entry], 'Specimen', path)[0];
    const specimen = order?.specimens.find((item) => item.id === id);
    if (!specimen) throw new FhirIssue(409, 'Spesimen tidak terdaftar pada order.', `${path}.reference`);
    if (!isEligibleSpecimen(specimen, order?.loinc_test?.snomed_specimen_code)) {
      throw new FhirIssue(409, 'Spesimen rujukan tidak layak untuk analitik.', `${path}.reference`);
    }
    if (!contained) return;

    const containedPath = `${root}.contained[${(report.contained as unknown[]).indexOf(contained)}]`;
    rejectModifiers(contained, containedPath);
    if (contained.subject !== undefined &&
      readReferences([contained.subject], 'Patient', `${containedPath}.subject`)[0] !== patientId) {
      throw new FhirIssue(409, 'Pasien spesimen tidak cocok dengan order.', `${containedPath}.subject`);
    }
    if (contained.type !== undefined) {
      const codes = asObjects(asObject(contained.type)?.coding)
        .filter((coding) => coding.system === 'http://snomed.info/sct');
      if (!codes.length || codes.some(({ code }) => code !== specimen.snomed_code)) {
        throw new FhirIssue(422, 'Kode SNOMED CT spesimen tidak cocok dengan data order.', `${containedPath}.type.coding`);
      }
    }
  };
  references(report.specimen, `${root}.specimen`)
    .forEach((entry, index) => checkReference(entry, `${root}.specimen[${index}]`));
  return checkReference;
}
