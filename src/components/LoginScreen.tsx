'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  Check,
  FlaskConical,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

const ROLE_OPTIONS: Array<{
  role: UserRole;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'Dokter Pengirim',
    summary: 'Permintaan pemeriksaan CPOE dan pemantauan hasil pasien.',
    icon: Stethoscope,
  },
  {
    role: 'Analis Lab / ATLM',
    summary: 'Validasi spesimen barcode dan pencatatan hasil laboratorium.',
    icon: FlaskConical,
  },
  {
    role: 'Dokter Spesialis Patologi',
    summary: 'Verifikasi laporan PK/PA serta otorisasi sign-off final.',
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

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setPractitionerName(ROLE_IDENTITIES[role].actorName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(selectedRole, practitionerName);
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)] grid grid-cols-1 lg:grid-cols-12">
      {/* Panel Kiri: Visual Laboratorium Klinis + Identitas */}
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-[#0F766E] text-white p-12 flex-col justify-between">
        <Image
          src="/images/login-lab.jpg"
          alt="Aktivitas preparasi spesimen laboratorium klinis"
          fill
          priority
          sizes="42vw"
          className="object-cover object-center opacity-35 mix-blend-luminosity"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#083B37]/95 via-[#0F766E]/80 to-[#0F766E]/70"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-white shadow-sm overflow-hidden flex items-center justify-center shrink-0">
            <Image
              src="/images/logo-rs.jpg"
              alt="Logo RS SIMRS Patologi"
              width={44}
              height={44}
              className="object-contain p-1"
            />
          </div>
          <span className="text-lg font-bold tracking-tight">
            SIMRS Patologi
          </span>
        </div>

        <div className="relative z-10 space-y-6 max-w-sm">
          <h2 className="text-3xl font-bold leading-tight text-white">
            Ruang kerja terpadu Patologi Klinik dan Patologi Anatomi.
          </h2>
          <p className="text-sm text-teal-100 leading-relaxed">
            Alur permintaan CPOE, pelacakan spesimen, hingga pelaporan diagnostik
            berstandar HL7 FHIR R4, SATUSEHAT, LOINC, dan SNOMED CT.
          </p>
          <ul className="space-y-3 pt-2 text-sm text-teal-50">
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 text-teal-200 shrink-0" />
              <span>Pemantauan Turnaround Time (TAT) &amp; SLA</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 text-teal-200 shrink-0" />
              <span>Protokol Read-Back nilai kritis (KARS/JCI)</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 text-teal-200 shrink-0" />
              <span>Siap sinkronisasi HL7 FHIR R4 SATUSEHAT</span>
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-xs text-teal-200">
          Instalasi Laboratorium &amp; Patologi Rumah Sakit
        </p>
      </div>

      {/* Panel Kanan: Form Masuk */}
      <div className="lg:col-span-7 flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="h-9 w-9 rounded-lg border border-[var(--color-rule)] bg-white overflow-hidden flex items-center justify-center">
              <Image
                src="/images/logo-rs.jpg"
                alt="Logo RS SIMRS Patologi"
                width={36}
                height={36}
                className="object-contain p-0.5"
              />
            </div>
            <span className="text-lg font-bold text-[var(--color-ink)]">
              SIMRS Patologi
            </span>
          </div>

          <div>
            <h1 className="text-2xl font-bold text-[var(--color-ink)]">
              Masuk ke Ruang Kerja
            </h1>
            <p className="text-sm text-[var(--color-muted)] mt-1">
              Pilih peran praktisi untuk menyesuaikan akses dan antrean tugas Anda.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="card-elevated p-6 space-y-5"
          >
            <fieldset className="space-y-2.5">
              <legend className="text-xs font-semibold text-[var(--color-ink-2)] mb-1">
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
                    className={`w-full text-left px-3.5 py-3 rounded-[var(--radius-control)] border flex items-start gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                        : 'border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper)]'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 mt-0.5 shrink-0 ${
                        active
                          ? 'text-[var(--color-accent)]'
                          : 'text-[var(--color-muted)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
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
                className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5"
              >
                Nama Praktisi
              </label>
              <input
                id="login-name"
                type="text"
                required
                value={practitionerName}
                onChange={(e) => setPractitionerName(e.target.value)}
                className="w-full h-10 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-sm text-[var(--color-ink)]"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 px-4 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              Masuk ke Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
