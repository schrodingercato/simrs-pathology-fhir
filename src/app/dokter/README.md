# Portal Dokter Pengirim (CPOE Patologi) — Anggota 1

Modul ini berada di `src/app/dokter/` dan menjadi pintu masuk alur klinis
SIMRS Patologi: dokter membuat order pemeriksaan, memantau hasil, lalu
mencetak laporan diagnostik resmi.

## Fitur

### 1. Order Baru (CPOE)
- Daftar pasien (`patients`) dan katalog LOINC (`loinc_catalog`) diambil langsung
  dari Supabase, dengan fallback ke `src/lib/mock-data.ts` bila
  `isSupabaseConfigured` bernilai `false`.
- Filter **Patologi Klinik vs Patologi Anatomi**, pencarian tes (nama, kode LOINC,
  spesimen), dan tampilan kode **SNOMED CT** spesimen serta nilai rujukan & batas kritis.
- Prioritas klinis Routine / Urgent / STAT dengan informasi SLA TAT.
- Diagnosis kerja ICD-10 opsional, template indikasi klinis, validasi wajib indikasi
  untuk pemeriksaan PA, dan peringatan **order duplikat**.
- Order dikirim ke `POST /api/orders` dengan nama dokter dari
  `useUserRole().identity.actorName`; notifikasi sukses menampilkan nomor order dan
  **FHIR ServiceRequest ID** (bisa disalin).
- Pratinjau JSON **HL7 FHIR R4 ServiceRequest** dari draf order.

### 2. Riwayat Hasil
- Data order dari `GET /api/orders`, digabung dengan `lab_results` dan `specimens`.
- Badge merah mencolok untuk `critical_low` / `critical_high` + banner
  **Critical Value** dengan konfirmasi read-back (tercatat di audit trail
  sebagai `CRITICAL_VALUE_ACKNOWLEDGED`).
- Rincian `synoptic_data` (JSONB) untuk order Patologi Anatomi.
- Grafik tren hasil numerik PK (SVG) dengan pita rujukan dan garis batas kritis.
- Pelacak status order (Order → Spesimen → Analitik → Sementara → Final) dan
  indikator TAT/SLA.
- Filter pencarian, jenis patologi, status, "hanya order saya", dan ekspor CSV.

### 3. Cetak Laporan
- Laporan diagnostik resmi: kop RS, identitas pasien + MRN, LOINC, nilai rujukan,
  hasil / sinoptik PA, catatan patolog, QR verifikasi, stempel, dan penandatangan.
- Watermark **HASIL SEMENTARA** bila belum diverifikasi Dokter Spesialis Patologi.
- Dicetak / disimpan PDF via `window.print()` (format A4); aksi cetak dicatat
  sebagai `PRINT_DIAGNOSTIC_REPORT`.

## Struktur Folder

```
src/app/dokter/
├── page.tsx                  # Halaman utama (3 tab)
├── _hooks/useDokterData.ts   # Hook pemuatan data + refresh
├── _lib/
│   ├── data.ts               # Akses Supabase / API + fallback mock
│   ├── fhir.ts               # Builder FHIR ServiceRequest
│   ├── format.ts             # Label, warna badge, format nilai
│   └── types.ts              # Tipe view model
└── _components/              # Komponen UI Portal Dokter
```

Folder berawalan `_` adalah *private folder* Next.js App Router sehingga tidak
menjadi route.
