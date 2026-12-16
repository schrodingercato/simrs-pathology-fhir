# Integrasi LIS dan tindak lanjut Lead

## Kontrak rute

- Saat Supabase aktif, semua rute LIS membutuhkan bearer token Supabase Auth. Server memverifikasi token dengan `getUser` dan memakai `app_metadata.lis_role`. Peran `lis_integration`, `lab_analyst`, dan `pathologist` dapat membaca dan mengirim hasil preliminary. Hanya `pathologist` dapat mengirim hasil final atau amended. Identitas verifikasi memakai ID akun yang diperiksa server.
- POST FHIR menerima resource langsung atau envelope Workbench `{ order_id, diagnosticReport, numeric_value, abnormal_flag }`. Gunakan ID laporan stabil, kode LOINC yang sesuai dengan order, dan subjek pasien. Untuk perubahan konten pada status preliminary atau amended yang sama, kirim `If-Match` dengan versi hasil yang dibaca dari `data.version` atau ETag POST terakhir. Revisi dikirim melalui envelope dengan `reason`, mengikuti API Orders.
- `DiagnosticReport.result` dapat merujuk ke Observation contained dengan `#id` atau ke `Observation/id` yang disertakan dalam `observations` pada envelope. Satu Observation contained dari Workbench tetap diterima saat `result` tidak dikirim. Bridge menyimpan satu hasil yang cocok dengan LOINC order. Komponen sinoptik memakai `urn:simrs:pathology:synoptic-field` sebagai sistem Coding dan nama kolom sinoptik sebagai kode. Untuk `tumor_size_cm`, kirim Quantity UCUM `cm`. IHC dapat dikirim sebagai komponen berulang atau array pada `synoptic_data`.
- Perhitungan numerik memakai satuan UCUM yang cocok dengan katalog dan menolak pembanding Quantity. Bentuk lama Workbench yang mengirim `system` dan `unit` tanpa `code` tetap diterima jika satuannya cocok. Kode tampilan `10^3/uL` dinormalisasi ke UCUM `10*3/uL`. Flag dan interpretasi payload tidak menentukan flag klinis tersimpan.
- `auto_commit` mengisi hasil awal untuk order yang sudah `in_progress`. Retry dengan hasil simulasi yang sama memakai ID laporan yang sama dan mempertahankan versi. Simulasi dengan hasil berbeda tidak mengganti hasil yang sudah tersimpan. Lakukan revisi lewat rute FHIR. Mode demo mengembalikan `stored: false`.
- Respons gagal bertahap dapat memuat `stage`, ID laporan, versi hasil, status order yang terkonfirmasi, dan status audit. Jika hasil sudah tersimpan, periksa order dan ulangi dengan ID serta payload yang sama. Audit pada percobaan ulang dapat menghasilkan entri tambahan.

## Pre-validation DiagnosticReport

Kirim `POST /api/lis/fhir/validate` dengan resource DiagnosticReport langsung atau envelope Workbench yang sama dengan POST penerimaan. Saat Supabase aktif, kirim bearer token yang sama. Di mode demo, pemeriksaan memakai fixture lokal. Order UI demo yang belum tersimpan hanya dapat diperiksa dari payload dan katalog demo.

Respons memakai `application/fhir+json`. HTTP 200 berisi OperationOutcome dengan issue `information/informational`. Respons gagal membawa severity, kode FHIR, diagnostics, dan expression untuk masalah yang terkait field. Validator berhenti pada masalah pertama. Rute ini hanya membaca order, katalog, dan spesimen. Rute ini tidak memeriksa versi hasil atau kelayakan transisi saat penyimpanan, serta tidak menjalankan audit.

Jika `DiagnosticReport.specimen` dikirim, gunakan `Specimen/{id}` atau referensi lokal ke Specimen contained dengan ID yang terdaftar pada order. Tipe Specimen contained, jika dikirim, harus menyertakan kode SNOMED CT yang cocok dengan data spesimen. Rute memeriksa profil yang didukung LIS tanpa menghubungi server FHIR atau terminologi eksternal.

Jalankan regresi dari root proyek dengan Node.js 22.15+ menggunakan `node src/app/api/lis/fhir/prevalidation.test.cjs` untuk demo dan `node src/app/api/lis/fhir/prevalidation.test.cjs --configured` untuk Auth dan PostgREST tiruan. Pengujian tidak membuka koneksi Supabase asli.

## Ekspor hasil DiagnosticReport

Contoh permintaan mode demo.

```http
GET /api/lis/fhir/export?order_id=22222222-2222-4222-8222-222222222201
Accept: application/fhir+json
```

Saat Supabase aktif, sertakan `Authorization: Bearer <token>`. HTTP 200 berisi `DiagnosticReport`, sebuah Observation di `contained`, serta header `X-LIS-Result-Version`. Cuplikan respons demo.

```json
{
  "resourceType": "DiagnosticReport",
  "id": "44444444-4444-4444-8444-444444444401",
  "status": "final",
  "basedOn": [{ "reference": "ServiceRequest/sr-fhir-2026-0001" }],
  "subject": { "reference": "Patient/11111111-1111-4111-8111-111111111101" },
  "result": [{ "reference": "#obs-44444444-4444-4444-8444-444444444401" }]
}
```

ID ekspor berasal dari ID baris hasil. ID laporan masuk dipertahankan sebagai identifier. Status order harus final atau amended dengan tepat satu hasil aktif, versi valid, dan verifikasi tercatat. Konflik atau status belum final mengembalikan HTTP 409. Order tak ditemukan mengembalikan 404, data yang tidak bisa dipetakan mengembalikan 422, dan semua kegagalan memakai OperationOutcome.

