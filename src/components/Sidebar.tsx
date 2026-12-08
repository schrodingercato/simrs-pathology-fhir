'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Stethoscope,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { LoginScreen } from '@/components/LoginScreen';
import { useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

interface SidebarProps {
  children: React.ReactNode;
  supabaseReady: boolean;
}

const NAV_ITEMS = [
  {
    href: '/',
    label: 'Ringkasan',
    icon: LayoutDashboard,
  },
  {
    href: '/dokter',
    label: 'Portal Dokter',
    icon: Stethoscope,
  },
  {
    href: '/lab',
    label: 'Workbench Lab',
    icon: FlaskConical,
  },
];

const ROLES: UserRole[] = [
  'Dokter Pengirim',
  'Analis Lab / ATLM',
  'Dokter Spesialis Patologi',
];

export function Sidebar({ children, supabaseReady }: SidebarProps) {
  const pathname = usePathname();
  const { hydrated, isAuthenticated, currentRole, identity, setCurrentRole, logout } =
    useUserRole();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[var(--color-paper)] flex items-center justify-center text-sm text-[var(--color-muted)]">
        Memuat ruang kerja...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Rail Navigasi */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-60 bg-[var(--color-surface)] border-r border-[var(--color-rule)] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="h-14 px-5 border-b border-[var(--color-rule)] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-[var(--color-accent)]" />
            <span className="text-base font-bold tracking-tight text-[var(--color-ink)]">
              SIMRS Patologi
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-[var(--radius-control)] text-[var(--color-muted)] hover:bg-[var(--color-paper-2)]"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-[var(--radius-control)] text-sm font-medium transition-colors',
                  active
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent-deep)] font-semibold'
                    : 'text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active
                      ? 'text-[var(--color-accent)]'
                      : 'text-[var(--color-muted)]'
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--color-rule)] space-y-3">
          <div>
            <p className="text-xs font-semibold text-[var(--color-ink)] truncate">
              {identity.actorName}
            </p>
            <p className="text-xs text-[var(--color-muted)] truncate">
              {identity.department}
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full h-9 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule)] text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar / Ganti Akun
          </button>
        </div>
      </aside>

      {/* Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-[var(--color-paper)]/95 backdrop-blur-sm border-b border-[var(--color-rule)] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              aria-label="Buka navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-xs font-medium text-[var(--color-muted)]">
              {supabaseReady ? 'Basis data terhubung' : 'Mode simulasi lokal'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="role-switcher"
              className="hidden sm:inline text-xs text-[var(--color-muted)]"
            >
              Peran aktif:
            </label>
            <select
              id="role-switcher"
              value={currentRole}
              onChange={(e) => setCurrentRole(e.target.value as UserRole)}
              className="h-9 px-2.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-xs font-medium text-[var(--color-ink)] cursor-pointer"
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-5xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
