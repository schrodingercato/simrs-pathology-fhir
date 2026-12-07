'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ClipboardPlus,
  Database,
  FileCode2,
  FlaskConical,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

interface SidebarProps {
  children: React.ReactNode;
  supabaseReady: boolean;
}

const NAV_ITEMS = [
  {
    href: '/',
    label: 'Dashboard Utama',
    subtitle: 'Ringkasan & Audit Trail',
    icon: LayoutDashboard,
    owner: 'Lead / Shared',
  },
  {
    href: '/dokter',
    label: 'Portal Dokter Pengirim',
    subtitle: 'CPOE, Riwayat & PDF',
    icon: Stethoscope,
    owner: 'Anggota 1',
  },
  {
    href: '/lab',
    label: 'Workbench Patologi',
    subtitle: 'Spesimen, PK & PA',
    icon: FlaskConical,
    owner: 'Anggota 2',
  },
];

const API_ROUTES = [
  {
    path: '/api/orders',
    label: 'Orders & Specimens API',
    owner: 'Anggota 3',
    icon: ClipboardPlus,
  },
  {
    path: '/api/lis/fhir',
    label: 'LIS & HL7 FHIR R4 Bridge',
    owner: 'Anggota 4',
    icon: FileCode2,
  },
];

const ROLES: UserRole[] = [
  'Dokter Pengirim',
  'Analis Lab / ATLM',
  'Dokter Spesialis Patologi',
];

export function Sidebar({ children, supabaseReady }: SidebarProps) {
  const pathname = usePathname();
  const { currentRole, identity, setCurrentRole } = useUserRole();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-72 bg-white/90 backdrop-blur-xl border-r border-slate-200/80 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="h-16 px-5 border-b border-slate-200/80 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-slate-900 leading-none">
                SIMRS Patologi
              </p>
              <p className="text-[11px] font-medium text-teal-700 mt-1">
                HL7 FHIR R4 • LOINC • SNOMED
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">
          <div>
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Modul Antarmuka
            </p>
            <div className="space-y-1">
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
                      'group flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-all',
                      active
                        ? 'bg-teal-50/90 border-teal-200 text-teal-900 shadow-2xs'
                        : 'border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-5 w-5 mt-0.5 shrink-0',
                        active
                          ? 'text-teal-700'
                          : 'text-slate-400 group-hover:text-slate-700'
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">
                          {item.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {item.subtitle}
                      </p>
                      <span className="inline-block mt-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {item.owner}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          <div>
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Endpoint Backend & FHIR
            </p>
            <div className="space-y-1.5 px-1">
              {API_ROUTES.map((api) => {
                const Icon = api.icon;
                return (
                  <a
                    key={api.path}
                    href={api.path}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl border border-slate-200/70 bg-slate-50/70 hover:bg-slate-100 transition-colors"
                  >
                    <Icon className="h-4 w-4 text-sky-700 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {api.label}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {api.path} • {api.owner}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-200/80 bg-slate-50/60">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0" />
            <span>Audit Trail & Standar Klinis Aktif</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Role aktif:{' '}
            <span className="font-semibold text-slate-700">{currentRole}</span>
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Glass Header Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/80 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border',
                  supabaseReady
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                )}
              >
                <Database className="h-3.5 w-3.5" />
                {supabaseReady
                  ? 'Supabase Terhubung'
                  : 'Mode Demo (Env Belum Diisi)'}
              </span>
            </div>
          </div>

          {/* Simulasi Role Switcher di Pojok Kanan Atas */}
          <div className="flex items-center gap-3">
            <div className="hidden md:block text-right">
              <p className="text-xs font-semibold text-slate-800 leading-tight">
                {identity.actorName}
              </p>
              <p className="text-[11px] text-slate-500">{identity.department}</p>
            </div>
            <div className="flex items-center gap-2 bg-slate-100/90 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <UserCheck className="h-4 w-4 text-teal-700 shrink-0" />
              <label htmlFor="role-switcher" className="sr-only">
                Simulasi Role Switcher
              </label>
              <select
                id="role-switcher"
                value={currentRole}
                onChange={(e) => setCurrentRole(e.target.value as UserRole)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    Role: {role}
                  </option>
                ))}
              </select>
            </div>
            <span
              className={cn(
                'hidden xl:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border',
                ROLE_IDENTITIES[currentRole].badgeColor
              )}
            >
              {currentRole}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