Ekspor memetakan flag tersimpan ke kode interpretasi HL7. Hasil numerik hanya diekspor jika angka dan satuan yang tersimpan pada teks hasil cocok dengan nilai numerik dan katalog. Komponen sinoptik yang dikenali memakai kode lokal yang sama dengan rute penerimaan. Kolom skema saat ini tidak menghubungkan hasil dengan spesimen tertentu, sehingga `specimen` dan coding SNOMED CT spesimen tidak disertakan. Referensi spesimen dan kodenya tersedia pada ekspor ServiceRequest. Waktu publikasi, waktu efektif pemeriksaan, dan identitas performer tidak diturunkan dari data verifikasi.

Regresi di atas juga mencakup ekspor PK, PA amended, konflik versi, akses tanpa token, dan penolakan satuan yang tidak cocok. Pengambilan status dan hasil memakai satu kueri baca. Konsistensi transaksi pada penulis lintas modul tetap bergantung pada tindak lanjut Lead.

## Rekonsiliasi hasil dan order

`GET /api/lis/reconciliation?limit=2` memindai order dalam urutan UUID. `limit` berlaku untuk order yang diperiksa (default 25, maksimum 50). Sertakan `cursor=<next_cursor>` untuk halaman berikutnya. Halaman yang bersih bisa mengembalikan `findings: []` bersama cursor lanjutan. Saat Supabase aktif, kirim bearer token akun dengan peran `lab_analyst` atau `pathologist`.

Contoh respons demo.

```json
{
  "source": "mock-fallback",
  "scanned_orders": 2,
  "next_cursor": "22222222-2222-4222-8222-222222222292",
  "findings": [{
    "order_id": "22222222-2222-4222-8222-222222222292",
    "order_status": "final",
    "issues": ["missing_result"]
  }]
}
```

- `missing_result` berlaku untuk order preliminary, final atau amended tanpa hasil.
- `duplicate_active_results` menandai versi teratas yang seri dalam satu ID laporan, atau kandidat lintas laporan dengan versi yang sama pada order selain amended. Versi lebih rendah dalam satu ID laporan diperlakukan sebagai riwayat.
- `ambiguous_result_lineage` berarti skema tidak cukup untuk memilih hasil aktif lintas ID laporan. Pada order amended, ID laporan yang berbeda bisa merupakan revisi sah dan dilaporkan untuk peninjauan.
- `incomplete_verification` menandai hasil final/amended tanpa verifikator dan waktu valid, atau metadata verifikasi parsial. `verified_result_on_unfinalized_order` menandai hasil terverifikasi dengan status order belum final.
- `invalid_result_version` dan `result_history_limit_exceeded` meminta peninjauan saat versi tidak valid atau order memiliki lebih dari 100 baris hasil.

Rute hanya membaca kolom yang diperlukan dan mengembalikan ID order, status, serta kode temuan. Tidak ada koreksi, perubahan status, atau penulisan audit. Satu halaman membaca order dan hasil dalam satu kueri. Halaman terpisah dapat mencerminkan perubahan berbeda saat penulis lain aktif. Visibilitas baris mengikuti RLS dan peran akun. Skema belum menyimpan penanda hasil aktif lintas ID laporan, sehingga temuan ambiguitas membutuhkan peninjauan manual.

Jalankan regresi menggunakan perintah demo dan `--configured` di bagian pre-validation. Cakupannya meliputi paginasi melewati halaman bersih, otorisasi, dan pemisahan amendment sah dari konflik hasil.

## Perubahan bersama yang perlu dikoordinasikan

- **Autentikasi dan RLS.** Sediakan sesi Supabase Auth untuk Workbench, penerbitan peran server, dan pengiriman bearer token. RLS serta hak akses tabel prototipe perlu diperketat agar akses langsung PostgREST mengikuti kontrol yang sama. Rute meneruskan token untuk query klinis. Helper audit bersama masih memakai klien anonim dan perlu menerima konteks autentikasi atau diganti dengan mekanisme audit server yang terotorisasi.
- **Hasil aktif dan versi.** Rekonsiliasi order yang sudah memiliki lebih dari satu hasil. Tetapkan constraint hasil aktif atau model riwayat yang eksplisit, lalu samakan cara Anggota 1–3 memilih hasil. Primary key stabil melindungi insert pertama dari rute LIS ini. Penulis di luar LIS masih dapat membuat baris tambahan dalam skema saat ini. Tetapkan juga keunikan `fhir_service_request_id` agar referensi masuk selalu mengidentifikasi satu order.
- **Transaksi dan audit.** Perlukan satu transaksi database untuk mengunci order dan hasil, memeriksa transisi serta versi, dan menulis hasil, order, dan audit bersama. Gunakan constraint untuk idempotency key atau identitas pesan pada seluruh penulis. Jika status atau audit gagal setelah hasil tersimpan, rute sekarang melaporkan kegagalan parsial. Tidak ada rollback lintas pernyataan pada skema saat ini.
- **Profil interoperabilitas.** Publikasikan definisi CodeSystem sinoptik atau sepakati pemetaan terminologi dengan LIS mitra. Jalankan validator HL7 R4 dengan profil dan terminologi yang disepakati, serta uji integrasi dengan Auth, RLS, dan PostgreSQL yang sebenarnya sebelum penggunaan klinis.
