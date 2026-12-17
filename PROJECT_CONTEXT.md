# PROJECT_CONTEXT.md — SIMRS Modul Patologi (PK & PA) Berstandar Internasional

Dokumen ini adalah **Sumber Kebenaran Tunggal (Single Source of Truth)** untuk seluruh tim (5 orang) dan AI Coding Assistant (Cursor, Claude Code, Antigravity, GitHub Copilot) dalam mengembangkan proyek **`simrs-pathology-fhir`**.

---

## 1. Arsitektur Sistem & Alur Integrasi (SIMRS <-> LIS HL7 FHIR R4)

Proyek ini menggunakan **Next.js App Router + TypeScript + Tailwind CSS + Supabase PostgreSQL** dengan standar interoperabilitas kesehatan internasional:
- **HL7 FHIR R4**: `ServiceRequest` (permintaan lab dari CPOE Dokter) dan `DiagnosticReport` (laporan hasil terstruktur dari LIS/Patolog).
- **LOINC**: Standarisasi kode jenis pemeriksaan Patologi Klinik & Patologi Anatomi (`loinc_catalog.code`).
- **SNOMED CT**: Standarisasi kode spesimen biologis (`specimens.snomed_code`) dan kategori diagnostik.
- **Audit Trail**: Setiap transaksi klinis (`CREATE_LAB_ORDER`, `RECEIVE_SPECIMEN`, `REJECT_SPECIMEN`, `SIMULATE_ANALYZER_RUN`, `FINALIZE_DIAGNOSTIC_REPORT`, dll.) wajib dicatat ke tabel `audit_logs` via `recordAuditLog()`.

### Alur Data End-to-End
1. **CPOE Order (`src/app/dokter/` -> `POST /api/orders`)**:
   - Dokter pengirim memilih pasien (`patients`) dan pemeriksaan standar LOINC (`loinc_catalog`).
   - Sistem membuat baris di `lab_orders` (`status: 'ordered'`) dengan `fhir_service_request_id` dan mencatat audit log.
2. **Pre-Analitik Spesimen (`src/app/lab/` -> `POST /api/orders/specimens`)**:
   - Analis Lab / ATLM memindai barcode spesimen, memvalidasi kualitas spesimen dengan kode SNOMED CT (`acceptable`, `hemolyzed`, `insufficient`, `rejected`).
   - Status order berubah menjadi `specimen_collected` atau `rejected`.
3. **Analitik & LIS Bridge (`src/app/api/lis/fhir` & `src/app/api/lis/simulate`)**:
   - `GET /api/lis/fhir` mengonversi `lab_orders` menjadi bundle JSON **HL7 FHIR R4 `ServiceRequest`**.
   - `POST /api/lis/simulate` mensimulasikan alat lab (atau pemrosesan PA), mendeteksi nilai di luar rentang normal dan **Critical Value** (`critical_low` / `critical_high`), serta menghasilkan **`FHIRDiagnosticReport`**.
   - `POST /api/lis/fhir` menerima **`FHIRDiagnosticReport`**, menyimpan ke `lab_results`, dan memperbarui status order.
4. **Pasca-Analitik & Sign-Off (`src/app/lab/` -> `src/app/dokter/` -> `src/app/page.tsx`)**:
   - Dokter Spesialis Patologi memverifikasi hasil PK maupun laporan sinoptik PA (`synoptic_data` JSONB) menjadi `final`.
   - Critical value langsung muncul sebagai alert prioritas tinggi di Dashboard dan Portal Dokter.

---

## 2. Pembagian Zona Kerja Terisolasi (Anti-Conflict)

