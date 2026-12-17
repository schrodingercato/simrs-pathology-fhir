'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  ArrowDown,
  ArrowRight,
  Building2,
  Check,
  Database,
  FlaskConical,
  LogIn,
  Network,
  ShieldCheck,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { HospitalStoryCanvas } from '@/components/HospitalStoryCanvas';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

const STORY_CHAPTERS = [
  {
    id: 'bab-rumah-sakit',
    label: 'Rumah Sakit',
    title: 'Ekosistem SIMRS Patologi Terpadu',
    body: 'Dari permintaan dokter di poli dan IGD hingga verifikasi hasil patologi, seluruh siklus klinis berjalan dalam satu alur terukur dan terekam otomatis.',
    detail: 'Standar internasional HL7 FHIR R4, LOINC, dan SNOMED CT.',
  },
  {
    id: 'bab-lab-patologi',
    label: 'Lab Patologi',
    title: 'Presisi Analis di Ruang Laboratorium Patologi',
    body: 'Kamera menyorot meja kerja analis laboratorium: validasi barcode spesimen pre-analitik, pembacaan preparat mikroskopis H&E, serta integrasi instrumen analyzer.',
    detail: 'Pemantauan Turnaround Time (TAT) sesuai SLA rumah sakit.',
  },
  {
    id: 'bab-interoperabilitas',
    label: 'Standar FHIR',
    title: 'Interoperabilitas SATUSEHAT & Keselamatan Pasien',
    body: 'Setiap nilai kritis langsung memicu protokol Read-Back KARS/JCI kepada DPJP, sementara payload ServiceRequest siap disinkronkan ke SATUSEHAT Kemenkes RI.',
    detail: 'Setiap tindakan klinis tercatat pada jejak audit permanen.',
  },
];

const ROLE_OPTIONS: Array<{
  role: UserRole;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'Admin SIMRS',
    summary: 'Host alur sistem, pendaftaran pasien, dan ringkasan operasional.',
    icon: Building2,
  },
  {
    role: 'Dokter Pengirim',
    summary: 'Permintaan pemeriksaan CPOE, riwayat hasil, dan cetak PDF.',
    icon: Stethoscope,
  },
  {
    role: 'Analis Lab / ATLM',
    summary: 'Validasi barcode spesimen dan pencatatan hasil laboratorium.',
    icon: FlaskConical,
  },
  {
    role: 'Dokter Spesialis Patologi',
    summary: 'Verifikasi laporan PK/PA serta otorisasi sign-off final.',
    icon: ShieldCheck,
  },
  {
    role: 'IT RS / Interoperabilitas',
    summary: 'Sinkronisasi HL7 FHIR R4, SATUSEHAT Kemenkes RI, dan audit trail.',
    icon: Network,
  },
];

