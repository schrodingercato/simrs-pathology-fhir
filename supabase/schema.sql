-- ============================================================================
-- SIMRS MODUL PATOLOGI (PATOLOGI KLINIK & PATOLOGI ANATOMI)
-- Standar Internasional: HL7 FHIR R4, LOINC, SNOMED CT, & Audit Trail
-- Target: Supabase PostgreSQL
-- ============================================================================

-- Ekstensi UUID (biasanya sudah aktif di Supabase)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABEL UTAMA
-- ----------------------------------------------------------------------------

-- Tabel Pasien
CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mrn VARCHAR(32) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  birth_date DATE NOT NULL,
  gender VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
  blood_type VARCHAR(5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Katalog Pemeriksaan Standar LOINC & SNOMED CT Spesimen
CREATE TABLE IF NOT EXISTS loinc_catalog (
  code VARCHAR(20) PRIMARY KEY,
  test_name VARCHAR(200) NOT NULL,
  pathology_type VARCHAR(20) NOT NULL CHECK (pathology_type IN ('clinical', 'anatomical')),
  specimen_name VARCHAR(120) NOT NULL,
  snomed_specimen_code VARCHAR(30) NOT NULL,
  unit VARCHAR(40),
  ref_low NUMERIC,
  ref_high NUMERIC,
  critical_low NUMERIC,
  critical_high NUMERIC
);

-- Order Pemeriksaan Lab / Patologi (CPOE -> HL7 FHIR ServiceRequest)
CREATE TABLE IF NOT EXISTS lab_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(40) UNIQUE NOT NULL,
  fhir_service_request_id VARCHAR(80),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_name VARCHAR(150) NOT NULL,
  loinc_code VARCHAR(20) NOT NULL REFERENCES loinc_catalog(code),
  clinical_notes TEXT,
  priority VARCHAR(16) NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine', 'urgent', 'stat')),
  status VARCHAR(30) NOT NULL DEFAULT 'ordered' CHECK (
    status IN (
      'ordered',
      'specimen_collected',
      'in_progress',
      'preliminary',
      'final',
      'amended',
      'rejected'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pelacakan Spesimen & Barcode (Pre-Analitik SNOMED CT)
CREATE TABLE IF NOT EXISTS specimens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode VARCHAR(50) UNIQUE NOT NULL,
  order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
  snomed_code VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'acceptable' CHECK (
    status IN ('acceptable', 'hemolyzed', 'insufficient', 'rejected')
  ),
  rejection_reason TEXT,
  collected_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  handled_by VARCHAR(150)
);

-- Hasil Pemeriksaan Patologi (Analitik & Pasca-Analitik -> HL7 FHIR DiagnosticReport)
CREATE TABLE IF NOT EXISTS lab_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
  fhir_diagnostic_report_id VARCHAR(80),
  result_value TEXT NOT NULL,
  numeric_value NUMERIC,
  abnormal_flag VARCHAR(20) NOT NULL DEFAULT 'normal' CHECK (
    abnormal_flag IN ('normal', 'low', 'high', 'critical_low', 'critical_high')
  ),
  synoptic_data JSONB,
  pathologist_notes TEXT,
  verified_by VARCHAR(150),
  verified_at TIMESTAMPTZ,
  version INT NOT NULL DEFAULT 1
);

-- Audit Trail (Kepatuhan Klinis & Keamanan Data)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(60) NOT NULL,
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(60) NOT NULL,
  resource_id VARCHAR(100) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks Performa Query
CREATE INDEX IF NOT EXISTS idx_lab_orders_patient_id ON lab_orders(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_orders_status ON lab_orders(status);
CREATE INDEX IF NOT EXISTS idx_lab_orders_created_at ON lab_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_specimens_order_id ON specimens(order_id);
CREATE INDEX IF NOT EXISTS idx_lab_results_order_id ON lab_results(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (RLS) - NONAKTIF UNTUK PROTOTIPE TIM
-- ----------------------------------------------------------------------------
ALTER TABLE patients DISABLE ROW LEVEL SECURITY;
ALTER TABLE loinc_catalog DISABLE ROW LEVEL SECURITY;
ALTER TABLE lab_orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE specimens DISABLE ROW LEVEL SECURITY;
ALTER TABLE lab_results DISABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;

-- Hak akses untuk role anon & authenticated (prototipe tim)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. SEED DATA OTOMATIS
-- ----------------------------------------------------------------------------

-- 5 Data Pasien Dummy Indonesia
INSERT INTO patients (id, mrn, full_name, birth_date, gender, blood_type) VALUES
  ('11111111-1111-4111-8111-111111111101', 'RM-2026-001', 'Budi Santoso', '1972-05-14', 'male', 'O+'),
  ('11111111-1111-4111-8111-111111111102', 'RM-2026-002', 'Siti Aminah Wijaya', '1984-11-23', 'female', 'A+'),
  ('11111111-1111-4111-8111-111111111103', 'RM-2026-003', 'Hendra Kusuma', '1965-02-09', 'male', 'B+'),
  ('11111111-1111-4111-8111-111111111104', 'RM-2026-004', 'Dewi Lestari Putri', '1991-08-30', 'female', 'AB+'),
  ('11111111-1111-4111-8111-111111111105', 'RM-2026-005', 'Rudi Hartono Pratama', '1979-03-19', 'male', 'O-')
ON CONFLICT (mrn) DO NOTHING;

-- 8 Katalog Pemeriksaan Standar LOINC + SNOMED CT (5 Patologi Klinik, 3 Patologi Anatomi)
INSERT INTO loinc_catalog (
  code, test_name, pathology_type, specimen_name, snomed_specimen_code,
  unit, ref_low, ref_high, critical_low, critical_high
) VALUES
  ('718-7', 'Hemoglobin [Mass/volume] in Blood', 'clinical', 'Whole Blood EDTA', '119297000', 'g/dL', 12.0, 16.5, 7.0, 20.0),
  ('4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', 'clinical', 'Whole Blood EDTA', '119297000', '%', 4.0, 5.6, 3.0, 14.0),
  ('10839-9', 'Troponin I.cardiac [Mass/volume] in Serum or Plasma', 'clinical', 'Serum (Tabung SST)', '119364003', 'ng/mL', 0.0, 0.04, NULL, 0.40),
  ('6690-2', 'Leukocytes [#/volume] in Blood by Automated count', 'clinical', 'Whole Blood EDTA', '119297000', '10^3/uL', 4.0, 11.0, 1.5, 30.0),
  ('2160-0', 'Creatinine [Mass/volume] in Serum or Plasma', 'clinical', 'Serum (Tabung SST)', '119364003', 'mg/dL', 0.6, 1.3, 0.2, 5.0),
  ('22637-3', 'Biopsi Jaringan Payudara (Histopatologi)', 'anatomical', 'Jaringan Biopsi Fiksasi Formalin 10%', '122575003', 'Skor / Grade', NULL, NULL, NULL, NULL),
  ('10524-7', 'Sitologi Pap Smear (Serviks)', 'anatomical', 'Apusan Serviks (Liquid-Based Cytology)', '119393003', 'Kategori Bethesda', NULL, NULL, NULL, NULL),
  ('34574-4', 'Laporan Sinoptik Reseksi Tumor Kolorektal', 'anatomical', 'Jaringan Reseksi Kolon', '122575003', 'Staging pTNM', NULL, NULL, NULL, NULL)
ON CONFLICT (code) DO NOTHING;

-- 3 Contoh Lab Orders (status: ordered, in_progress, final)
INSERT INTO lab_orders (
  id, order_number, fhir_service_request_id, patient_id, doctor_name,
  loinc_code, clinical_notes, priority, status, created_at
) VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    'ORD-PAT-2026-0001',
    'sr-fhir-2026-0001',
    '11111111-1111-4111-8111-111111111101',
    'dr. Aditya Pratama, Sp.JP',
    '10839-9',
    'Nyeri dada tipikal menjalar ke lengan kiri sejak 2 jam SMRS, suspek NSTEMI.',
    'stat',
    'final',
    NOW() - INTERVAL '4 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'ORD-PAT-2026-0002',
    'sr-fhir-2026-0002',
    '11111111-1111-4111-8111-111111111102',
    'dr. Ratna Sari, Sp.B(K)Onk',
    '22637-3',
    'Massa kuadran lateral atas mammae sinistra ukuran 2.5 cm, core needle biopsy.',
    'urgent',
    'in_progress',
    NOW() - INTERVAL '2 hours'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    'ORD-PAT-2026-0003',
    'sr-fhir-2026-0003',
    '11111111-1111-4111-8111-111111111103',
    'dr. Gunawan Wibisono, Sp.PD',
    '718-7',
    'Kontrol anemia kronik dan evaluasi pasca transfusi PRC 2 kolf.',
    'routine',
    'ordered',
    NOW() - INTERVAL '35 minutes'
  )
ON CONFLICT (order_number) DO NOTHING;

-- Sampel Spesimen untuk Order yang sudah diproses
INSERT INTO specimens (
  id, barcode, order_id, snomed_code, status, rejection_reason,
  collected_at, received_at, handled_by
) VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    'SPEC-2026-0001',
    '22222222-2222-4222-8222-222222222201',
    '119364003',
    'acceptable',
    NULL,
    NOW() - INTERVAL '3 hours 50 minutes',
    NOW() - INTERVAL '3 hours 40 minutes',
    'Rina Marlina, A.Md.AK (ATLM)'
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    'SPEC-2026-0002',
    '22222222-2222-4222-8222-222222222202',
    '122575003',
    'acceptable',
    NULL,
    NOW() - INTERVAL '1 hour 45 minutes',
    NOW() - INTERVAL '1 hour 20 minutes',
    'Bagus Setiawan, A.Md.AK (ATLM)'
  )
ON CONFLICT (barcode) DO NOTHING;

-- Sampel Hasil Lab (termasuk Critical Value pada Troponin I dan Draft Synoptic PA)
INSERT INTO lab_results (
  id, order_id, fhir_diagnostic_report_id, result_value, numeric_value,
  abnormal_flag, synoptic_data, pathologist_notes, verified_by, verified_at, version
) VALUES
  (
    '44444444-4444-4444-8444-444444444401',
    '22222222-2222-4222-8222-222222222201',
    'dr-fhir-2026-0001',
    '1.85 ng/mL',
    1.85,
    'critical_high',
    NULL,
    'NILAI KRITIS: Peningkatan signifikan Troponin I. Telah dilaporkan via telepon ke dr. Aditya Pratama, Sp.JP (IGD) pukul 15:42 WIB.',
    'dr. Maya Indriani, Sp.PK',
    NOW() - INTERVAL '3 hours',
    1
  ),
  (
    '44444444-4444-4444-8444-444444444402',
    '22222222-2222-4222-8222-222222222202',
    'dr-fhir-2026-0002',
    'Invasive Ductal Carcinoma, Grade 2 (Preliminary)',
    NULL,
    'high',
    '{
      "histologic_type": "Invasive Carcinoma of No Special Type (NST)",
      "nottingham_grade": "Grade 2 (Score 6/9)",
      "tumor_size_cm": 2.4,
      "margins": "Belum dapat dinilai penuh (core biopsy)",
      "ihc_panel_recommended": ["ER", "PR", "HER2", "Ki-67"]
    }'::jsonb,
    'Sedang menunggu konfirmasi pulasan Imunohistokimia (IHK) ER/PR/HER2.',
    NULL,
    NULL,
    1
  )
