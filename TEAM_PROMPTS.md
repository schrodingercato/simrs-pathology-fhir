# TEAM_PROMPTS.md — Panduan Kerja Tim & Kartu Prompt AI Siap Pakai

Panduan cepat untuk 4 anggota tim agar dapat bekerja paralel di *branch* masing-masing tanpa *merge conflict*.

---

## A. Langkah Setup Awal (Untuk Semua Anggota Tim)

> **WAJIB AGAR TERCATAT SEBAGAI CONTRIBUTOR DI GITHUB:**
> Sebelum melakukan `git commit` pertama kali, pastikan email Git lokal Anda **sama persis** dengan email yang terdaftar di akun GitHub Anda:
> ```bash
> git config --global user.name "UsernameGitHubKamu"
> git config --global user.email "email-yang-terdaftar-di-github@contoh.com"
> ```
> Setelah pekerjaan selesai, wajib **Push ke branch sendiri -> buat Pull Request ke `main`** agar nama Anda otomatis muncul di daftar **Contributors** GitHub saat di-merge.

1. **Clone repositori & masuk ke folder proyek:**
   ```bash
   git clone https://github.com/schrodingercato/simrs-pathology-fhir.git
   cd simrs-pathology-fhir
   ```
2. **Pindah ke branch tugas masing-masing:**
   ```bash
   git fetch origin
   git checkout -b <NAMA_BRANCH_KAMU> origin/<NAMA_BRANCH_KAMU>
   ```
3. **Salin file environment & install dependensi:**
   ```bash
   cp .env.example .env.local
   # Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY dari Lead Tim (opsional: tanpa isi pun web tetap jalan dalam Mode Demo)
   npm install
   npm run dev
   ```
   Buka `http://localhost:3000`.
4. **Jika ingin menambah fitur lanjutan (Sinkronisasi dari `main` + Preview Vercel):**
   - Selalu tarik pembaruan terbaru `main` ke branch kamu sebelum mulai mengedit lagi:
     ```bash
     git fetch origin
     git checkout <NAMA_BRANCH_KAMU>
     git merge origin/main
     npm install
     ```
   - Lihat hasil perubahan secara langsung saat ngoding di `http://localhost:3000` (`npm run dev`).
   - Setelah fitur selesai & `npm run build` aman (0 error), **push ke branch sendiri (JANGAN push langsung ke `main`)**:
     ```bash
     npm run build
     git add .
     git commit -m "feat: implementasi modul <nama-modul>"
     git push origin <NAMA_BRANCH_KAMU>
     ```
   - Buka repositori di GitHub -> klik **Compare & pull request** ke branch `main`.
   - Di bagian bawah halaman PR akan otomatis muncul komentar dari bot **`vercel`** berisi link **`Preview`** untuk mengetes fitur barumu secara online sebelum Lead menekan **Merge pull request**.

---

## B. 4 Kartu Prompt Siap Copas (Paste ke AI Assistant Kamu)

### Kartu 1 — Anggota 1: Portal Dokter Pengirim
- **Branch GitHub:** `feat/anggota-1-portal-dokter`
- **Satu-satunya folder yang boleh diedit:** `src/app/dokter/`

```text
Baca file PROJECT_CONTEXT.md terlebih dahulu dan patuhi seluruh ATURAN MUTLAK di dalamnya.

Kamu bekerja di branch `feat/anggota-1-portal-dokter` dan HANYA boleh mengedit atau membuat file di dalam folder `src/app/dokter/`. Dilarang mengubah file di luar `src/app/dokter/`.

Tugasmu adalah mengembangkan `src/app/dokter/page.tsx` (beserta sub-komponen di dalam `src/app/dokter/` jika diperlukan) menjadi Portal Dokter Pengirim (CPOE Patologi) yang fungsional penuh:
1. Form Order CPOE Patologi:
   - Ambil daftar pasien (`patients`) dan katalog LOINC (`loinc_catalog`) langsung dari Supabase menggunakan `supabase` dari `src/lib/supabase.ts` (dengan fallback ke `src/lib/mock-data.ts` bila `isSupabaseConfigured` bernilai false).
   - Tampilkan filter Patologi Klinik vs Patologi Anatomi, kode LOINC, jenis spesimen, dan kode SNOMED CT.
   - Saat form disubmit, kirim payload ke `POST /api/orders` dengan nama dokter dari `useUserRole().identity.actorName`, tampilkan notifikasi sukses beserta nomor order & FHIR ServiceRequest ID.
2. Riwayat Hasil Lab Pasien:
   - Ambil data order & hasil lab pasien dari `GET /api/orders` dan tabel `lab_results` (atau fallback mock).
   - Tampilkan badge mencolok berwarna merah untuk hasil dengan `abnormal_flag` = `critical_low` / `critical_high`, serta tampilkan rincian `synoptic_data` (JSONB) untuk order Patologi Anatomi.
3. Cetak Laporan PDF:
   - Buat tampilan pratinjau laporan diagnostik resmi (kop rumah sakit, identitas pasien + MRN, LOINC, nilai rujukan, hasil/synoptic PA, catatan patolog, dan penandatangan) yang rapi saat dicetak via `window.print()`.

Gunakan tipe data dari `src/types/simrs.ts`, ikon dari `lucide-react`, dan pastikan `npm run build` sukses tanpa error.
```