export function HospitalStoryLanding() {
  const { login } = useUserRole();
  const storyTrackRef = useRef<HTMLDivElement | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeChapter, setActiveChapter] = useState(0);

  // State Mode Entry (Simulasi vs Praktik)
  const [entryMode, setEntryMode] = useState<'simulation' | 'practice'>(
    'simulation'
  );

  // Mode Simulasi State
  const [simRole, setSimRole] = useState<UserRole>('Dokter Pengirim');
  const [simName, setSimName] = useState(
    ROLE_IDENTITIES['Dokter Pengirim'].actorName
  );

  // Mode Praktik State (Daftar / Login Akun Supabase)
  const [practiceAuthTab, setPracticeAuthTab] = useState<'register' | 'login'>(
    'register'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [sipNumber, setSipNumber] = useState('');
  const [password, setPassword] = useState('');
  const [practiceRole, setPracticeRole] =
    useState<UserRole>('Dokter Pengirim');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      const track = storyTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
      const passed = Math.min(Math.max(-rect.top, 0), scrollable);
      const pct = passed / scrollable;
      setScrollProgress(pct);

      if (pct < 0.34) setActiveChapter(0);
      else if (pct < 0.72) setActiveChapter(1);
      else setActiveChapter(2);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const jumpToElement = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectSimRole = (role: UserRole) => {
    setSimRole(role);
    setSimName(ROLE_IDENTITIES[role].actorName);
  };

  const handleSimulationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(simRole, simName, { mode: 'simulation' });
  };

  const handlePracticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const endpoint =
        practiceAuthTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        practiceAuthTab === 'register'
          ? {
              email,
              password,
              fullName,
              sipNumber,
              role: practiceRole,
            }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        account?: {
          email: string;
          full_name: string;
          role: UserRole;
        };
      };

      if (!res.ok || !json.account) {
        setAuthError(json.error ?? 'Gagal memproses autentikasi praktik.');
        return;
      }

      login(json.account.role, json.account.full_name, {
        mode: 'practice',
        email: json.account.email,
      });
    } catch {
      setAuthError('Terjadi kendala jaringan. Periksa koneksi Anda.');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Header Navigasi Tetap */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-[var(--radius-md)] border border-[var(--line)] bg-white overflow-hidden flex items-center justify-center shrink-0">
            <Image
              src="/images/logo-rs.jpg"
              alt="Logo SIMRS Patologi"
              width={32}
              height={32}
              className="object-contain p-0.5"
            />
          </div>
          <span className="text-sm font-bold text-[var(--text)]">
            SIMRS Patologi
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-1" aria-label="Bab cerita">
          {STORY_CHAPTERS.map((chapter, idx) => (
            <button
              key={chapter.id}
              type="button"
              onClick={() => jumpToElement(chapter.id)}
              className={`px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-medium cursor-pointer ${
                activeChapter === idx
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {chapter.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => jumpToElement('masuk-workspace')}
          className="h-10 px-3.5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          Lewati ke Masuk
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* BAGIAN 1–3: 3D DAYLIGHT CLINICAL STUDIO SCROLLYTELLING */}
      <section ref={storyTrackRef} className="relative pt-14">
        {/* Kanvas 3D Sticky */}
        <div className="sticky top-14 h-[calc(100vh-3.5rem)] w-full overflow-hidden border-b border-[var(--line)]">
          <HospitalStoryCanvas progress={scrollProgress} />

          {/* Indikator Kemajuan Halus di Bawah Layar */}
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 sm:left-8 sm:right-8 flex items-center justify-between gap-4">
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-mono text-[var(--text-muted)]">
              Bab {activeChapter + 1}/3 — {STORY_CHAPTERS[activeChapter].label}
            </div>
            <div className="hidden sm:flex items-center gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-[var(--radius-md)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
              <span>Gulir ke bawah untuk zoom ke Lab Patologi</span>
              <ArrowDown className="h-3.5 w-3.5 text-[var(--accent)]" />
            </div>
          </div>
        </div>

        {/* Kartu Narasi Mengalir di Sisi Kiri */}
        <div className="relative z-10 -mt-[calc(100vh-3.5rem)] pointer-events-none">
          {STORY_CHAPTERS.map((chapter, idx) => (
            <div
              key={chapter.id}
              id={chapter.id}
              className="min-h-[92vh] flex items-end sm:items-center px-4 sm:px-8 pb-16 sm:pb-0 max-w-6xl mx-auto"
            >
              <div className="pointer-events-auto card-elevated w-full max-w-md p-6 space-y-3 bg-[var(--surface)]">
                <p className="font-mono text-xs font-semibold text-[var(--accent)]">
                  Tahap {idx + 1} dari 3
                </p>
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)] leading-snug">
                  {chapter.title}
                </h1>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {chapter.body}
                </p>
                <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--line)]">
                  {chapter.detail}
                </p>
                <div className="pt-1 flex items-center gap-2">
                  {idx < STORY_CHAPTERS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => jumpToElement(STORY_CHAPTERS[idx + 1].id)}
                      className="h-10 px-3.5 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      Lanjut ke {STORY_CHAPTERS[idx + 1].label}
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => jumpToElement('masuk-workspace')}
                      className="h-10 px-4 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      Pilih Mode &amp; Masuk Workspace
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* BAGIAN 4: GERBANG PILIH MODE (SIMULASI VS PRAKTIK MULAI DARI 0) */}
      <section
        id="masuk-workspace"
        className="py-16 px-4 sm:px-8 max-w-5xl mx-auto space-y-8"
      >
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-[var(--text)]">
            Pilih Mode Ruang Kerja
          </h2>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Gunakan Mode Simulasi untuk meninjau data pasien siap pakai, atau
            Mode Praktik untuk membuat akun baru dan berlatih alur SIMRS Patologi
            dari nol di database Supabase.
          </p>
        </div>

        {/* Pemilih Mode */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setEntryMode('simulation')}
            className={`card-elevated p-5 text-left space-y-2 cursor-pointer ${
              entryMode === 'simulation'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'hover:bg-[var(--surface-2)]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-bold text-[var(--text)]">
                Mode Simulasi (Demo Siap Pakai)
              </span>
              {entryMode === 'simulation' && (
                <Check className="h-4 w-4 text-[var(--accent)]" />
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Langsung masuk tanpa registrasi. Sudah dilengkapi pasien contoh,
              order lab, spesimen, peringatan nilai kritis, dan hasil sinoptik PA.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setEntryMode('practice')}
            className={`card-elevated p-5 text-left space-y-2 cursor-pointer ${
              entryMode === 'practice'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'hover:bg-[var(--surface-2)]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-bold text-[var(--text)]">
                Mode Praktik (Mulai dari 0)
              </span>
              {entryMode === 'practice' && (
                <Check className="h-4 w-4 text-[var(--accent)]" />
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Buat akun praktisi baru di Supabase, login, lalu mulai dari 0 pasien
              dan 0 order. Cocok untuk praktikum end-to-end dan reset kapan saja.
            </p>
          </button>
        </div>

        {/* Panel Form Berdasarkan Mode */}
        {entryMode === 'simulation' ? (
          <form
            onSubmit={handleSimulationSubmit}
            className="card-elevated p-6 sm:p-7 space-y-5 max-w-2xl"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <Database className="h-4 w-4 text-[var(--accent)]" />
              <span>Akses Cepat Mode Simulasi</span>
            </div>

            <fieldset className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <legend className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                Pilih Peran Praktisi
              </legend>
              {ROLE_OPTIONS.map((item) => {
                const Icon = item.icon;
                const active = simRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => handleSelectSimRole(item.role)}
                    className={`p-3 rounded-[var(--radius-md)] border text-left space-y-1.5 cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <p className="text-xs font-bold text-[var(--text)]">
                      {item.role}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                      {item.summary}
                    </p>
                  </button>
                );
              })}
            </fieldset>

            <div>
              <label
                htmlFor="sim-name"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Nama Praktisi
              </label>
              <input
                id="sim-name"
                type="text"
                required
                value={simName}
                onChange={(e) => setSimName(e.target.value)}
                className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
              />
            </div>

            <button
              type="submit"
              className="h-11 px-5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              Masuk Mode Simulasi
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form
            onSubmit={handlePracticeSubmit}
            className="card-elevated p-6 sm:p-7 space-y-5 max-w-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--text)]">
                  Akun Praktik SIMRS (Supabase)
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Data pasien dan order terisolasi per akun mulai dari nol.
                </p>
              </div>
              <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--line)] bg-[var(--bg)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPracticeAuthTab('register');
                    setAuthError(null);
                  }}
                  className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    practiceAuthTab === 'register'
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Buat Akun Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPracticeAuthTab('login');
                    setAuthError(null);
                  }}
                  className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    practiceAuthTab === 'login'
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Login Akun
                </button>
              </div>
            </div>

            {practiceAuthTab === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="prk-fullname"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Nama Lengkap &amp; Gelar
                  </label>
                  <input
                    id="prk-fullname"
                    type="text"
                    required
                    placeholder="dr. Alya Rahma, Sp.PK"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="prk-role"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Peran Praktisi
                  </label>
                  <select
                    id="prk-role"
                    value={practiceRole}
                    onChange={(e) => setPracticeRole(e.target.value as UserRole)}
                    className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="prk-email"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Email Praktisi
                </label>
                <input
                  id="prk-email"
                  type="email"
                  required
                  placeholder="nama@rumahsakit.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
                />
              </div>

              <div>
                <label
                  htmlFor="prk-password"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Kata Sandi
                </label>
                <input
                  id="prk-password"
                  type="password"
                  required
                  minLength={4}
                  placeholder="Minimal 4 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
                />
              </div>
            </div>

            {practiceAuthTab === 'register' && (
              <div>
                <label
                  htmlFor="prk-sip"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Nomor SIP / STR (Opsional)
                </label>
                <input
                  id="prk-sip"
                  type="text"
                  placeholder="SIP-503/2026/001"
                  value={sipNumber}
                  onChange={(e) => setSipNumber(e.target.value)}
                  className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm font-mono text-[var(--text)]"
                />
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--danger-line)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="h-11 px-5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {authLoading
                ? 'Memproses...'
                : practiceAuthTab === 'register'
                  ? 'Daftarkan Akun & Mulai Praktik dari 0'
                  : 'Masuk ke Ruang Praktik'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
