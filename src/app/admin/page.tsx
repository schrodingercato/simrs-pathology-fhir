'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import {
  ACCESS_AREA_META,
  ACCESS_MATRIX,
  ALL_ROLES,
  canAct,
  canView,
  roleHeaders,
  type AccessLevel,
} from '@/lib/access-matrix';
import type { ManagedAccountRecord } from '@/app/api/admin/accounts/route';
import type { UserRole } from '@/types/simrs';

const SHORT_AREA_LABELS: Record<string, string> = {
  manajemen_akun: 'Akun & Peran',
  ringkasan_tat: 'Ringkasan TAT',
  portal_dokter: 'CPOE Dokter',
  lab_spesimen: 'Spesimen Lab',
  lab_input_hasil: 'Input Hasil',
  lab_sign_off: 'Sign-Off Patolog',
  ringkasan_readback: 'Read-Back Kritis',
  fhir_satusehat: 'SATUSEHAT FHIR',
  audit_trail: 'Audit Trail',
  ganti_peran: 'Role Switcher',
};

function getRolePermissionsSummary(role: UserRole): {
  act: string[];
  view: string[];
  deniedCount: number;
} {
  const act: string[] = [];
  const view: string[] = [];
  let deniedCount = 0;

  for (const meta of ACCESS_AREA_META) {
    const level = ACCESS_MATRIX[meta.area][role];
    const short = SHORT_AREA_LABELS[meta.area] ?? meta.label;
    if (level === 'act') act.push(short);
    else if (level === 'view') view.push(short);
    else deniedCount += 1;
  }

  return { act, view, deniedCount };
}

function AccessBadge({ level }: { level: AccessLevel }) {
  if (level === 'act') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
        <ShieldCheck className="h-3 w-3 shrink-0" />
        Aksi Penuh
      </span>
    );
  }
  if (level === 'view') {
    return (
      <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
        <Eye className="h-3 w-3 shrink-0" />
        Lihat Saja
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--danger-line)]/70 bg-[var(--danger-soft)]/70 px-2 py-0.5 text-[11px] font-medium text-[var(--danger)]">
      <Lock className="h-3 w-3 shrink-0" />
      Ditolak
    </span>
  );
}

