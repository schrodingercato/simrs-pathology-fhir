# Modul IT RS — Interoperabilitas SATUSEHAT & Jejak Audit (Kezia)

Area: `src/app/api/satusehat/`, `src/app/api/audit/`, komponen tampilan di
`src/components/integrasi/`, dan matriks hak akses `src/lib/access-matrix.ts`.

## Hak akses per peran

Aturan ditulis sekali di `src/lib/access-matrix.ts` dan dipakai oleh API
(penegakan di server, HTTP 403) maupun UI (menu disembunyikan).

| Area                | Admin SIMRS | Dokter Pengirim | Analis (ATLM) | Dokter Sp. Patologi | IT RS |
|---------------------|-------------|-----------------|---------------|---------------------|-------|
| FHIR / SATUSEHAT    | lihat       | -               | -             | -                   | aksi  |
| Jejak audit         | lihat       | -               | -             | lihat               | aksi  |

UI mengirim peran aktif lewat header `x-simrs-role` (di-encode URI).

## Endpoint

| Method & path                    | Akses           | Fungsi |
|----------------------------------|-----------------|--------|
| `GET /api/satusehat`             | semua           | Status koneksi (simulator / sandbox live) + level akses pemanggil |
| `POST /api/satusehat`            | IT RS           | Kirim Encounter → ServiceRequest → Observation |
| `POST /api/satusehat/validate`   | IT RS, Admin    | Dry-run pra-validasi tanpa mengirim ke Kemenkes |
| `GET /api/satusehat/history`     | IT RS, Admin    | Riwayat & statistik kirim (`?order_number=`) |
| `GET /api/audit`                 | IT RS, Admin, Patolog | Jejak audit terfilter (`action`, `role`, `q`, `from`, `to`, `limit`, `offset`, `facets`) |
| `POST /api/audit`                | semua           | Catat aksi (divalidasi sesuai skema `audit_logs`) |
| `GET /api/audit/export`          | IT RS           | Unduh CSV; setiap ekspor dicatat `AUDIT_EXPORTED` |

### Kode status `POST /api/satusehat`

- `201` terkirim (simulator atau sandbox live)
- `403` peran tidak berhak → dicatat `SATUSEHAT_SYNC_DENIED`
- `409` order sudah pernah sukses terkirim; kirim ulang dengan `force: true`
- `422` gagal pra-validasi → dicatat `SATUSEHAT_SYNC_REJECTED`
- `502` SATUSEHAT menolak / token gagal → dicatat `SATUSEHAT_SYNC_FAILED`

## Pra-validasi

Sebelum memanggil API Kemenkes, payload diperiksa:
nomor order, kode LOINC (termasuk **check digit mod-10**), prioritas FHIR
(`routine | urgent | asap | stat`), identitas pasien, dokter pengirim, status
spesimen, dan status verifikasi hasil. Hasilnya berbentuk mirip FHIR
`OperationOutcome.issue` (error / peringatan / info).

## Tampilan (Ringkasan `/`)

- Modal order → tab **FHIR R4 / SATUSEHAT**: status koneksi, pemeriksaan
  sebelum kirim, tombol kirim (IT RS), kirim ulang saat 409, riwayat kirim
  order, payload JSON + tombol salin.
- Tab **Jejak audit**: monitoring integrasi SATUSEHAT, tabel audit dengan
  filter aksi / peran / tanggal / pencarian, rincian metadata per baris,
  paginasi, dan ekspor CSV.

## Mode

Tanpa `SATUSEHAT_CLIENT_ID` / `SATUSEHAT_CLIENT_SECRET` modul berjalan sebagai
simulator (tetap tercatat di audit). Dengan kredensial (di Vercel), data
dikirim ke SATUSEHAT Sandbox.
