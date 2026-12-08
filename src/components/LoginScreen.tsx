'use client';

import React, { useState } from 'react';
import { ArrowRight, FlaskConical, ShieldCheck, Stethoscope } from 'lucide-react';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

const ROLE_OPTIONS: Array<{
  role: UserRole;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'Dokter Pengirim',
    summary: 'Buat order pemeriksaan patologi dan lihat hasil pasien.',
    icon: Stethoscope,
  },
  {
    role: 'Analis Lab / ATLM',
    summary: 'Terima spesimen barcode dan input hasil pemeriksaan.',
    icon: FlaskConical,
  },
  {
    role: 'Dokter Spesialis Patologi',
    summary: 'Verifikasi laporan klinis, sinoptik PA, dan sign-off final.',
    icon: ShieldCheck,
  },
];

export function LoginScreen() {
  const { login } = useUserRole();
  const [selectedRole, setSelectedRole] =
    useState<UserRole>('Dokter Pengirim');
  const [practitionerName, setPractitionerName] = useState(
    ROLE_IDENTITIES['Dokter Pengirim'].actorName
  );
  const [accessPin, setAccessPin] = useState('1234');

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setPractitionerName(ROLE_IDENTITIES[role].actorName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(selectedRole, practitionerName);
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[var(--color-paper)]">
      <div className="w-full max-w-md bg-[var(--color-surface)] border border-[var(--color-rule)] rounded-[var(--radius-card)] p-7 sm:p-8">
        <div className="mb-7">
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            SIMRS Patologi
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1.5 leading-relaxed">
            Pilih peran klinis Anda untuk masuk ke ruang kerja Patologi Klinik
            dan Patologi Anatomi.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[var(--color-ink-2)] mb-2">
              Peran Praktisi
            </legend>
            {ROLE_OPTIONS.map((item) => {
              const Icon = item.icon;
              const active = selectedRole === item.role;
              return (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => handleSelectRole(item.role)}
                  className={`w-full text-left px-3.5 py-3 rounded-[var(--radius-control)] border flex items-start gap-3 transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                      : 'border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 mt-0.5 shrink-0 ${
                      active
                        ? 'text-[var(--color-accent)]'
                        : 'text-[var(--color-muted)]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--color-ink)]">
                      {item.role}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] mt-0.5 leading-snug">
                      {item.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </fieldset>

          <div>
            <label
              htmlFor="login-name"
              className="block text-sm font-medium text-[var(--color-ink-2)] mb-1.5"
            >
              Nama Praktisi
            </label>
            <input
              id="login-name"
              type="text"
              required
              value={practitionerName}
              onChange={(e) => setPractitionerName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-sm text-[var(--color-ink)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="login-pin"
                className="block text-sm font-medium text-[var(--color-ink-2)]"
              >
                PIN Akses (Simulasi)
              </label>
              <span className="text-xs font-mono text-[var(--color-muted)]">
                Default: 1234
              </span>
            </div>
            <input
              id="login-pin"
              type="password"
              required
              value={accessPin}
              onChange={(e) => setAccessPin(e.target.value)}
              className="w-full h-11 px-3.5 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-sm font-mono text-[var(--color-ink)]"
            />
          </div>

          <button
            type="submit"
            className="w-full h-11 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            Masuk ke Workspace
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
