'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { canAct, canView } from '@/lib/access-matrix';
import { HospitalStoryLanding } from '@/components/HospitalStoryLanding';
import { useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

interface SidebarProps {
  children: React.ReactNode;
  supabaseReady: boolean;
}

interface NavEntry {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  readOnlyBadge?: boolean;
}

const ROLES: UserRole[] = [
  'Admin SIMRS',
  'Dokter Pengirim',
  'Analis Lab / ATLM',
  'Dokter Spesialis Patologi',
  'IT RS / Interoperabilitas',
];

function getNavigationForRole(role: UserRole): {
  primary: NavEntry[];
  monitoring: NavEntry[];
} {
  const primary: NavEntry[] = [
    {
      href: '/',
      label: 'Ringkasan',
      icon: LayoutDashboard,
    },
  ];
  const monitoring: NavEntry[] = [];

  // Manajemen Akun & Hak Akses: utama bagi Admin SIMRS, lihat saja bagi IT RS
  if (canAct(role, 'manajemen_akun')) {
    primary.push({
      href: '/admin',
      label: 'Akun & Hak Akses',
      icon: Users,
    });
  } else if (canView(role, 'manajemen_akun')) {
    monitoring.push({
      href: '/admin',
      label: 'Akun & Hak Akses',
      icon: Users,
      readOnlyBadge: true,
    });
  }

  // Portal Dokter (CPOE)
  if (canAct(role, 'portal_dokter')) {
    primary.push({
      href: '/dokter',
      label: 'Portal Dokter',
      icon: Stethoscope,
    });
  } else if (canView(role, 'portal_dokter')) {
    monitoring.push({
      href: '/dokter',
      label: 'Portal Dokter',
      icon: Stethoscope,
      readOnlyBadge: true,
    });
  }

  // Workbench Lab & Patologi
  const canActLab =
    canAct(role, 'lab_spesimen') ||
    canAct(role, 'lab_input_hasil') ||
    canAct(role, 'lab_sign_off');
  const canViewLab =
    canView(role, 'lab_spesimen') ||
    canView(role, 'lab_input_hasil') ||
    canView(role, 'lab_sign_off');

  if (canActLab) {
    primary.push({
      href: '/lab',
      label: 'Workbench Lab',
      icon: FlaskConical,
    });
  } else if (canViewLab) {
    monitoring.push({
      href: '/lab',
      label: 'Workbench Lab',
      icon: FlaskConical,
      readOnlyBadge: true,
    });
  }

  return { primary, monitoring };
}

export function Sidebar({ children, supabaseReady }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    hydrated,
    isAuthenticated,
    mode,
    currentRole,
    identity,
    setCurrentRole,
    logout,
  } = useUserRole();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleRoleSwitch = (nextRole: UserRole) => {
    setCurrentRole(nextRole);
    // Arahkan otomatis ke halaman utama peran baru bila halaman saat ini tidak termasuk wewenangnya
    const canStayOnCurrent =
      pathname === '/' ||
      (pathname.startsWith('/admin') && canView(nextRole, 'manajemen_akun')) ||
      (pathname.startsWith('/dokter') && canView(nextRole, 'portal_dokter')) ||
      (pathname.startsWith('/lab') &&
        (canView(nextRole, 'lab_spesimen') ||
          canView(nextRole, 'lab_input_hasil') ||
          canView(nextRole, 'lab_sign_off')));

    if (!canStayOnCurrent) {
      if (nextRole === 'Dokter Pengirim') router.push('/dokter');
      else if (
        nextRole === 'Analis Lab / ATLM' ||
        nextRole === 'Dokter Spesialis Patologi'
      )
        router.push('/lab');
      else if (nextRole === 'Admin SIMRS') router.push('/admin');
      else router.push('/');
    }
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[var(--color-paper)] flex items-center justify-center text-sm text-[var(--color-muted)]">
        Memuat ruang kerja...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <HospitalStoryLanding />;
  }

  const { primary, monitoring } = getNavigationForRole(currentRole);

  const initials = identity.actorName
    .split(' ')
    .filter((part) => !part.endsWith('.'))
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const renderNavLink = (item: NavEntry) => {
    const Icon = item.icon;
    const active =
      item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={cn(
          'flex items-center justify-between gap-2 px-3 py-2.5 rounded-[var(--radius-control)] border text-sm transition-colors',
          active
            ? 'bg-[var(--color-accent-soft)] border-[var(--color-accent-border)] text-[var(--color-accent)] font-semibold'
            : 'border-transparent text-[var(--color-ink-2)] hover:bg-[var(--color-paper)] font-medium'
        )}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={cn(
              'h-4 w-4 shrink-0',
              active
                ? 'text-[var(--color-accent)]'
                : 'text-[var(--color-muted)]'
            )}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.readOnlyBadge && (
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--surface-2)] text-[var(--text-muted)] border border-[var(--line)] shrink-0">
            Lihat
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Rail Navigasi 240px — Adaptif per Peran RBAC */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-60 bg-[var(--color-surface)] border-r border-[var(--color-rule)] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="h-14 px-5 border-b border-[var(--color-rule)] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg border border-[var(--color-rule)] bg-white overflow-hidden flex items-center justify-center shrink-0">
              <Image
                src="/images/logo-rs.jpg"
                alt="Logo SIMRS Patologi"
                width={32}
                height={32}
                className="object-contain p-0.5"
              />
            </div>
            <span className="text-sm font-bold tracking-tight text-[var(--color-ink)]">
              SIMRS Patologi
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden h-11 w-11 rounded-[var(--radius-control)] inline-flex items-center justify-center text-[var(--color-muted)] hover:bg-[var(--color-paper-2)]"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
              Menu Utama
            </p>
            {primary.map(renderNavLink)}
          </div>

          {monitoring.length > 0 && (
            <div className="space-y-1 pt-3 border-t border-[var(--color-rule)]">
              <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Pantau Unit (Hanya Baca)
              </p>
              {monitoring.map(renderNavLink)}
            </div>
          )}
        </nav>

        {/* Satu titik kontrol akun & peran di bagian bawah sidebar */}
        <div className="p-3.5 border-t border-[var(--color-rule)] space-y-3 bg-[var(--color-paper)]/60">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-[var(--color-accent-soft)] border border-[var(--color-accent-border)] text-[var(--color-accent)] text-xs font-bold flex items-center justify-center shrink-0">
              {initials || 'DR'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--color-ink)] truncate">
                {identity.actorName}
              </p>
              <p className="text-[11px] text-[var(--color-muted)] truncate">
                {identity.department}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="sidebar-role-select" className="sr-only">
              Ganti peran praktisi
            </label>
            <select
              id="sidebar-role-select"
              value={currentRole}
              onChange={(e) => handleRoleSwitch(e.target.value as UserRole)}
              className="w-full h-8 px-2 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-xs font-medium text-[var(--color-ink-2)] cursor-pointer"
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full h-9 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar / Intro 3D
          </button>
        </div>
      </aside>

      {/* Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden h-11 w-11 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] inline-flex items-center justify-center text-[var(--text)]"
              aria-label="Buka navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-xs font-medium text-[var(--color-muted)]">
              {currentRole}
            </span>
            <span
              className={cn(
                'hidden sm:inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border',
                mode === 'practice'
                  ? 'bg-[var(--surface-2)] text-[var(--text)] border-[var(--line-strong)]'
                  : 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
              )}
            >
              {mode === 'practice' ? 'Mode Praktik (Dari 0)' : 'Mode Simulasi'}
            </span>
          </div>

          <span
            className={cn(
              'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border',
              supabaseReady
                ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                : 'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]'
            )}
          >
            {supabaseReady ? 'Supabase terhubung' : 'Mode simulasi'}
          </span>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-7 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
