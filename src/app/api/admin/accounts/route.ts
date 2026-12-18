import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  ALL_ROLES,
  canAct,
  canView,
  isUserRole,
  resolveRequestRole,
} from '@/lib/access-matrix';
import { recordAuditLog } from '@/lib/audit';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { UserRole } from '@/types/simrs';

const DEFAULT_DEPT: Record<UserRole, string> = {
  'Admin SIMRS': 'Manajemen SIMRS & Pendaftaran',
  'Dokter Pengirim': 'Poli Klinis & IGD',
  'Analis Lab / ATLM': 'Unit Pre-Analitik & Laboratorium',
  'Dokter Spesialis Patologi': 'Instalasi Patologi Klinik & Anatomi',
  'IT RS / Interoperabilitas': 'Unit Integrasi HL7 FHIR & SATUSEHAT',
};

export interface ManagedAccountRecord {
  id: string;
  email: string;
  full_name: string;
  sip_number: string | null;
  role: UserRole;
  department: string;
  created_at: string;
  source: 'supabase' | 'simulation';
  patient_count: number;
  order_count: number;
}

const BUILTIN_SIMULATION_ACCOUNTS: Array<{
  id: string;
  email: string;
  full_name: string;
  sip_number: string;
  role: UserRole;
  department: string;
}> = [
  {
    id: 'sim-admin',
    email: 'admin.simrs@rumahsakit.id',
    full_name: 'Nadia Putri, S.KM',
    sip_number: 'ADM-RS-2026-001',
    role: 'Admin SIMRS',
    department: DEFAULT_DEPT['Admin SIMRS'],
  },
  {
    id: 'sim-dokter',
    email: 'dokter.pengirim@rumahsakit.id',
    full_name: 'dr. Ahmad Fauzi, Sp.JP',
    sip_number: 'SIP-503/2026/014',
    role: 'Dokter Pengirim',
    department: DEFAULT_DEPT['Dokter Pengirim'],
  },
  {
    id: 'sim-analis',
    email: 'analis.lab@rumahsakit.id',
    full_name: 'Rina Kusuma, A.Md.AK',
    sip_number: 'STR-ATLM-2026-088',
    role: 'Analis Lab / ATLM',
    department: DEFAULT_DEPT['Analis Lab / ATLM'],
  },
  {
    id: 'sim-patolog',
    email: 'sp.patologi@rumahsakit.id',
    full_name: 'dr. Hendra Wijaya, Sp.PK / Sp.PA',
    sip_number: 'SIP-503/2026/009',
    role: 'Dokter Spesialis Patologi',
    department: DEFAULT_DEPT['Dokter Spesialis Patologi'],
  },
  {
    id: 'sim-it',
    email: 'it.satusehat@rumahsakit.id',
    full_name: 'Dimas Pratama, S.Kom',
    sip_number: 'IT-FHIR-2026-002',
    role: 'IT RS / Interoperabilitas',
    department: DEFAULT_DEPT['IT RS / Interoperabilitas'],
  },
];

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export async function GET(request: NextRequest) {
  const role = resolveRequestRole(request.headers);
  if (!canView(role, 'manajemen_akun')) {
    await recordAuditLog({
      actorName: 'Pengguna Tidak Berwenang',
      actorRole: role ?? 'Tidak diketahui',
      action: 'ADMIN_ACCOUNTS_DENIED',
      resourceType: 'PractitionerAccount',
      resourceId: 'list',
      metadata: { reason: 'role_not_allowed' },
    });
    return NextResponse.json(
      {
        error:
          'Hanya Admin SIMRS (kelola) atau IT RS (lihat) yang dapat mengakses daftar akun & hak akses.',
      },
      { status: 403 }
    );
  }

  let supabaseAccounts: ManagedAccountRecord[] = [];
  let simPatientsCount = 0;
  let simOrdersCount = 0;
  let dbWarning: string | null = null;

  if (isSupabaseConfigured) {
    const [accRes, patRes, ordRes] = await Promise.all([
      supabase
        .from('practitioner_accounts')
        .select('id, email, full_name, sip_number, role, department, created_at')
        .order('created_at', { ascending: false }),
      supabase.from('patients').select('workspace_owner'),
      supabase.from('lab_orders').select('workspace_owner'),
    ]);

    const patientCounts = new Map<string, number>();
    const orderCounts = new Map<string, number>();

    if (!patRes.error && patRes.data) {
      for (const row of patRes.data as Array<{ workspace_owner?: string }>) {
        const owner = row.workspace_owner ?? 'simulation';
        patientCounts.set(owner, (patientCounts.get(owner) ?? 0) + 1);
      }
      simPatientsCount = patientCounts.get('simulation') ?? 0;
    }

    if (!ordRes.error && ordRes.data) {
      for (const row of ordRes.data as Array<{ workspace_owner?: string }>) {
        const owner = row.workspace_owner ?? 'simulation';
        orderCounts.set(owner, (orderCounts.get(owner) ?? 0) + 1);
      }
      simOrdersCount = orderCounts.get('simulation') ?? 0;
    }

    if (accRes.error) {
      dbWarning = accRes.error.message;
    } else if (accRes.data) {
      supabaseAccounts = (
        accRes.data as Array<{
          id: string;
          email: string;
          full_name: string;
          sip_number: string | null;
          role: string;
          department: string;
          created_at: string;
        }>
      ).map((row) => ({
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        sip_number: row.sip_number,
        role: isUserRole(row.role) ? row.role : 'Dokter Pengirim',
        department: row.department,
        created_at: row.created_at,
        source: 'supabase',
        patient_count: patientCounts.get(row.email) ?? 0,
        order_count: orderCounts.get(row.email) ?? 0,
      }));
    }
  }

  const simulationAccounts: ManagedAccountRecord[] =
    BUILTIN_SIMULATION_ACCOUNTS.map((acc) => ({
      ...acc,
      created_at: '2026-01-01T00:00:00.000Z',
      source: 'simulation',
      patient_count: simPatientsCount,
      order_count: simOrdersCount,
    }));

  const accounts = [...supabaseAccounts, ...simulationAccounts];
  const roleDistribution = ALL_ROLES.map((r) => ({
    role: r,
    total: accounts.filter((a) => a.role === r).length,
    registered: supabaseAccounts.filter((a) => a.role === r).length,
  }));

  return NextResponse.json({
    ok: true,
    canManage: canAct(role, 'manajemen_akun'),
    supabaseConfigured: isSupabaseConfigured,
    dbWarning,
    accounts,
    roleDistribution,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      fullName?: string;
      sipNumber?: string;
      role?: UserRole;
      actorName?: string;
      actorRole?: string;
    };

    const callerRole = resolveRequestRole(request.headers, body.actorRole);
    if (!canAct(callerRole, 'manajemen_akun')) {
      return NextResponse.json(
        { error: 'Hanya Admin SIMRS yang berhak menambahkan akun praktisi baru.' },
        { status: 403 }
      );
    }

    const email = body.email?.trim().toLowerCase() ?? '';
    const password = body.password?.trim() ?? '';
    const fullName = body.fullName?.trim() ?? '';
    const targetRole = body.role;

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
    if (fullName.length < 3) {
      return NextResponse.json(
        { error: 'Nama lengkap minimal 3 karakter.' },
        { status: 400 }
      );
    }
    if (!targetRole || !isUserRole(targetRole)) {
      return NextResponse.json(
        { error: 'Pilih peran praktisi yang valid.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      return NextResponse.json(
        { error: 'Supabase belum terhubung untuk menyimpan akun baru.' },
        { status: 503 }
      );
    }

    const { data: existing } = await supabase
      .from('practitioner_accounts')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: `Email ${email} sudah terdaftar di Supabase.` },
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
        role: targetRole,
        department: DEFAULT_DEPT[targetRole],
      })
      .select('id, email, full_name, sip_number, role, department, created_at')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? 'Gagal membuat akun praktisi.' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      actorName: body.actorName ?? 'Admin SIMRS',
      actorRole: callerRole as string,
      action: 'ADMIN_CREATE_ACCOUNT',
      resourceType: 'PractitionerAccount',
      resourceId: data.id,
      metadata: { email, role: targetRole },
    });

    return NextResponse.json({ ok: true, account: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memproses permintaan.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      role?: UserRole;
      actorName?: string;
      actorRole?: string;
    };

    const callerRole = resolveRequestRole(request.headers, body.actorRole);
    if (!canAct(callerRole, 'manajemen_akun')) {
      return NextResponse.json(
        { error: 'Hanya Admin SIMRS yang berhak mengubah peran akun.' },
        { status: 403 }
      );
    }

    if (!body.id || !body.role || !isUserRole(body.role)) {
      return NextResponse.json(
        { error: 'ID akun dan peran tujuan wajib diisi dengan benar.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      return NextResponse.json(
        { error: 'Supabase belum terhubung.' },
        { status: 503 }
      );
    }

    const { data, error } = await supabase
      .from('practitioner_accounts')
      .update({
        role: body.role,
        department: DEFAULT_DEPT[body.role],
      })
      .eq('id', body.id)
      .select('id, email, full_name, sip_number, role, department, created_at')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? 'Gagal memperbarui peran akun.' },
        { status: 500 }
      );
    }

    await recordAuditLog({
      actorName: body.actorName ?? 'Admin SIMRS',
      actorRole: callerRole as string,
      action: 'ADMIN_UPDATE_ACCOUNT_ROLE',
      resourceType: 'PractitionerAccount',
      resourceId: data.id,
      metadata: { email: data.email, new_role: body.role },
    });

    return NextResponse.json({ ok: true, account: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memperbarui peran.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const callerRole = resolveRequestRole(request.headers);
  if (!canAct(callerRole, 'manajemen_akun')) {
    return NextResponse.json(
      { error: 'Hanya Admin SIMRS yang berhak menghapus akun praktisi.' },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get('id')?.trim();
  const actorName =
    request.nextUrl.searchParams.get('actorName')?.trim() || 'Admin SIMRS';

  if (!id) {
    return NextResponse.json(
      { error: 'Parameter `id` akun wajib disertakan.' },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { error: 'Supabase belum terhubung.' },
      { status: 503 }
    );
  }

  const { data: deleted, error } = await supabase
    .from('practitioner_accounts')
    .delete()
    .eq('id', id)
    .select('id, email, role')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAuditLog({
    actorName,
    actorRole: callerRole as string,
    action: 'ADMIN_DELETE_ACCOUNT',
    resourceType: 'PractitionerAccount',
    resourceId: id,
    metadata: { email: deleted?.email ?? 'unknown', role: deleted?.role ?? 'unknown' },
  });

  return NextResponse.json({ ok: true, deletedId: id });
}