ON CONFLICT (id) DO NOTHING;

-- Sampel Audit Trail Awal
INSERT INTO audit_logs (id, actor_name, actor_role, action, resource_type, resource_id, metadata, created_at) VALUES
  (
    '55555555-5555-4555-8555-555555555501',
    'dr. Aditya Pratama, Sp.JP',
    'Dokter Pengirim',
    'CREATE_LAB_ORDER',
    'lab_orders',
    'ORD-PAT-2026-0001',
    '{"loinc": "10839-9", "priority": "stat", "fhir_resource": "ServiceRequest"}'::jsonb,
    NOW() - INTERVAL '4 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    'Rina Marlina, A.Md.AK',
    'Analis Lab / ATLM',
    'VERIFY_SPECIMEN',
    'specimens',
    'SPEC-2026-0001',
    '{"snomed_code": "119364003", "status": "acceptable"}'::jsonb,
    NOW() - INTERVAL '3 hours 40 minutes'
  ),
  (
    '55555555-5555-4555-8555-555555555503',
    'dr. Maya Indriani, Sp.PK',
    'Dokter Spesialis Patologi',
    'FINALIZE_DIAGNOSTIC_REPORT',
    'lab_results',
    'dr-fhir-2026-0001',
    '{"abnormal_flag": "critical_high", "numeric_value": 1.85, "critical_notified": true}'::jsonb,
    NOW() - INTERVAL '3 hours'
  )
ON CONFLICT (id) DO NOTHING;