---

### Kartu 2 — Anggota 2: Workbench Laboratorium & Patologi
- **Branch GitHub:** `feat/anggota-2-workbench-lab`
- **Satu-satunya folder yang boleh diedit:** `src/app/lab/`

```text
Baca file PROJECT_CONTEXT.md terlebih dahulu dan patuhi seluruh ATURAN MUTLAK di dalamnya.

Kamu bekerja di branch `feat/anggota-2-workbench-lab` dan HANYA boleh mengedit atau membuat file di dalam folder `src/app/lab/`. Dilarang mengubah file di luar `src/app/lab/`.

Tugasmu adalah mengembangkan `src/app/lab/page.tsx` (beserta sub-komponen di dalam `src/app/lab/` jika diperlukan) menjadi Workbench Laboratorium & Patologi yang fungsional penuh:
1. Tab Penerimaan & Validasi Barcode Spesimen (Pre-Analitik):
   - Tampilkan antrean order berstatus `ordered` dan `specimen_collected`.
   - Sediakan form scan/input barcode spesimen dan pilihan status (`acceptable`, `hemolyzed`, `insufficient`, `rejected`) beserta alasan penolakan wajib jika ditolak.
   - Kirim data ke `POST /api/orders/specimens` menggunakan identitas petugas dari `useUserRole().identity.actorName`.
2. Tab Input Hasil PK & Synoptic PA (Analitik):
   - Untuk Patologi Klinik (`pathology_type === 'clinical'`): input nilai numerik + tombol "Simulasikan Alat Analyzer" yang memanggil `POST /api/lis/simulate` dan otomatis mendeteksi flag (`normal`, `low`, `high`, `critical_low`, `critical_high`).
   - Untuk Patologi Anatomi (`pathology_type === 'anatomical'`): form terstruktur Synoptic Report (Histologic Type, Nottingham Grade, Tumor Size cm, Surgical Margins, pTNM Stage, IHC Panel) yang disimpan ke kolom `synoptic_data` (JSONB).
   - Simpan hasil melalui `POST /api/lis/fhir` atau update ke `lab_results` + panggil `recordAuditLog`.
3. Tab Validasi & Sign-Off Dokter Spesialis Patologi (Pasca-Analitik):
   - Hanya izinkan tombol Sign-Off Final jika `useUserRole().currentRole === 'Dokter Spesialis Patologi'`.
   - Saat Sign-Off ditekan, perbarui `lab_results` (`verified_by`, `verified_at`), ubah status `lab_orders` menjadi `final`, dan panggil `recordAuditLog` dengan aksi `FINALIZE_DIAGNOSTIC_REPORT`.

Gunakan tipe data dari `src/types/simrs.ts`, ikon dari `lucide-react`, dan pastikan `npm run build` sukses tanpa error.
```

---

### Kartu 3 — Anggota 3: REST API Orders & Specimens
- **Branch GitHub:** `feat/anggota-3-api-orders-specimens`
- **Satu-satunya folder yang boleh diedit:** `src/app/api/orders/`

