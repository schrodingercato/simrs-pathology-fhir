import type { UserRole } from '@/types/simrs';

/**
 * Matriks hak akses per peran (role-based access control) SIMRS Patologi.
 *
 * - `act`  : boleh melihat dan beraksi
 * - `view` : hanya melihat
 * - `none` : menu disembunyikan / permintaan ditolak (HTTP 403)
 *
 * Dipakai bersama oleh API (penegakan di server) dan UI (menyembunyikan
 * menu), sehingga aturan cukup ditulis satu kali.
 */
export type AccessLevel = 'act' | 'view' | 'none';

export type AccessArea =
  | 'portal_dokter'
  | 'lab_spesimen'
  | 'lab_input_hasil'
  | 'lab_sign_off'
  | 'ringkasan_tat'
  | 'ringkasan_readback'
  | 'fhir_satusehat'
  | 'audit_trail'
  | 'manajemen_akun'
  | 'ganti_peran';

export const ACCESS_AREA_META: Array<{
  area: AccessArea;
  label: string;
  description: string;
}> = [
  {
    area: 'manajemen_akun',
    label: 'Manajemen Akun & Peran',
    description: 'Melihat daftar akun terdaftar, menambah praktisi, dan mengubah hak akses peran.',
  },
  {
    area: 'ringkasan_tat',
    label: 'Ringkasan Operasional & TAT',
    description: 'Memantau antrean order, keterlambatan SLA/TAT, dan status layanan.',
  },
  {
    area: 'portal_dokter',
    label: 'Portal Dokter (CPOE)',
    description: 'Membuat order pemeriksaan LOINC, melihat riwayat hasil, dan mencetak PDF.',
  },
  {
    area: 'lab_spesimen',
    label: 'Lab: Penerimaan Spesimen',
    description: 'Validasi barcode tabung/jaringan serta penerimaan atau penolakan spesimen.',
  },
  {
    area: 'lab_input_hasil',
    label: 'Lab: Input Hasil PK & PA',
    description: 'Memasukkan hasil laboratorium, simulasi analyzer, dan unggah foto preparat H&E.',
  },
  {
    area: 'lab_sign_off',
    label: 'Lab: Sign-Off Patolog',
    description: 'Verifikasi klinis akhir, tanda tangan digital Sp.PK/Sp.PA, dan revisi laporan.',
  },
  {
    area: 'ringkasan_readback',
    label: 'Protokol Read-Back Kritis',
    description: 'Pencatatan komunikasi nilai kritis KARS/JCI kepada DPJP.',
  },
  {
    area: 'fhir_satusehat',
    label: 'Sinkronisasi SATUSEHAT FHIR',
    description: 'Mengirim Encounter, ServiceRequest, dan Observation ke SATUSEHAT Kemenkes RI.',
  },
  {
    area: 'audit_trail',
    label: 'Jejak Audit & Ekspor CSV',
    description: 'Meninjau catatan aktivitas pengguna dan mengekspor log audit resmi.',
  },
  {
    area: 'ganti_peran',
    label: 'Role Switcher Simulasi',
    description: 'Berpindah peran untuk keperluan host demo dan verifikasi lintas unit.',
  },
];

export const ALL_ROLES: UserRole[] = [
  'Admin SIMRS',
  'Dokter Pengirim',
  'Analis Lab / ATLM',
  'Dokter Spesialis Patologi',
  'IT RS / Interoperabilitas',
];

export const ACCESS_MATRIX: Record<AccessArea, Record<UserRole, AccessLevel>> = {
  portal_dokter: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'act',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'view',
    'IT RS / Interoperabilitas': 'none',
  },
  lab_spesimen: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'act',
    'Dokter Spesialis Patologi': 'view',
    'IT RS / Interoperabilitas': 'none',
  },
  lab_input_hasil: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'act',
    'Dokter Spesialis Patologi': 'view',
    'IT RS / Interoperabilitas': 'none',
  },
  lab_sign_off: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'view',
    'Dokter Spesialis Patologi': 'act',
    'IT RS / Interoperabilitas': 'none',
  },
  ringkasan_tat: {
    'Admin SIMRS': 'act',
    'Dokter Pengirim': 'view',
    'Analis Lab / ATLM': 'view',
    'Dokter Spesialis Patologi': 'view',
    'IT RS / Interoperabilitas': 'view',
  },
  ringkasan_readback: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'act',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'act',
    'IT RS / Interoperabilitas': 'none',
  },
  fhir_satusehat: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'none',
    'IT RS / Interoperabilitas': 'act',
  },
  audit_trail: {
    'Admin SIMRS': 'view',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'view',
    'IT RS / Interoperabilitas': 'act',
  },
  manajemen_akun: {
    'Admin SIMRS': 'act',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'none',
    'IT RS / Interoperabilitas': 'view',
  },
  ganti_peran: {
    'Admin SIMRS': 'act',
    'Dokter Pengirim': 'none',
    'Analis Lab / ATLM': 'none',
    'Dokter Spesialis Patologi': 'none',
    'IT RS / Interoperabilitas': 'none',
  },
};

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ALL_ROLES as string[]).includes(value);
}

export function accessLevel(role: string | null | undefined, area: AccessArea): AccessLevel {
  if (!isUserRole(role)) return 'none';
  return ACCESS_MATRIX[area][role];
}

export function canView(role: string | null | undefined, area: AccessArea): boolean {
  return accessLevel(role, area) !== 'none';
}

export function canAct(role: string | null | undefined, area: AccessArea): boolean {
  return accessLevel(role, area) === 'act';
}

/** Header yang dikirim UI agar API tahu peran pengguna yang sedang aktif. */
export const ROLE_HEADER = 'x-simrs-role';

/**
 * Peran pemanggil API: diambil dari header `x-simrs-role`, lalu dari field
 * `actorRole` di body sebagai cadangan. Nilai di header di-encode URI karena
 * mengandung spasi dan garis miring.
 */
export function resolveRequestRole(headers: Headers, bodyRole?: unknown): string | null {
  const raw = headers.get(ROLE_HEADER);
  if (raw) {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return typeof bodyRole === 'string' ? bodyRole : null;
}

export function roleHeaders(role: string): Record<string, string> {
  return { [ROLE_HEADER]: encodeURIComponent(role) };
}
