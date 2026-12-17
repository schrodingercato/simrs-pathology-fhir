import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { UserRole } from '@/types/simrs';

const VALID_ROLES: UserRole[] = [
  'Admin SIMRS',
  'Dokter Pengirim',
  'Analis Lab / ATLM',
  'Dokter Spesialis Patologi',
  'IT RS / Interoperabilitas',
];

const DEFAULT_DEPT: Record<UserRole, string> = {
  'Admin SIMRS': 'Manajemen SIMRS & Pendaftaran',
  'Dokter Pengirim': 'Poli Klinis & IGD',
  'Analis Lab / ATLM': 'Unit Pre-Analitik & Laboratorium',
  'Dokter Spesialis Patologi': 'Instalasi Patologi Klinik & Anatomi',
  'IT RS / Interoperabilitas': 'Unit Integrasi HL7 FHIR & SATUSEHAT',
};

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

interface RegisterBody {
  email?: string;
  password?: string;
  fullName?: string;
  sipNumber?: string;
  role?: UserRole;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as RegisterBody;
    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password?.trim() ?? '';
    const fullName = body.fullName?.trim() ?? '';
    const role = body.role;

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Masukkan alamat email yang valid.' },
        { status: 400 }
      );
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: 'Kata sandi minimal 4 karakter.' },
        { status: 400 }
      );
    }
    if (!fullName || fullName.length < 3) {
      return NextResponse.json(
        { error: 'Nama lengkap praktisi minimal 3 karakter.' },
        { status: 400 }
      );
    }
    if (!role || !VALID_ROLES.includes(role)) {
      return NextResponse.json(
        { error: 'Pilih peran praktisi yang valid.' },
        { status: 400 }
      );
    }

    const department = DEFAULT_DEPT[role];

    if (!isSupabaseConfigured) {
      return NextResponse.json(
        {
          ok: true,
          persisted: false,
          account: {
            id: crypto.randomUUID(),
            email,
            full_name: fullName,
            role,
            department,
            sip_number: body.sipNumber?.trim() || null,
          },
        },
        { status: 201 }
      );
    }

    const { data: existing } = await supabase
      .from('practitioner_accounts')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: 'Email sudah terdaftar. Silakan masuk melalui tab Login Akun.' },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from('practitioner_accounts')
      .insert({
        email,
        password_hash: hashPassword(password),
        full_name: fullName,
        sip_number: body.sipNumber?.trim() || null,
        role,
        department,
      })
      .select('id, email, full_name, sip_number, role, department, created_at')
      .single();

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return NextResponse.json(
          {
            error:
              'Tabel `practitioner_accounts` belum dibuat di Supabase. Jalankan `supabase/practice_schema.sql` di Supabase SQL Editor terlebih dahulu.',
            needsMigration: true,
          },
          { status: 503 }
        );
      }
      if (error.code === '42501') {
        return NextResponse.json(
          {
            error:
              'Izin RLS pada tabel `practitioner_accounts` masih memblokir pendaftaran. Jalankan perintah `ALTER TABLE practitioner_accounts DISABLE ROW LEVEL SECURITY;` di Supabase SQL Editor.',
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: `Gagal mendaftarkan akun: ${error.message}` },
        { status: 500 }
      );
    }

    await recordAuditLog({
      actorName: fullName,
      actorRole: role,
      action: 'REGISTER_PRACTICE_ACCOUNT',
      resourceType: 'practitioner_accounts',
      resourceId: data.id,
      metadata: { email, mode: 'practice' },
    });

    return NextResponse.json(
      { ok: true, persisted: true, account: data },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Payload tidak valid';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