```text
Baca file PROJECT_CONTEXT.md terlebih dahulu dan patuhi seluruh ATURAN MUTLAK di dalamnya.

Kamu bekerja di branch `feat/anggota-3-api-orders-specimens` dan HANYA boleh mengedit atau membuat file di dalam folder `src/app/api/orders/`. Dilarang mengubah file di luar `src/app/api/orders/`.

Tugasmu adalah menyempurnakan REST API di `src/app/api/orders/route.ts` dan `src/app/api/orders/specimens/route.ts` agar siap produksi untuk seluruh alur order dan spesimen:
1. Di `src/app/api/orders/route.ts`:
   - `GET`: Dukung filter query `?status=`, `?patient_id=`, dan `?priority=`, lengkapi join dengan `patients`, `loinc_catalog`, `specimens`, dan `lab_results` (dengan fallback aman menggunakan `isSupabaseConfigured`).
   - `POST`: Validasi input (pastikan `patient_id` dan `loinc_code` valid), generate `order_number` unik dan `fhir_service_request_id`, simpan ke `lab_orders`, lalu panggil `recordAuditLog`.
   - `PATCH`: Tambahkan handler `PATCH` untuk memperbarui status order (misal `in_progress`, `preliminary`, `final`, `amended`) beserta pencatatan `recordAuditLog`.
2. Di `src/app/api/orders/specimens/route.ts`:
   - `GET`: Ambil daftar spesimen beserta info order dan pasien, dukung filter `?order_id=` dan `?barcode=`.
   - `POST`: Validasi barcode unik dan `snomed_code`, wajibkan `rejection_reason` apabila `status` adalah `'rejected'`, `'hemolyzed'`, atau `'insufficient'`. Perbarui status `lab_orders` (`specimen_collected` jika diterima, `rejected` jika ditolak), dan panggil `recordAuditLog`.

Gunakan tipe data dari `src/types/simrs.ts`, helper dari `src/lib/audit.ts` & `src/lib/supabase.ts`, dan pastikan `npm run build` sukses tanpa error.
```

---

### Kartu 4 — Anggota 4: Mock LIS & HL7 FHIR R4 Bridge
- **Branch GitHub:** `feat/anggota-4-lis-fhir-bridge`
- **Satu-satunya folder yang boleh diedit:** `src/app/api/lis/`

```text
Baca file PROJECT_CONTEXT.md terlebih dahulu dan patuhi seluruh ATURAN MUTLAK di dalamnya.

Kamu bekerja di branch `feat/anggota-4-lis-fhir-bridge` dan HANYA boleh mengedit atau membuat file di dalam folder `src/app/api/lis/`. Dilarang mengubah file di luar `src/app/api/lis/`.

Tugasmu adalah menyempurnakan Mock LIS & HL7 FHIR R4 Interoperability Bridge di `src/app/api/lis/fhir/route.ts` dan `src/app/api/lis/simulate/route.ts`:
1. Di `src/app/api/lis/fhir/route.ts`:
   - `GET`: Konversi `lab_orders` (single `?order_id=` atau seluruhnya) menjadi struktur `FHIRServiceRequest` yang valid sesuai `src/types/simrs.ts` lengkap dengan coding LOINC (`http://loinc.org`), SNOMED CT (`http://snomed.info/sct`), specimen reference, dan metadata FHIR R4 Bundle.
   - `POST`: Terima payload `FHIRDiagnosticReport`, ekstrak hasil observasi (`result_value`, `numeric_value`, `synoptic_data`, `abnormal_flag`), simpan ke tabel `lab_results`, perbarui status `lab_orders` (`preliminary` / `final` / `amended`), dan catat ke `audit_logs` via `recordAuditLog`.
2. Di `src/app/api/lis/simulate/route.ts`:
   - `POST`: Terima `{ order_id, loinc_code, simulated_value?, force_critical?, auto_commit? }`.
   - Hitung otomatis `abnormal_flag` (`normal`, `low`, `high`, `critical_low`, `critical_high`) berdasarkan batas `ref_low`, `ref_high`, `critical_low`, `critical_high` dari `loinc_catalog`.
   - Bangun resource `FHIRDiagnosticReport` lengkap (termasuk `contained` `Observation` dengan unit UCUM), dan jika `auto_commit: true` langsung simpan ke `lab_results` (bila `isSupabaseConfigured`) serta panggil `recordAuditLog`.

Gunakan tipe data dari `src/types/simrs.ts`, helper dari `src/lib/audit.ts` & `src/lib/supabase.ts`, dan pastikan `npm run build` sukses tanpa error.
```
