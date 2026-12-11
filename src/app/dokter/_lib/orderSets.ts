import type { LoincTest, OrderPriority } from '@/types/simrs';

/**
 * Paket order (order set) klinis yang sering dipakai dokter pengirim.
 * Satu paket berisi beberapa kode LOINC yang dikirim sebagai order terpisah
 * (satu FHIR ServiceRequest per pemeriksaan).
 */
export interface OrderSet {
  id: string;
  name: string;
  description: string;
  loincCodes: string[];
  suggestedPriority: OrderPriority;
  defaultNotes: string;
}

export const ORDER_SETS: OrderSet[] = [
  {
    id: 'chest-pain',
    name: 'Paket Nyeri Dada (SKA)',
    description: 'Evaluasi sindrom koroner akut di IGD.',
    loincCodes: ['10839-9', '718-7', '6690-2'],
    suggestedPriority: 'stat',
    defaultNotes: 'Nyeri dada tipikal, suspek sindrom koroner akut.',
  },
  {
    id: 'diabetes-control',
    name: 'Paket Kontrol Diabetes',
    description: 'Pemantauan glikemik dan fungsi ginjal pasien DM.',
    loincCodes: ['4548-4', '2160-0'],
    suggestedPriority: 'routine',
    defaultNotes: 'Kontrol rutin DM tipe 2, evaluasi HbA1c dan fungsi ginjal.',
  },
  {
    id: 'pre-op',
    name: 'Paket Pra-Operasi',
    description: 'Skrining laboratorium dasar sebelum tindakan bedah.',
    loincCodes: ['718-7', '6690-2', '2160-0'],
    suggestedPriority: 'urgent',
    defaultNotes: 'Pemeriksaan pra-operasi elektif.',
  },
  {
    id: 'infection',
    name: 'Paket Suspek Infeksi',
    description: 'Evaluasi awal demam dan suspek infeksi bakterial.',
    loincCodes: ['6690-2', '718-7'],
    suggestedPriority: 'urgent',
    defaultNotes: 'Demam > 3 hari, suspek infeksi bakterial.',
  },
];

/** Mencocokkan kode LOINC paket dengan katalog yang tersedia. */
export function resolveOrderSetTests(set: OrderSet, catalog: LoincTest[]): LoincTest[] {
  return set.loincCodes
    .map((code) => catalog.find((t) => t.code === code))
    .filter((t): t is LoincTest => Boolean(t));
}
