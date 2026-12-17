import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface LoginBody {
  email?: string;
  password?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as LoginBody;
    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password?.trim() ?? '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email dan kata sandi wajib diisi.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      return NextResponse.json(
        {
          error:
            'Supabase belum terhubung. Gunakan pendaftaran lokal atau konfigurasikan .env.local.',
        },
        { status: 503 }
      );
    }

    const { data, error } = await supabase
      .from('practitioner_accounts')
      .select('id, email, password_hash, full_name, sip_number, role, department')
      .eq('email', email)
      .maybeSingle();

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
              'Izin RLS pada tabel `practitioner_accounts` memblokir akses. Nonaktifkan RLS atau tambahkan policy di Supabase SQL Editor.',
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: `Gagal memeriksa akun: ${error.message}` },
        { status: 500 }
      );
    }

    if (!data || !verifyPassword(password, data.password_hash)) {
      return NextResponse.json(
        { error: 'Email atau kata sandi tidak sesuai.' },
        { status: 401 }
      );
    }

    await recordAuditLog({
      actorName: data.full_name,
      actorRole: data.role,
      action: 'LOGIN_PRACTICE_ACCOUNT',
      resourceType: 'practitioner_accounts',
      resourceId: data.id,
      metadata: { email: data.email, mode: 'practice' },
    });

    return NextResponse.json({
      ok: true,
      account: {
        id: data.id,
        email: data.email,
        full_name: data.full_name,
        sip_number: data.sip_number,
        role: data.role,
        department: data.department,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Payload tidak valid';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
