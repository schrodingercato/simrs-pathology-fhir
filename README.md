# SIMRS Modul Patologi (Patologi Klinik & Patologi Anatomi)

Sistem Informasi Manajemen Rumah Sakit (SIMRS) Modul Patologi berstandar internasional yang mengimplementasikan **HL7 FHIR R4**, **Integrasi Live SATUSEHAT Kemenkes RI (`HTTP 201 Created`)**, **LOINC**, **SNOMED CT**, pemantauan **Turnaround Time (TAT/SLA)**, protokol **Critical Value Read-Back (KARS/JCI)**, **Upload Foto Preparat Histopatologi**, dan **Audit Trail** penuh.

- **Live Web (Vercel):** https://simrs-pathology-fhir.vercel.app/
- **Tech Stack:** Next.js 16 (App Router) + TypeScript + Tailwind CSS + Three.js + Supabase PostgreSQL

---

## Fitur Utama & Standar Klinis

1. **Halaman Awal Interaktif 3D & Dual-Mode Ruang Kerja:**
   - **3D Daylight Clinical Studio Scrollytelling:** Visualisasi 3D Rumah Sakit -> *zoom-in* ke Laboratorium Patologi (Analis Lab, Mikroskop H&E, Rak Tabung Spesimen, LIS Analyzer).
   - **Mode Simulasi (Demo Siap Pakai):** Langsung mengakses data klinis contoh (pasien, order PK/PA, spesimen, *Critical Value*, dan laporan sinoptik).
   - **Mode Praktik (Mulai dari 0 di Supabase):** Registrasi & login akun praktisi (`practitioner_accounts`), registrasi pasien baru dari 0 (`workspace_owner` terisolasi), pembuatan order CPOE, kirim ke SATUSEHAT, dan tombol **Reset ke 0** tanpa mengganggu data Mode Simulasi.

2. **5 Peran Klinis & Operasional (*Role-Based Workspace*):**
   - **Admin SIMRS:** Host alur sistem, pendaftaran pasien, dan pemantauan ringkasan operasional.
   - **Dokter Pengirim (`/dokter`):** Permintaan pemeriksaan CPOE berbasis LOINC, paket order, kartu identitas pasien, riwayat hasil + *Delta Check* & grafik tren, salin ringkasan ke CPPT, dan cetak laporan PDF + stempel resmi + QR verifikasi.
   - **Analis Lab / ATLM (`/lab`):** Validasi barcode spesimen SNOMED CT (terima/tolak jika lisis/kurang), cetak stiker **Barcode 1D**, simulasi alat LIS analyzer, serta **Upload Foto Preparat Patologi Anatomi** (otomatis terkompresi dan tersimpan di `synoptic_data` JSONB).
   - **Dokter Spesialis Patologi (`/lab` & `/`):** Otorisasi *Sign-Off Final* (terkunci bagi peran lain), pemantauan **TAT / SLA**, dan protokol **Critical Value Read-Back (KARS/JCI)**.
   - **IT RS / Interoperabilitas (`/`):** Inspektor payload **HL7 FHIR R4 / SATUSEHAT**, pengiriman *live* ke Sandbox Kemenkes RI, dan pemantauan **Audit Trail**.

3. **Integrasi Live SATUSEHAT Kemenkes RI (`/api/satusehat`):**
   - Mengirimkan rantai resmi FHIR R4 secara otomatis: **`Location` -> `Encounter` -> `ServiceRequest` -> `Observation`** dengan hasil **`HTTP 201 Created`** yang langsung tercatat pada Dashboard **Monitoring Integrasi SATUSEHAT** (`Log transaksi FHIR`).
   - Dilengkapi *fallback* Mode Simulator bila kredensial Sandbox tidak diisi.

---

## Arsitektur Alur Data (3 Fase Patologi & SATUSEHAT)

```mermaid
flowchart LR
  P["Pasien Datang"] --> D["Portal Dokter (/dokter): CPOE LOINC"]
  D -->|POST /api/orders| O["Supabase: lab_orders"]
  O --> L["Workbench Lab (/lab): Pre-Analitik & Analitik"]
  L -->|POST /api/orders/specimens| S["Supabase: specimens (SNOMED CT)"]
  L -->|POST /api/lis/simulate & PA Upload| R["Supabase: lab_results & synoptic_data JSONB"]
  R -->|Sign-Off & Read-Back| A["Supabase: audit_logs"]
  O -->|POST /api/satusehat| SS["SATUSEHAT Kemenkes RI (Encounter -> ServiceRequest -> Observation)"]
```