| Peran | Branch GitHub | Folder / File yang Dimiliki (EKSLUSIF) |
| :--- | :--- | :--- |
| **Lead Architect** | `main` | `supabase/*`, `src/types/simrs.ts`, `src/lib/*`, `src/components/*`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/api/audit/`, `src/app/api/auth/`, `src/app/api/practice/`, `src/app/api/satusehat/`, `public/images/*` |
| **Anggota 1 (Frontend Dokter)** | `feat/anggota-1-portal-dokter` | `src/app/dokter/` |
| **Anggota 2 (Frontend Lab/PA)** | `feat/anggota-2-workbench-lab` | `src/app/lab/` |
| **Anggota 3 (Backend Orders)** | `feat/anggota-3-api-orders-specimens` | `src/app/api/orders/` |
| **Anggota 4 (Backend LIS/FHIR)** | `feat/anggota-4-lis-fhir-bridge` | `src/app/api/lis/` |

---

## 3. Skema Database Supabase (`supabase/schema.sql`)

Seluruh tipe TypeScript yang cocok dengan tabel di bawah ini tersedia di **`src/types/simrs.ts`**.

### Tabel `patients`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `mrn` `VARCHAR(32) UNIQUE NOT NULL` (contoh: `RM-2026-001`)
- `full_name` `VARCHAR(150) NOT NULL`
- `birth_date` `DATE NOT NULL`
- `gender` `VARCHAR(10) NOT NULL` (`'male' | 'female'`)
- `blood_type` `VARCHAR(5)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### Tabel `loinc_catalog`
- `code` `VARCHAR(20) PRIMARY KEY` (kode LOINC, misal `718-7`, `10839-9`, `22637-3`)
- `test_name` `VARCHAR(200) NOT NULL`
- `pathology_type` `VARCHAR(20) NOT NULL` (`'clinical' | 'anatomical'`)
- `specimen_name` `VARCHAR(120) NOT NULL`
- `snomed_specimen_code` `VARCHAR(30) NOT NULL`
- `unit` `VARCHAR(40)`
- `ref_low` `NUMERIC`
- `ref_high` `NUMERIC`
- `critical_low` `NUMERIC`
- `critical_high` `NUMERIC`

### Tabel `lab_orders`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_number` `VARCHAR(40) UNIQUE NOT NULL`
- `fhir_service_request_id` `VARCHAR(80)`
- `patient_id` `UUID NOT NULL REFERENCES patients(id)`
- `doctor_name` `VARCHAR(150) NOT NULL`
- `loinc_code` `VARCHAR(20) NOT NULL REFERENCES loinc_catalog(code)`
- `clinical_notes` `TEXT`
- `priority` `VARCHAR(16) NOT NULL` (`'routine' | 'urgent' | 'stat'`)
- `status` `VARCHAR(30) NOT NULL` (`'ordered' | 'specimen_collected' | 'in_progress' | 'preliminary' | 'final' | 'amended' | 'rejected'`)
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### Tabel `specimens`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `barcode` `VARCHAR(50) UNIQUE NOT NULL`
- `order_id` `UUID NOT NULL REFERENCES lab_orders(id)`
- `snomed_code` `VARCHAR(30) NOT NULL`
- `status` `VARCHAR(20) NOT NULL` (`'acceptable' | 'hemolyzed' | 'insufficient' | 'rejected'`)
- `rejection_reason` `TEXT`
- `collected_at` `TIMESTAMPTZ`
- `received_at` `TIMESTAMPTZ`
- `handled_by` `VARCHAR(150)`

### Tabel `lab_results`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id` `UUID NOT NULL REFERENCES lab_orders(id)`
- `fhir_diagnostic_report_id` `VARCHAR(80)`
- `result_value` `TEXT NOT NULL`
- `numeric_value` `NUMERIC`
- `abnormal_flag` `VARCHAR(20) NOT NULL` (`'normal' | 'low' | 'high' | 'critical_low' | 'critical_high'`)
- `synoptic_data` `JSONB` (laporan terstruktur Patologi Anatomi)
- `pathologist_notes` `TEXT`
- `verified_by` `VARCHAR(150)`
- `verified_at` `TIMESTAMPTZ`
- `version` `INT NOT NULL DEFAULT 1`

### Tabel `audit_logs`
- `id` `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `actor_name` `VARCHAR(150) NOT NULL`
- `actor_role` `VARCHAR(60) NOT NULL`
- `action` `VARCHAR(80) NOT NULL`
- `resource_type` `VARCHAR(60) NOT NULL`
- `resource_id` `VARCHAR(100) NOT NULL`
- `metadata` `JSONB NOT NULL DEFAULT '{}'::jsonb`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`

---

## 4. Referensi Tipe & Helper Bersama

- Tipe data lengkap: `src/types/simrs.ts` (`Patient`, `LoincTest`, `LabOrder`, `Specimen`, `LabResult`, `AuditLog`, `FHIRServiceRequest`, `FHIRDiagnosticReport`, `SynopticPathologyData` termasuk `slide_image_data_url` & `slide_caption`, `UserRole` dengan 5 peran: `Admin SIMRS`, `Dokter Pengirim`, `Analis Lab / ATLM`, `Dokter Spesialis Patologi`, `IT RS / Interoperabilitas`).
- Supabase client & flag koneksi: `src/lib/supabase.ts` (`supabase`, `isSupabaseConfigured`).
- Helper Audit Log: `src/lib/audit.ts` (`recordAuditLog`) dan endpoint `POST /api/audit`.
- Helper Klinis & SATUSEHAT: `src/lib/clinical.ts` (`evaluateTatStatus`, `buildSatusehatServiceRequest`) dan endpoint `GET/POST /api/satusehat` (mengirim rantai live `Location -> Encounter -> ServiceRequest -> Observation`).
- Mode Praktik (Mulai dari 0): `supabase/practice_schema.sql`, `/api/auth/register`, `/api/auth/login`, `/api/practice/workspace`, `src/components/PracticeDashboard.tsx`.
- Komponen Visual Bersama: `src/components/SpecimenBarcode.tsx`, `src/components/ReportQrCode.tsx`, `src/components/HospitalStoryCanvas.tsx`, `src/components/HospitalStoryLanding.tsx`.
- Helper Role & Mode Client: `src/components/RoleProvider.tsx` (`useUserRole()`).
- Fallback Data (jika `.env.local` belum diisi): `src/lib/mock-data.ts`.

---

## 5. ATURAN MUTLAK UNTUK AI ASSISTANT

1. **Dilarang keras mengubah file di luar folder tugas masing-masing anggota.** Jika Anda membantu Anggota 1, hanya edit file di dalam `src/app/dokter/`. Jika Anggota 2, hanya `src/app/lab/`. Jika Anggota 3, hanya `src/app/api/orders/`. Jika Anggota 4, hanya `src/app/api/lis/`.
2. **Dilarang mengubah `supabase/schema.sql`, `src/types/simrs.ts`, `src/lib/supabase.ts`, `src/lib/audit.ts`, atau `src/components/Sidebar.tsx`.** File fondasi tersebut dikelola oleh Lead untuk mencegah *merge conflict*.
3. **Selalu gunakan tipe data dari `src/types/simrs.ts` dan panggil `recordAuditLog` dari `src/lib/audit.ts`** setiap kali terjadi perubahan data (`create`, `update`, `verify`, `reject`, `sign-off`).
4. **Pastikan fallback aman tetap terjaga** menggunakan `isSupabaseConfigured` dari `src/lib/supabase.ts` agar aplikasi tidak pernah crash bila dijalankan tanpa kredensial `.env.local`.
5. **Pertahankan gaya desain UI yang konsisten:** Token semantik WCAG 2.2 AA di `src/app/globals.css` (`--bg`, `--surface`, `--text`, `--text-muted`, `--line`, `--accent: #0F6E67`, `--danger: #B91C1C`), radius tegas `4px`/`6px`/`8px`, tipografi **Montserrat**, ikon dari `lucide-react`, tanpa *glassmorphism*, tanpa *gradient* dekoratif, tanpa `animate-pulse`, dan tanpa *middot* (`•`).
6. **Sebelum commit/push**, wajib jalankan `npm run build` dan pastikan 0 error TypeScript maupun ESLint.
