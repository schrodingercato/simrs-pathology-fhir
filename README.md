# SIMRS Modul Patologi (Patologi Klinik & Patologi Anatomi)

Sistem Informasi Manajemen Rumah Sakit (SIMRS) Modul Patologi berstandar internasional yang mengimplementasikan **HL7 FHIR R4**, **SATUSEHAT Kemenkes RI**, **LOINC**, **SNOMED CT**, pemantauan **Turnaround Time (TAT/SLA)**, protokol **Critical Value Read-Back (KARS/JCI)**, dan **Audit Trail** penuh.

- **Live Preview (Vercel):** https://simrs-pathology-fhir.vercel.app/
- **Tech Stack:** Next.js (App Router) + TypeScript + Tailwind CSS + Supabase PostgreSQL

---

## Fitur Utama & Standar Klinis

1. **Akses Berbasis Peran (*Role-Based Clinical Workspace*):**
   - **Dokter Pengirim:** Permintaan pemeriksaan CPOE berbasis LOINC, konteks pasien aktif, riwayat hasil, serta cetak laporan PDF dengan QR verifikasi.
   - **Analis Lab / ATLM:** Penerimaan & validasi kualitas spesimen SNOMED CT, generator stiker **Barcode 1D** tabung spesimen, dan pencatatan hasil laboratorium.
   - **Dokter Spesialis Patologi:** Evaluasi laporan **Patologi Klinik** & laporan **Sinoptik Patologi Anatomi** (JSONB) beserta pratinjau slide histopatologi H&E, serta otorisasi *Sign-Off Final*.
2. **Protokol Keselamatan Pasien (KARS/JCI):**
   - **Critical Value Read-Back:** Peringatan nilai kritis prioritas tinggi disertai pencatatan penerima laporan DPJP & konfirmasi *read-back* yang tersimpan otomatis ke `audit_logs`.
   - **Turnaround Time (TAT) & SLA Monitor:** Target SLA otomatis berdasarkan prioritas (`STAT <= 60 mnt`, `Urgent <= 120 mnt`, `Routine <= 240 mnt`).
3. **Interoperabilitas HL7 FHIR R4 & SATUSEHAT Kemenkes RI:**
   - Pemetaan order CPOE ke `FHIR ServiceRequest` (`https://fhir.kemkes.go.id/r4/StructureDefinition/ServiceRequest`) dan hasil lab ke `FHIR DiagnosticReport`.
   - Endpoint **Dual-Mode SATUSEHAT Bridge** (`/api/satusehat`): otomatis menggunakan *Live Sandbox Kemenkes RI* apabila `SATUSEHAT_CLIENT_ID` & `SATUSEHAT_CLIENT_SECRET` terisi, atau berjalan aman dalam *Mode Simulator* saat demo.

---

## Arsitektur Alur Data (SIMRS <-> LIS <-> SATUSEHAT)

```mermaid
flowchart LR
  D["Portal Dokter (/dokter)"] -->|POST /api/orders| O["Supabase: lab_orders"]
  O --> L["Workbench Lab (/lab)"]
  L -->|POST /api/orders/specimens| S["Supabase: specimens (SNOMED CT)"]
  O -->|GET /api/lis/fhir| F["HL7 FHIR R4 ServiceRequest"]
  F -->|POST /api/lis/simulate| R["Supabase: lab_results & DiagnosticReport"]
  O -->|POST /api/satusehat| SS["SATUSEHAT Kemenkes RI (Sandbox / Simulator)"]
  R -->|Read-Back & Sign-Off| A["Supabase: audit_logs"]
```

---

## Struktur Tim & Branching (Anti-Conflict untuk 5 Orang)

| Peran | Branch GitHub | Folder Eksklusif |
| :--- | :--- | :--- |
| **Lead Architect** | `main` | `supabase/schema.sql`, `src/types/simrs.ts`, `src/lib/*`, `src/components/*`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/api/audit/`, `src/app/api/satusehat/` |
| **Anggota 1** | `feat/anggota-1-portal-dokter` | `src/app/dokter/` |
| **Anggota 2** | `feat/anggota-2-workbench-lab` | `src/app/lab/` |
| **Anggota 3** | `feat/anggota-3-api-orders-specimens` | `src/app/api/orders/` |
| **Anggota 4** | `feat/anggota-4-lis-fhir-bridge` | `src/app/api/lis/` |

> Panduan lengkap setup lokal, aturan *GitHub Contributor*, dan kartu prompt AI siap pakai tersedia di [`TEAM_PROMPTS.md`](./TEAM_PROMPTS.md) dan [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md).

---

## Instalasi & Menjalankan Secara Lokal

```bash
git clone https://github.com/schrodingercato/simrs-pathology-fhir.git
cd simrs-pathology-fhir
cp .env.example .env.local
npm install
npm run dev
```

Buka `http://localhost:3000`.

### Variabel Lingkungan (`.env.local`)
- `NEXT_PUBLIC_SUPABASE_URL` — Project URL Supabase Anda
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Publishable / Anon key Supabase Anda
- *(Opsional)* `SATUSEHAT_CLIENT_ID`, `SATUSEHAT_CLIENT_SECRET`, `SATUSEHAT_ORGANIZATION_ID` — Kredensial Sandbox SATUSEHAT Kemenkes RI

Jalankan [`supabase/schema.sql`](./supabase/schema.sql) pada **Supabase SQL Editor** untuk membuat seluruh 6 tabel beserta *seed data* pasien, katalog LOINC/SNOMED CT, order, spesimen, hasil lab, dan audit log.

---

## Atribusi Aset Gambar Open-Source

- `public/images/login-lab.jpg`: Centers for Disease Control and Prevention (CDC) via Unsplash / Wikimedia Commons (`Cdc-wDxFn_dBEC0-unsplash.jpg`, **Public Domain**).
- `public/images/histopathology-breast.jpg`: Wikimedia Commons (`Histopathology_of_invasive_ductal_carcinoma,_intermediate_magnification.jpg`, **CC0 1.0 Public Domain**).
