import type {
  LabOrder,
  LabResult,
  LoincTest,
  OrderPriority,
  Patient,
  Specimen,
} from '@/types/simrs';

/** Sumber data yang sedang dipakai Portal Dokter. */
export type DataSource = 'supabase' | 'mock-fallback';

/** Filter jenis patologi pada katalog LOINC & riwayat hasil. */
export type PathologyFilter = 'all' | 'clinical' | 'anatomical';

/** Tab utama Portal Dokter Pengirim. */
export type DokterTab = 'order' | 'history' | 'print';

/**
 * Order lab yang sudah digabung dengan hasil (lab_results) dan spesimen
 * sehingga mudah ditampilkan pada riwayat maupun laporan cetak.
 */
export interface OrderRecord extends LabOrder {
  result: LabResult | null;
  specimen: Specimen | null;
  /** true bila order dibuat pada sesi ini saat berjalan di mode demo. */
  isLocal?: boolean;
}

/** Ringkasan order yang baru berhasil dikirim (untuk notifikasi sukses). */
export interface CreatedOrderInfo {
  orderNumber: string;
  fhirServiceRequestId: string;
  patientName: string;
  patientMrn: string;
  testName: string;
  loincCode: string;
  priority: OrderPriority;
  source: DataSource;
  createdAt: string;
  /** Nama spesimen & kode SNOMED CT untuk label tabung. */
  specimenName?: string;
  snomedCode?: string;
}

/** Draf form CPOE sebelum dikirim ke `POST /api/orders`. */
export interface OrderDraft {
  patient: Patient | null;
  test: LoincTest | null;
  priority: OrderPriority;
  clinicalNotes: string;
  diagnosisCode: string;
}

/** Bundel seluruh data yang dibutuhkan Portal Dokter. */
export interface DokterDataBundle {
  patients: Patient[];
  catalog: LoincTest[];
  orders: OrderRecord[];
  source: DataSource;
}
