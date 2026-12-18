'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Database,
  FlaskConical,
  LogIn,
  Microscope,
  Network,
  ShieldCheck,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { HospitalStoryCanvas } from '@/components/HospitalStoryCanvas';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

interface StoryChapter {
  id: string;
  stepNumber: string;
  shortLabel: string;
  roleBadge: string;
  headline: string;
  narrative: string;
  handoffFrom: string;
  handoffPayload: string;
  handoffTo: string;
  highlights: [string, string];
  icon: React.ComponentType<{ className?: string }>;
}

const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'bab-admin-simrs',
    stepNumber: '01',
    shortLabel: 'Admin RS',
    roleBadge: 'Admin SIMRS · Pintu Masuk Pasien',
    headline: 'Satu kali daftar, terekam di seluruh unit.',
    narrative:
      'Pasien datang membawa keluhan klinis. Admin mendaftarkan identitas dan menerbitkan satu Nomor Rekam Medis (RM) — sejak detik ini, poli, laboratorium, hingga ruang patologi membaca profil pasien yang sama tanpa tulis ulang.',
    handoffFrom: 'Admin SIMRS',
    handoffPayload: 'Nomor RM & Profil Pasien',
    handoffTo: 'Dokter Pengirim',
    highlights: [
      'Identitas tunggal bebas duplikasi',
      'Terhubung langsung ke ruang periksa',
    ],
    icon: Building2,
  },
  {
    id: 'bab-dokter-cpoe',
    stepNumber: '02',
    shortLabel: 'Dokter',
    roleBadge: 'Dokter Pengirim · Order CPOE Patologi',
    headline: 'Dokter memesan tes langsung dari ruang periksa.',
    narrative:
      'Kamera meluncur ke meja dokter. Usai memeriksa pasien, dokter memilih tes Patologi Klinik (Troponin I, HbA1c) maupun Patologi Anatomi (biopsi jaringan) berstandar LOINC lengkap dengan prioritas Rutin, Urgent, atau STAT.',
    handoffFrom: 'Dokter Pengirim',
    handoffPayload: 'Order CPOE + Kode LOINC',
    handoffTo: 'Analis Lab / ATLM',
    highlights: [
      'Katalog terstandar LOINC & SNOMED CT',
      'Timer SLA / Turnaround Time langsung berjalan',
    ],
    icon: Stethoscope,
  },
  {
    id: 'bab-analis-lab',
    stepNumber: '03',
    shortLabel: 'Analis Lab',
    roleBadge: 'Analis Lab / ATLM · Pra-Analitik & Uji',
    headline: 'Sampel dilabeli barcode dan dicek mutunya.',
    narrative:
      'Di ruang laboratorium, analis mengambil sampel darah atau jaringan, memindai barcode unik agar tidak tertukar, memeriksa kelayakan spesimen di dekat sentrifus, lalu menjalankan pengujian di analyzer hingga draf hasil terbentuk.',
    handoffFrom: 'Analis Lab / ATLM',
    handoffPayload: 'Barcode Spesimen & Draf Hasil',
    handoffTo: 'Dokter Spesialis Patologi',
    highlights: [
      'Validasi barcode cegah salah sampel',
      'Deteksi otomatis angka di luar rujukan',
    ],
    icon: FlaskConical,
  },
  {
    id: 'bab-dokter-patologi',
    stepNumber: '04',
    shortLabel: 'Patolog',
    roleBadge: 'Dokter Spesialis Patologi · Mikroskopi & Sign-Off',
    headline: 'Telaah mikroskopis hingga tanda tangan final.',
    narrative:
      'Kamera menyorot mikroskop binokular dan preparat H&E. Dokter Sp.PK / Sp.PA memverifikasi kesesuaian hasil serta foto jaringan. Bila muncul nilai kritis yang mengancam keselamatan pasien, protokol Read-Back KARS/JCI wajib terekam sebelum pengesahan.',
    handoffFrom: 'Dokter Patologi',
    handoffPayload: 'Laporan Final Terverifikasi',
    handoffTo: 'IT RS & Dokter Pengirim',
    highlights: [
      'Laporan sinoptik PA + foto preparat H&E',
      'Protokol Read-Back nilai kritis terdokumentasi',
    ],
    icon: Microscope,
  },
  {
    id: 'bab-it-satusehat',
    stepNumber: '05',
    shortLabel: 'IT RS',
    roleBadge: 'IT RS / Interoperabilitas · SATUSEHAT Kemenkes RI',
    headline: 'Data tervalidasi mengalir aman ke SATUSEHAT.',
    narrative:
      'Hanya peran IT RS yang berwenang memicu pengiriman lintas sistem. Laporan final dikonversi otomatis ke format HL7 FHIR R4 (Encounter, ServiceRequest, Observation), dikirim ke server SATUSEHAT, dan setiap aksesnya terkunci dalam Jejak Audit.',
    handoffFrom: 'IT RS / Interoperabilitas',
    handoffPayload: 'FHIR R4 (201 Created) + Audit Trail',
    handoffTo: 'Dokter & Rekam Medis Nasional',
    highlights: [
      'Matriks hak akses ketat per peran (RBAC)',
      'Terhubung langsung ke SATUSEHAT Sandbox',
    ],
    icon: Network,
  },
  {
    id: 'bab-kembali-dokter',
    stepNumber: '06',
    shortLabel: 'Hasil Dokter',
    roleBadge: 'Kembali ke Dokter Pengirim · Keputusan Terapi',
    headline: 'Siklus tuntas — hasil siap dipakai merawat pasien.',
    narrative:
      'Jalur data kembali ke ruang konsultasi dokter pengirim. Laporan patologi resmi lengkap dengan grafik tren, penanda nilai kritis, dan PDF berkop RS siap dipakai menentukan terapi. Sekarang giliran Anda menjajal langsung di Mode Simulasi atau Mode Praktik dari 0.',
    handoffFrom: 'Alur Selesai',
    handoffPayload: 'PDF Resmi & Grafik Tren Klinis',
    handoffTo: 'Ruang Kerja SIMRS',
    highlights: [
      'Mode Simulasi: pasien & hasil contoh siap demo',
      'Mode Praktik: buat akun & latihan mulai dari 0',
    ],
    icon: CheckCircle2,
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function stageProgress(local: number, start: number, end: number): number {
  return clamp((local - start) / (end - start), 0, 1);
}

export function HospitalStoryLanding() {
  const { login } = useUserRole();
  const storyTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef(0);
  const activeIdxRef = useRef(0);
  const beat1Ref = useRef<HTMLDivElement | null>(null);
  const beat2Ref = useRef<HTMLParagraphElement | null>(null);
  const beat3Ref = useRef<HTMLDivElement | null>(null);
  const introHintRef = useRef<HTMLParagraphElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);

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
    let rafId = 0;
    const total = STORY_CHAPTERS.length;

    const applyScroll = () => {
      rafId = 0;
      const track = storyTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
      const pct = clamp(-rect.top / scrollable, 0, 1);
      scrollProgressRef.current = pct;

      const scaled = clamp(pct, 0, 0.9999) * total;
      const idx = Math.min(Math.floor(scaled), total - 1);
      const local = scaled - idx;

      if (idx !== activeIdxRef.current) {
        activeIdxRef.current = idx;
        setActiveChapterIndex(idx);
      }

      const isFirst = idx === 0;
      const isLast = idx === total - 1;
      const exitFade = isLast ? 1 : 1 - stageProgress(local, 0.76, 0.92);

      const b1In = isFirst ? 1 : stageProgress(local, 0.02, 0.16);
      const b2In = isFirst
        ? stageProgress(local, 0.06, 0.26)
        : stageProgress(local, 0.16, 0.34);
      const b3In = isFirst
        ? stageProgress(local, 0.24, 0.46)
        : stageProgress(local, 0.34, 0.52);
      const hintOp = isFirst ? 1 - stageProgress(local, 0.02, 0.14) : 0;

      if (beat1Ref.current) {
        beat1Ref.current.style.opacity = (b1In * exitFade).toFixed(3);
        beat1Ref.current.style.transform = `translate3d(0, ${((1 - b1In) * 16 - (1 - exitFade) * 10).toFixed(1)}px, 0)`;
      }
      if (beat2Ref.current) {
        beat2Ref.current.style.opacity = (b2In * exitFade).toFixed(3);
        beat2Ref.current.style.transform = `translate3d(0, ${((1 - b2In) * 18 - (1 - exitFade) * 10).toFixed(1)}px, 0)`;
      }
      if (beat3Ref.current) {
        beat3Ref.current.style.opacity = (b3In * exitFade).toFixed(3);
        beat3Ref.current.style.transform = `translate3d(0, ${((1 - b3In) * 20 - (1 - exitFade) * 10).toFixed(1)}px, 0)`;
      }
      if (introHintRef.current) {
        introHintRef.current.style.opacity = hintOp.toFixed(3);
        introHintRef.current.style.display = hintOp > 0.02 ? 'inline-flex' : 'none';
      }
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.max(0.04, pct).toFixed(4)})`;
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyScroll);
      }
    };

    applyScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const totalChapters = STORY_CHAPTERS.length;
  const activeChapter = STORY_CHAPTERS[activeChapterIndex];
  const isLastChapter = activeChapterIndex === totalChapters - 1;

  const jumpToChapter = (chapterIndex: number) => {
    const track = storyTrackRef.current;
    if (!track) return;
    const clampedIdx = clamp(chapterIndex, 0, totalChapters - 1);
    const trackTop = track.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
    // Lompat ke posisi 58% bab: tepat di close-up zoom ruangan & semua teks bertahap sudah tampil utuh
    const targetProgress = (clampedIdx + 0.58) / totalChapters;
    window.scrollTo({
      top: trackTop + targetProgress * scrollable,
      behavior: 'smooth',
    });
  };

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

  const ActiveIcon = activeChapter.icon;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Header Navigasi Tetap */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--line)] px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="h-8 w-8 rounded-[var(--radius-md)] border border-[var(--line)] bg-white overflow-hidden flex items-center justify-center shrink-0">
            <Image
              src="/images/logo-rs.jpg"
              alt="Logo SIMRS Patologi"
              width={32}
              height={32}
              className="object-contain p-0.5"
            />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-bold text-[var(--text)]">
              SIMRS Patologi
            </span>
            <span className="hidden sm:block text-[10px] font-medium text-[var(--text-muted)]">
              Tur 3D Interaktif · HL7 FHIR R4 &amp; SATUSEHAT
            </span>
          </div>
        </div>

        <nav
          className="hidden lg:flex items-center gap-1"
          aria-label="Navigasi alur cerita 6 tahap"
        >
          {STORY_CHAPTERS.map((chapter, idx) => (
            <button
              key={chapter.id}
              type="button"
              onClick={() => jumpToChapter(idx)}
              className={`px-2.5 py-1.5 rounded-[var(--radius-md)] text-xs font-medium cursor-pointer transition-colors ${
                activeChapterIndex === idx
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {chapter.stepNumber} · {chapter.shortLabel}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => jumpToElement('masuk-workspace')}
          className="h-9 px-3.5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          Masuk Workspace
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* BAGIAN 1–6: DUNIA 3D WEBGL INTERAKTIF 6 STASIUN + NARASI BERTAHAP TANPA KOTAK */}
      <section
        ref={storyTrackRef}
        className="relative pt-14"
        style={{ height: `${totalChapters * 140}vh` }}
        aria-label="Alur cerita 3D layanan SIMRS Patologi"
      >
        <div className="sticky top-14 h-[calc(100vh-3.5rem)] w-full overflow-hidden border-b border-[var(--line)]">
          {/* Kanvas 3D WebGL Penuh */}
          <HospitalStoryCanvas progressRef={scrollProgressRef} />

          {/* Teks Editorial Mengambang di Sisi Kiri (Daylight High-Contrast, Tanpa Kotak Menutupi 3D) */}
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end md:justify-center px-5 sm:px-10 lg:px-14 pb-24 md:pb-20">
            <div className="max-w-sm lg:max-w-md space-y-4">
              {/* Tahap 1: Penanda Peran & Judul Utama */}
              <div
                ref={beat1Ref}
                className="space-y-3 will-change-transform"
              >
                <div className="inline-flex items-center gap-2 rounded-full bg-white/85 backdrop-blur-md border border-[var(--accent-border)] px-3 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent)] shadow-xs">
                  <ActiveIcon className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                  <span>
                    Tahap {activeChapter.stepNumber}/{totalChapters} ·{' '}
                    {activeChapter.roleBadge}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-[var(--text)] leading-[1.18] tracking-tight">
                  {activeChapter.headline}
                </h1>

                <p
                  ref={introHintRef}
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--accent)]"
                >
                  <ArrowDown className="h-3.5 w-3.5 animate-bounce shrink-0" />
                  <span>
                    Gulir perlahan — kamera 3D akan zoom masuk ke tiap ruangan dari Admin hingga hasil kembali ke Dokter
                  </span>
                </p>
              </div>

              {/* Tahap 2: Narasi Alur Klinis */}
              <p
                ref={beat2Ref}
                className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed font-medium will-change-transform"
              >
                {activeChapter.narrative}
              </p>

              {/* Tahap 3: Jalur Estafet Antar-Peran (Tipis & Ringkas, Tidak Menutupi Scenery 3D) */}
              <div
                ref={beat3Ref}
                className="space-y-3 pt-1 will-change-transform"
              >
                <div className="border-l-2 border-[var(--accent)] pl-3.5 py-0.5 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                    Estafet Alur Data
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-[var(--text)] flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--text-muted)]">
                      {activeChapter.handoffFrom}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span className="font-bold text-[var(--accent)]">
                      {activeChapter.handoffPayload}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span className="font-bold text-[var(--text)]">
                      {activeChapter.handoffTo}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeChapter.highlights.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/80 backdrop-blur-sm border border-[var(--line)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      <Check className="h-3 w-3 text-[var(--accent)] shrink-0" />
                      {item}
                    </span>
                  ))}
                </div>

                {isLastChapter && (
                  <div className="pointer-events-auto pt-2">
                    <button
                      type="button"
                      onClick={() => jumpToElement('masuk-workspace')}
                      className="h-10 px-5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-sm cursor-pointer"
                    >
                      Pilih Mode &amp; Masuk Workspace
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bilah Estafet Interaktif di Tepi Bawah Layar */}
          <div className="absolute inset-x-0 bottom-0 z-30 px-4 sm:px-8 pb-4 pt-2">
            <div className="max-w-6xl mx-auto flex flex-col gap-2">
              <div className="h-1 w-full rounded-full bg-slate-900/12 overflow-hidden">
                <div
                  ref={progressBarRef}
                  className="h-full w-full origin-left bg-[var(--accent)] rounded-full will-change-transform"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                {/* Node Alur Klik Langsung (Desktop) */}
                <div className="hidden md:flex items-center gap-1.5 flex-wrap">
                  {STORY_CHAPTERS.map((chapter, idx) => {
                    const isActive = idx === activeChapterIndex;
                    const isPassed = idx < activeChapterIndex;
                    return (
                      <React.Fragment key={chapter.id}>
                        <button
                          type="button"
                          onClick={() => jumpToChapter(idx)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[var(--accent)] text-white shadow-xs'
                              : isPassed
                                ? 'bg-white/90 text-[var(--accent)] border border-[var(--accent-border)] hover:bg-white'
                                : 'bg-white/75 backdrop-blur-sm text-[var(--text-secondary)] border border-[var(--line)] hover:bg-white'
                          }`}
                        >
                          {chapter.stepNumber} {chapter.shortLabel}
                        </button>
                        {idx < totalChapters - 1 && (
                          <ArrowRight className="h-3 w-3 text-slate-500/60 shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Indikator Ringkas Mobile */}
                <div className="flex md:hidden items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] bg-white/90 backdrop-blur-sm border border-[var(--line)] rounded-full px-3 py-1">
                  <span>
                    {activeChapter.stepNumber}/{totalChapters}
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span>{activeChapter.shortLabel}</span>
                </div>

                {/* Kontrol Navigasi Cepat */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpToChapter(activeChapterIndex - 1)}
                    disabled={activeChapterIndex === 0}
                    aria-label="Tahap sebelumnya"
                    className="h-8 w-8 rounded-full bg-white/90 hover:bg-white disabled:opacity-40 border border-[var(--line)] text-[var(--text)] inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  {activeChapterIndex < totalChapters - 1 ? (
                    <button
                      type="button"
                      onClick={() => jumpToChapter(activeChapterIndex + 1)}
                      className="h-8 px-3 rounded-full bg-white/92 hover:bg-white border border-[var(--line)] text-[var(--text)] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <span>
                        Lanjut: {STORY_CHAPTERS[activeChapterIndex + 1].shortLabel}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--accent)]" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => jumpToElement('masuk-workspace')}
                      className="h-8 px-3.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Masuk Sistem</span>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BAGIAN GERBANG PILIH MODE (SIMULASI VS PRAKTIK MULAI DARI 0) */}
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
                  className="w-full h-11 px-3 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--text)]"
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