export default function AdminAccountsPage() {
  const { currentRole, identity } = useUserRole();
  const hasViewAccess = canView(currentRole, 'manajemen_akun');
  const canManage = canAct(currentRole, 'manajemen_akun');

  const [activeTab, setActiveTab] = useState<'accounts' | 'matrix'>('accounts');
  const [accounts, setAccounts] = useState<ManagedAccountRecord[]>([]);
  const [loading, setLoading] = useState(hasViewAccess);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // State form tambah akun baru
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newSip, setNewSip] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Dokter Pengirim');
  const [savingCreate, setSavingCreate] = useState(false);

  // State ubah peran & hapus
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchAccounts = useCallback(async () => {
    if (!hasViewAccess) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/accounts', {
        headers: roleHeaders(currentRole),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        accounts?: ManagedAccountRecord[];
        error?: string;
        dbWarning?: string | null;
      };
      if (!res.ok || !json.accounts) {
        setErrorMsg(json.error ?? 'Gagal memuat daftar akun pengguna.');
        return;
      }
      setAccounts(json.accounts);
      if (json.dbWarning) {
        setErrorMsg(`Catatan database: ${json.dbWarning}`);
      }
    } catch {
      setErrorMsg('Kendala jaringan saat memuat daftar akun.');
    } finally {
      setLoading(false);
    }
  }, [currentRole, hasViewAccess]);

  useEffect(() => {
    if (!hasViewAccess) return;
    let cancelled = false;

    fetch('/api/admin/accounts', {
      headers: roleHeaders(currentRole),
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          ok?: boolean;
          accounts?: ManagedAccountRecord[];
          error?: string;
          dbWarning?: string | null;
        };
        if (cancelled) return;
        if (!res.ok || !json.accounts) {
          setErrorMsg(json.error ?? 'Gagal memuat daftar akun pengguna.');
        } else {
          setAccounts(json.accounts);
          setErrorMsg(
            json.dbWarning ? `Catatan database: ${json.dbWarning}` : null
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Kendala jaringan saat memuat daftar akun.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentRole, hasViewAccess]);

  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (roleFilter !== 'ALL' && acc.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        acc.full_name.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.role.toLowerCase().includes(q) ||
        (acc.sip_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [accounts, roleFilter, searchQuery]);

  const registeredCount = accounts.filter((a) => a.source === 'supabase').length;
  const simCount = accounts.filter((a) => a.source === 'simulation').length;

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreate(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...roleHeaders(currentRole),
        },
        body: JSON.stringify({
          fullName: newFullName,
          email: newEmail,
          password: newPassword,
          sipNumber: newSip,
          role: newRole,
          actorName: identity.actorName,
          actorRole: currentRole,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Gagal membuat akun baru.');
        return;
      }
      setStatusMsg(
        `Akun ${newFullName} (${newRole}) berhasil dibuat di Supabase dan dicatat di Audit Trail.`
      );
      setNewFullName('');
      setNewEmail('');
      setNewPassword('');
      setNewSip('');
      setShowCreateForm(false);
      await fetchAccounts();
    } catch {
      setErrorMsg('Kendala jaringan saat menambahkan akun.');
    } finally {
      setSavingCreate(false);
    }
  };

  const handleChangeRole = async (acc: ManagedAccountRecord, nextRole: UserRole) => {
    if (acc.role === nextRole) return;
    setUpdatingId(acc.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...roleHeaders(currentRole),
        },
        body: JSON.stringify({
          id: acc.id,
          role: nextRole,
          actorName: identity.actorName,
          actorRole: currentRole,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Gagal mengubah peran akun.');
        return;
      }
      setStatusMsg(
        `Peran ${acc.full_name} diperbarui menjadi ${nextRole}. Perubahan tersimpan di Supabase & Audit Trail.`
      );
      await fetchAccounts();
    } catch {
      setErrorMsg('Kendala jaringan saat mengubah peran akun.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteAccount = async (acc: ManagedAccountRecord) => {
    setUpdatingId(acc.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/admin/accounts?id=${encodeURIComponent(acc.id)}&actorName=${encodeURIComponent(identity.actorName)}`,
        {
          method: 'DELETE',
          headers: roleHeaders(currentRole),
        }
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? 'Gagal menghapus akun.');
        return;
      }
      setConfirmDeleteId(null);
      setStatusMsg(`Akun ${acc.email} telah dihapus dari sistem.`);
      await fetchAccounts();
    } catch {
      setErrorMsg('Kendala jaringan saat menghapus akun.');
    } finally {
      setUpdatingId(null);
    }
  };

  if (!hasViewAccess) {
    return (
      <div className="card-elevated p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="h-12 w-12 rounded-full bg-[var(--danger-soft)] border border-[var(--danger-line)] text-[var(--danger)] flex items-center justify-center mx-auto">
          <Lock className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-[var(--text)]">
            Akses Khusus Admin SIMRS &amp; IT RS
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Peran aktif Anda (<strong>{currentRole}</strong>) tidak memiliki izin
            untuk melihat daftar akun pengguna atau mengatur matriks hak akses.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-10 px-4 items-center rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold"
        >
          Kembali ke Ringkasan
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tajuk Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            {canManage ? 'Kontrol Penuh Admin SIMRS' : 'Mode Audit (Lihat Saja — IT RS)'}
          </p>
          <h1 className="text-2xl font-bold text-[var(--text)] mt-0.5">
            Manajemen Akun &amp; Hak Akses (RBAC)
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Pantau seluruh akun praktisi yang terdaftar, peran masing-masing, serta
            batas kewenangan akses pada setiap modul SIMRS Patologi.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchAccounts()}
            disabled={loading}
            className="h-10 px-3.5 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => {
                setShowCreateForm((v) => !v);
                setActiveTab('accounts');
              }}
              className="h-10 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showCreateForm ? (
                <>
                  <X className="h-3.5 w-3.5" />
                  Tutup Form
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  Tambah Akun Praktisi
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="card-elevated p-4 space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Total Akun Aktif
          </p>
          <p className="text-2xl font-bold text-[var(--text)]">
            {accounts.length}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {registeredCount} Supabase · {simCount} Demo Simulasi
          </p>
        </div>

        <div className="card-elevated p-4 space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Akun Terdaftar (Supabase)
          </p>
          <p className="text-2xl font-bold text-[var(--accent)]">
            {registeredCount}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Tersimpan di tabel practitioner_accounts
          </p>
        </div>

        <div className="card-elevated p-4 space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Jumlah Peran (Role)
          </p>
          <p className="text-2xl font-bold text-[var(--text)]">
            {ALL_ROLES.length}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Admin, Dokter, Analis, Patolog, IT RS
          </p>
        </div>

        <div className="card-elevated p-4 space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Area Terproteksi RBAC
          </p>
          <p className="text-2xl font-bold text-[var(--text)]">
            {ACCESS_AREA_META.length}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Ditegakkan di UI &amp; Server API (403)
          </p>
        </div>
      </div>

      {/* Pesan Status / Error */}
      {statusMsg && (
        <div className="rounded-[var(--radius-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs font-medium text-[var(--accent)] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {statusMsg}
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[var(--accent)] hover:opacity-75 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--danger-line)] bg-[var(--danger-soft)] px-4 py-3 text-xs font-medium text-[var(--danger)] flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[var(--danger)] hover:opacity-75 cursor-pointer"
            aria-label="Tutup peringatan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Form Tambah Akun Baru (Khusus Admin SIMRS) */}
      {canManage && showCreateForm && (
        <form
          onSubmit={handleCreateAccount}
          className="card-elevated p-5 space-y-4 border-[var(--accent-border)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="text-sm font-bold text-[var(--text)]">
                Buat Akun Praktisi Baru (Langsung Aktif untuk Login)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              Batal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="adm-fullname"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="adm-fullname"
                type="text"
                required
                placeholder="dr. Sinta Wulandari, Sp.PD"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              />
            </div>

            <div>
              <label
                htmlFor="adm-email"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Email Login
              </label>
              <input
                id="adm-email"
                type="email"
                required
                placeholder="sinta@rumahsakit.id"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              />
            </div>

            <div>
              <label
                htmlFor="adm-password"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Kata Sandi Awal
              </label>
              <input
                id="adm-password"
                type="password"
                required
                minLength={4}
                placeholder="Minimal 4 karakter"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              />
            </div>

            <div>
              <label
                htmlFor="adm-role"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Tetapkan Peran (Role)
              </label>
              <select
                id="adm-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="adm-sip"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Nomor SIP / STR (Opsional)
              </label>
              <input
                id="adm-sip"
                type="text"
                placeholder="SIP-503/2026/025"
                value={newSip}
                onChange={(e) => setNewSip(e.target.value)}
                className="w-full h-10 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingCreate}
                className="w-full h-10 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingCreate ? 'Menyimpan...' : 'Simpan Akun ke Supabase'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tab Navigasi Utama */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`h-9 px-4 rounded-[var(--radius-md)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer border ${
            activeTab === 'accounts'
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
              : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Daftar Akun &amp; Peran ({accounts.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('matrix')}
          className={`h-9 px-4 rounded-[var(--radius-md)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer border ${
            activeTab === 'matrix'
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
              : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          Matriks Hak Akses per Peran (RBAC)
        </button>
      </div>

      {activeTab === 'accounts' ? (
        <div className="space-y-4">
          {/* Pencarian & Filter Peran */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                placeholder="Cari nama, email, peran, atau SIP/STR..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--text)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRoleFilter('ALL')}
                className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border cursor-pointer ${
                  roleFilter === 'ALL'
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--line)] hover:bg-[var(--surface-2)]'
                }`}
              >
                Semua ({accounts.length})
              </button>
              {ALL_ROLES.map((r) => {
                const count = accounts.filter((a) => a.role === r).length;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border cursor-pointer ${
                      roleFilter === r
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--line)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    {r.split(' / ')[0]} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tabel Daftar Akun */}
          <div className="card-elevated overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[var(--surface-2)]/60 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-3 px-4">Praktisi &amp; Email</th>
                    <th className="py-3 px-4">Peran (Role)</th>
                    <th className="py-3 px-4">Hak Akses Modul</th>
                    <th className="py-3 px-4">Data Ruang Kerja</th>
                    {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-xs">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={canManage ? 5 : 4}
                        className="py-10 text-center text-[var(--text-muted)]"
                      >
                        Memuat daftar akun dari Supabase...
                      </td>
                    </tr>
                  ) : filteredAccounts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManage ? 5 : 4}
                        className="py-10 text-center text-[var(--text-muted)]"
                      >
                        Tidak ada akun yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((acc) => {
                      const perms = getRolePermissionsSummary(acc.role);
                      const isSupabaseAcc = acc.source === 'supabase';
                      return (
                        <tr
                          key={acc.id}
                          className="hover:bg-[var(--bg)]/60 align-top"
                        >
                          <td className="py-3.5 px-4 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-[var(--text)] text-sm">
                                {acc.full_name}
                              </span>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[10px] font-semibold border ${
                                  isSupabaseAcc
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                                    : 'bg-[var(--surface-2)] text-[var(--text-muted)] border-[var(--line)]'
                                }`}
                              >
                                {isSupabaseAcc ? 'Akun Supabase' : 'Demo Simulasi'}
                              </span>
                            </div>
                            <p className="text-[var(--text-secondary)]">
                              {acc.email}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {acc.department}
                              {acc.sip_number ? ` · ${acc.sip_number}` : ''}
                            </p>
                          </td>

                          <td className="py-3.5 px-4">
                            {canManage && isSupabaseAcc ? (
                              <div className="space-y-1">
                                <label
                                  htmlFor={`role-${acc.id}`}
                                  className="sr-only"
                                >
                                  Ubah peran {acc.full_name}
                                </label>
                                <select
                                  id={`role-${acc.id}`}
                                  value={acc.role}
                                  disabled={updatingId === acc.id}
                                  onChange={(e) =>
                                    void handleChangeRole(
                                      acc,
                                      e.target.value as UserRole
                                    )
                                  }
                                  className="h-9 px-2.5 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] cursor-pointer disabled:opacity-50"
                                >
                                  {ALL_ROLES.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                                <p className="text-[10px] text-[var(--text-muted)]">
                                  Ubah peran langsung tersimpan
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface-2)] font-semibold text-[var(--text)]">
                                {acc.role}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 space-y-1.5 max-w-xs">
                            {perms.act.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {perms.act.map((label) => (
                                  <span
                                    key={label}
                                    className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-semibold text-[var(--accent)]"
                                  >
                                    {label}
                                  </span>
                                ))}
                              </div>
                            )}
                            {perms.view.length > 0 && (
                              <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                                Lihat saja: {perms.view.join(', ')}
                              </p>
                            )}
                            {perms.deniedCount > 0 && (
                              <p className="text-[10px] text-[var(--danger)]">
                                {perms.deniedCount} area diblokir (HTTP 403)
                              </p>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-[var(--text-secondary)]">
                            <p className="font-semibold text-[var(--text)]">
                              {acc.patient_count} pasien · {acc.order_count} order
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {isSupabaseAcc
                                ? `Terdaftar ${new Date(acc.created_at).toLocaleDateString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}`
                                : 'Workspace bersama Mode Simulasi'}
                            </p>
                          </td>

                          {canManage && (
                            <td className="py-3.5 px-4 text-right">
                              {isSupabaseAcc ? (
                                confirmDeleteId === acc.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteAccount(acc)}
                                      disabled={updatingId === acc.id}
                                      className="h-8 px-2.5 rounded-[var(--radius-sm)] bg-[var(--danger)] text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Hapus
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="h-8 px-2 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(acc.id)}
                                    className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--danger-line)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] text-[var(--text-muted)] inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                                    title="Hapus akun praktisi"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Hapus
                                  </button>
                                )
                              ) : (
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  Bawaan
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: MATRIKS HAK AKSES (RBAC) */
        <div className="card-elevated overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">
                Matriks Kewenangan 5 Peran × 10 Modul SIMRS
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Bersumber langsung dari <code>src/lib/access-matrix.ts</code> —
                ditegakkan bersamaan di navigasi UI dan endpoint server API.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AccessBadge level="act" />
              <AccessBadge level="view" />
              <AccessBadge level="none" />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--surface-2)]/60 text-[11px] font-semibold text-[var(--text-muted)]">
                  <th className="py-3 px-4 min-w-[220px]">Area / Modul Sistem</th>
                  {ALL_ROLES.map((r) => (
                    <th key={r} className="py-3 px-3 text-center">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] text-xs">
                {ACCESS_AREA_META.map((meta) => (
                  <tr key={meta.area} className="hover:bg-[var(--bg)]/60">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[var(--text)]">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {meta.description}
                      </p>
                    </td>
                    {ALL_ROLES.map((r) => (
                      <td key={r} className="py-3 px-3 text-center">
                        <AccessBadge level={ACCESS_MATRIX[meta.area][r]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