---

## Pembagian Tim, Branching & Role Demo Estafet (5 Orang)

### A. Kontribusi Pembangunan Awal (Tahap 1 — Sudah Di-merge ke `main`)

| Peran Awal | Akun GitHub | Branch Tahap 1 | Folder Eksklusif |
| :--- | :--- | :--- | :--- |
| **Lead (Ica)** | `schrodingercato` | `main` | Fondasi, Layout, Dashboard, Mode Praktik, SATUSEHAT Bridge |
| **Anggota 1 (Kezia)** | `destakezia` | `feat/anggota-1-portal-dokter` | `src/app/dokter/` |
| **Anggota 2 (Nasywa)** | `nasywabiil2330-boop` | `feat/anggota-2-workbench-lab` | `src/app/lab/` |
| **Anggota 3 (Fidellyne)** | `gyanareea` | `feat/anggota-3-api-orders-specimens` | `src/app/api/orders/` |
| **Anggota 4 (Anin)** | `anindraa` | `feat/anggota-4-lis-fhir-bridge` | `src/app/api/lis/` |

### B. Pembagian Role Demo Estafet & Branch Eksplorasi Tahap 2

| Urutan Demo | Nama | Role Demo | Branch Baru (Dari `main` Terbaru) | Fokus Area Eksplorasi |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Ica** | **Admin SIMRS** *(Host Pembuka)* | `main` | Halaman Awal 3D, Mode Praktik (dari 0), & Review Merge PR |
| **2** | **Fidellyne** | **Dokter Pengirim** *(DPJP)* | `feat/demo-fidellyne-dokter` | `src/app/dokter/` (CPOE, Riwayat, Delta Check, CPPT, PDF) |
| **3** | **Anin** | **Analis Lab / ATLM** | `feat/demo-anin-analis` | `src/app/lab/components/SpecimenTab.tsx`, `ResultEntryTab.tsx`, `src/app/api/lis/` |
| **4** | **Nasywa** | **Dokter Spesialis Patologi** | `feat/demo-nasywa-patolog` | `src/app/lab/components/SignOffTab.tsx` (Sign-Off Final, TAT, Read-Back) |
| **5** | **Kezia** | **IT RS / Interoperabilitas** | `feat/demo-kezia-it-satusehat` | `src/app/api/satusehat/` & `src/app/api/audit/` (FHIR R4, SATUSEHAT, Audit Trail) |

> Panduan pengembangan, aturan AI anti-konflik, dan alur Pull Request + Preview Vercel tersedia di [`TEAM_PROMPTS.md`](./TEAM_PROMPTS.md) dan [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md).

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

### Setup Database Supabase
1. Jalankan [`supabase/schema.sql`](./supabase/schema.sql) di **Supabase SQL Editor** untuk membuat 6 tabel utama beserta *seed data* Mode Simulasi.
2. Jalankan [`supabase/practice_schema.sql`](./supabase/practice_schema.sql) untuk mengaktifkan **Mode Praktik (Mulai dari 0)** (`practitioner_accounts` & isolasi `workspace_owner`).

### Variabel Lingkungan (`.env.local`)
- `NEXT_PUBLIC_SUPABASE_URL` — Project URL Supabase
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Publishable / Anon key Supabase
- *(Opsional untuk Live SATUSEHAT)* `SATUSEHAT_CLIENT_ID`, `SATUSEHAT_CLIENT_SECRET`, `SATUSEHAT_ORGANIZATION_ID`

---

## Atribusi Aset Gambar Open-Source

- `public/images/login-lab.jpg`: Centers for Disease Control and Prevention (CDC) via Unsplash / Wikimedia Commons (`Cdc-wDxFn_dBEC0-unsplash.jpg`, **Public Domain**).
- `public/images/histopathology-breast.jpg`: Wikimedia Commons (`Histopathology_of_invasive_ductal_carcinoma,_intermediate_magnification.jpg`, **CC0 1.0 Public Domain**).
