-- ============================================================================
-- EKSTENSI MODE PRAKTIK (MULAI DARI 0 + AKUN PRAKTISI) — SIMRS PATOLOGI
-- Jalankan blok SQL ini di Supabase -> SQL Editor -> New query -> Run
-- Aman dijalankan ulang (idempotent) dan TIDAK menghapus data Mode Simulasi.
-- ============================================================================

-- 1. Tabel Akun Praktisi untuk Registrasi & Login Mode Praktik
CREATE TABLE IF NOT EXISTS practitioner_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  sip_number VARCHAR(60),
  role VARCHAR(60) NOT NULL CHECK (
    role IN (
      'Admin SIMRS',
      'Dokter Pengirim',
      'Analis Lab / ATLM',
      'Dokter Spesialis Patologi',
      'IT RS / Interoperabilitas'
    )
  ),
  department VARCHAR(120) NOT NULL DEFAULT 'Instalasi Patologi',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Kolom pemisah workspace (default 'simulation' menjaga seluruh data seed tetap utuh)
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS workspace_owner VARCHAR(180) NOT NULL DEFAULT 'simulation';

ALTER TABLE lab_orders
  ADD COLUMN IF NOT EXISTS workspace_owner VARCHAR(180) NOT NULL DEFAULT 'simulation';

CREATE INDEX IF NOT EXISTS idx_patients_workspace_owner ON patients(workspace_owner);
CREATE INDEX IF NOT EXISTS idx_lab_orders_workspace_owner ON lab_orders(workspace_owner);

-- 3. Nonaktifkan RLS & beri policy + hak akses role anon/authenticated (prototipe tim)
ALTER TABLE practitioner_accounts DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_practitioner_accounts" ON practitioner_accounts;
CREATE POLICY "allow_all_practitioner_accounts" ON practitioner_accounts
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
