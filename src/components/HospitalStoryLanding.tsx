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
import {
  HospitalStoryCanvas,
  type StorySceneAsset,
} from '@/components/HospitalStoryCanvas';
import { ROLE_IDENTITIES, useUserRole } from '@/components/RoleProvider';
import type { UserRole } from '@/types/simrs';

interface StoryChapter extends StorySceneAsset {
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
      'Siap diakses langsung oleh dokter pemeriksa',
    ],
    icon: Building2,
    imageSrc: '/images/story/scene-1-admin-hospital.jpg',
    imageAlt: 'Render 3D gedung rumah sakit modern dengan atrium kaca putih dan teal',
    focalOrigin: '64% 48%',
    mobileObjectPosition: 'object-[60%_center]',
  },
  {
    id: 'bab-dokter-cpoe',
    stepNumber: '02',
    shortLabel: 'Dokter',
    roleBadge: 'Dokter Pengirim · Order CPOE Patologi',
    headline: 'Dokter memesan tes langsung dari ruang periksa.',
    narrative:
      'Usai memeriksa pasien, dokter memilih pemeriksaan Patologi Klinik (seperti Troponin I atau HbA1c) maupun Patologi Anatomi (biopsi jaringan). Order langsung membawa kode standar LOINC serta prioritas Rutin, Urgent, atau STAT.',
    handoffFrom: 'Dokter Pengirim',
    handoffPayload: 'Order CPOE + Kode LOINC',
    handoffTo: 'Analis Lab / ATLM',
    highlights: [
      'Katalog terstandar LOINC & SNOMED CT',
      'Timer SLA / Turnaround Time langsung berjalan',
    ],
    icon: Stethoscope,
    imageSrc: '/images/story/scene-2-dokter-cpoe.jpg',
    imageAlt: 'Render 3D ruang kerja dokter pengirim dengan monitor klinis dan stetoskop',
    focalOrigin: '70% 52%',
    mobileObjectPosition: 'object-[72%_center]',
  },
  {
    id: 'bab-analis-lab',
    stepNumber: '03',
    shortLabel: 'Analis Lab',
    roleBadge: 'Analis Lab / ATLM · Pra-Analitik & Uji',
    headline: 'Sampel dilabeli barcode dan dicek mutunya.',
    narrative:
      'Di ruang laboratorium, analis mengambil sampel darah atau jaringan, memindai barcode unik agar tidak tertukar, lalu memeriksa kelayakan spesimen (layak, hemolisis, atau kurang volume) sebelum diproses di analyzer.',
    handoffFrom: 'Analis Lab / ATLM',
    handoffPayload: 'Barcode Spesimen & Draf Hasil',
    handoffTo: 'Dokter Spesialis Patologi',
    highlights: [
      'Validasi barcode cegah salah sampel',
      'Deteksi otomatis angka di luar rujukan',
    ],
    icon: FlaskConical,
    imageSrc: '/images/story/scene-3-analis-lab.jpg',
    imageAlt: 'Render 3D analis laboratorium memindai tabung vacutainer di dekat analyzer',
    focalOrigin: '66% 48%',
    mobileObjectPosition: 'object-[68%_center]',
  },
  {
    id: 'bab-dokter-patologi',
    stepNumber: '04',
    shortLabel: 'Patolog',
    roleBadge: 'Dokter Spesialis Patologi · Mikroskopi & Sign-Off',
    headline: 'Telaah mikroskopis hingga tanda tangan final.',
    narrative:
      'Dokter Sp.PK / Sp.PA memverifikasi kecocokan hasil analyzer maupun foto preparat jaringan H&E. Bila muncul nilai kritis yang mengancam keselamatan pasien, protokol Read-Back KARS/JCI wajib terekam sebelum laporan disahkan.',
    handoffFrom: 'Dokter Patologi',
    handoffPayload: 'Laporan Final Terverifikasi',
    handoffTo: 'IT RS & Dokter Pengirim',
    highlights: [
      'Laporan sinoptik PA + unggah foto preparat',
      'Protokol Read-Back nilai kritis terdokumentasi',
    ],
    icon: Microscope,
    imageSrc: '/images/story/scene-4-patolog-mikroskop.jpg',
    imageAlt: 'Render 3D mikroskop patologi anatomi dengan preparat kaca H&E berwarna merah muda',
    focalOrigin: '66% 52%',
    mobileObjectPosition: 'object-[68%_center]',
  },
  {
    id: 'bab-it-satusehat',
    stepNumber: '05',
    shortLabel: 'IT RS',
    roleBadge: 'IT RS / Interoperabilitas · SATUSEHAT Kemenkes RI',
    headline: 'Data tervalidasi mengalir aman ke SATUSEHAT.',
    narrative:
      'Hanya peran IT RS yang memiliki kewenangan pengiriman lintas sistem. Laporan final dikonversi ke format HL7 FHIR R4 (Encounter, ServiceRequest, Observation), dikirim ke SATUSEHAT, dan setiap aktivitasnya terkunci dalam Jejak Audit.',
    handoffFrom: 'IT RS / Interoperabilitas',
    handoffPayload: 'FHIR R4 (201 Created) + Audit Trail',
    handoffTo: 'Dokter & Rekam Medis Nasional',
    highlights: [
      'Matriks hak akses ketat per peran (RBAC)',
      'Terhubung langsung ke SATUSEHAT Sandbox',
    ],
    icon: Network,
    imageSrc: '/images/story/scene-5-it-satusehat.jpg',
    imageAlt: 'Render 3D paviliun kaca interoperabilitas data kesehatan HL7 FHIR menuju cloud',
    focalOrigin: '68% 48%',
    mobileObjectPosition: 'object-[70%_center]',
  },
  {
    id: 'bab-kembali-dokter',
    stepNumber: '06',
    shortLabel: 'Hasil Dokter',
    roleBadge: 'Kembali ke Dokter Pengirim · Keputusan Terapi',
    headline: 'Siklus tuntas — hasil siap dipakai merawat pasien.',
    narrative:
      'Laporan patologi resmi lengkap dengan grafik tren, peringatan nilai kritis, dan lembar PDF berkop RS langsung muncul di layar dokter pengirim. Sekarang giliran Anda menjajal alurnya lewat Mode Simulasi atau Mode Praktik dari 0.',
    handoffFrom: 'Alur Selesai',
    handoffPayload: 'PDF Resmi & Grafik Tren Klinis',
    handoffTo: 'Ruang Kerja SIMRS',
    highlights: [
      'Mode Simulasi: pasien & hasil contoh siap demo',
      'Mode Praktik: buat akun & latihan mulai dari 0',
    ],
    icon: CheckCircle2,
    imageSrc: '/images/story/scene-6-kembali-dokter.jpg',
    imageAlt: 'Render 3D meja ruang konsultasi dokter dengan tablet menampilkan laporan terverifikasi',
    focalOrigin: '66% 52%',
    mobileObjectPosition: 'object-[66%_center]',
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
  const [scrollProgress, setScrollProgress] = useState(0);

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

    const updateProgress = () => {
      rafId = 0;
      const track = storyTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
      const passed = clamp(-rect.top, 0, scrollable);
      setScrollProgress(passed / scrollable);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const totalChapters = STORY_CHAPTERS.length;
  const scaled = clamp(scrollProgress, 0, 0.9999) * totalChapters;
  const activeChapterIndex = Math.min(Math.floor(scaled), totalChapters - 1);
  const localProgress = scaled - activeChapterIndex;
  const activeChapter = STORY_CHAPTERS[activeChapterIndex];

  // Pengungkapan bertahap (progressive staggered reveal) di dalam tiap bab:
  // Bab 1 langsung menampilkan judul & pembuka sejak posisi 0 agar layar pembuka tidak kosong.
  const isFirstChapter = activeChapterIndex === 0;
  const isLastChapter = activeChapterIndex === totalChapters - 1;

  const exitFade = isLastChapter
    ? 1
    : 1 - stageProgress(localProgress, 0.86, 0.99);

  const beat1In = isFirstChapter
    ? 1
    : stageProgress(localProgress, 0.0, 0.16);
  const beat2In = isFirstChapter
    ? stageProgress(localProgress, 0.06, 0.28)
    : stageProgress(localProgress, 0.16, 0.38);
  const beat3In = isFirstChapter
    ? stageProgress(localProgress, 0.28, 0.52)
    : stageProgress(localProgress, 0.40, 0.62);
  const introHintOpacity = isFirstChapter
    ? 1 - stageProgress(localProgress, 0.02, 0.14)
    : 0;

  const beat1Opacity = beat1In * exitFade;
  const beat2Opacity = beat2In * exitFade;
  const beat3Opacity = beat3In * exitFade;

  const beat1Y = (1 - beat1In) * 18 - (1 - exitFade) * 12;
  const beat2Y = (1 - beat2In) * 20 - (1 - exitFade) * 12;
  const beat3Y = (1 - beat3In) * 22 - (1 - exitFade) * 12;

  const jumpToChapter = (chapterIndex: number) => {
    const track = storyTrackRef.current;
    if (!track) return;
    const clampedIdx = clamp(chapterIndex, 0, totalChapters - 1);
    const trackTop = track.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(track.offsetHeight - window.innerHeight, 1);
    // Lompat ke posisi "sweet spot" (65% bab) sehingga seluruh teks bertahap langsung tampil utuh
    const targetProgress = (clampedIdx + 0.64) / totalChapters;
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
              Alur Klinis HL7 FHIR R4 · SATUSEHAT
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

      {/* BAGIAN 1–6: SCROLLYTELLING 3D STUDIO ARSITEKTURAL (PINNED STAGE, TANPA KOTAK MENUTUPI SCENERY) */}
      <section
        ref={storyTrackRef}
        className="relative pt-14"
        style={{ height: `${totalChapters * 135}vh` }}
        aria-label="Alur cerita layanan SIMRS Patologi"
      >
        <div className="sticky top-14 h-[calc(100vh-3.5rem)] w-full overflow-hidden border-b border-[var(--line)]">
          {/* Lapisan Visual 3D Full-Bleed */}
          <HospitalStoryCanvas
            scenes={STORY_CHAPTERS}
            progress={scrollProgress}
          />

          {/* Teks Editorial Mengambang di Sisi Kiri (Tanpa Kotak Tebal, Muncul Bertahap) */}
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end md:justify-center px-5 sm:px-10 lg:px-14 pb-24 md:pb-20">
            <div className="max-w-md lg:max-w-lg space-y-4">
              {/* Tahap 1: Penanda Peran & Judul Utama */}
              <div
                style={{
                  opacity: beat1Opacity,
                  transform: `translate3d(0, ${beat1Y.toFixed(1)}px, 0)`,
                }}
                className="space-y-3 will-change-transform"
              >
                <div className="inline-flex items-center gap-2 rounded-full bg-slate-950/45 backdrop-blur-md border border-white/20 px-3 py-1 text-[11px] font-semibold tracking-wide text-teal-200">
                  <ActiveIcon className="h-3.5 w-3.5 text-teal-300 shrink-0" />
                  <span>
                    Tahap {activeChapter.stepNumber}/{totalChapters} ·{' '}
                    {activeChapter.roleBadge}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white leading-[1.18] tracking-tight drop-shadow-[0_2px_12px_rgba(15,23,42,0.55)]">
                  {activeChapter.headline}
                </h1>

                {introHintOpacity > 0.02 && (
                  <p
                    style={{ opacity: introHintOpacity }}
                    className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-teal-200/95"
                  >
                    <ArrowDown className="h-3.5 w-3.5 animate-bounce text-teal-300" />
                    <span>
                      Gulir perlahan untuk mengikuti perjalanan pasien dari Admin hingga hasil kembali ke Dokter
                    </span>
                  </p>
                )}
              </div>

              {/* Tahap 2: Narasi Alur Klinis */}
              <p
                style={{
                  opacity: beat2Opacity,
                  transform: `translate3d(0, ${beat2Y.toFixed(1)}px, 0)`,
                }}
                className="text-sm sm:text-[15px] text-slate-100/95 leading-relaxed font-normal drop-shadow-[0_1px_8px_rgba(15,23,42,0.65)] will-change-transform"
              >
                {activeChapter.narrative}
              </p>

              {/* Tahap 3: Jalur Estafet Antar-Peran (Ringkas & Transparan, Tidak Menutupi Scene) */}
              <div
                style={{
                  opacity: beat3Opacity,
                  transform: `translate3d(0, ${beat3Y.toFixed(1)}px, 0)`,
                }}
                className="space-y-3 pt-1 will-change-transform"
              >
                <div className="border-l-2 border-teal-400 pl-3.5 py-0.5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                    Estafet Alur Data
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-white flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-200">
                      {activeChapter.handoffFrom}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-teal-300 shrink-0" />
                    <span className="font-semibold text-teal-200">
                      {activeChapter.handoffPayload}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-teal-300 shrink-0" />
                    <span className="text-white font-semibold">
                      {activeChapter.handoffTo}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeChapter.highlights.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/40 backdrop-blur-sm border border-white/15 px-3 py-1 text-[11px] font-medium text-slate-100"
                    >
                      <Check className="h-3 w-3 text-teal-300 shrink-0" />
                      {item}
                    </span>
                  ))}
                </div>

                {isLastChapter && (
                  <div className="pointer-events-auto pt-2">
                    <button
                      type="button"
                      onClick={() => jumpToElement('masuk-workspace')}
                      className="h-10 px-5 rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-lg cursor-pointer"
                    >
                      Pilih Mode &amp; Masuk Workspace
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bilah Estafet Interaktif di Tepi Bawah Layar (Ringkas, Kontrol Scroll / Klik Presentasi) */}
          <div className="absolute inset-x-0 bottom-0 z-30 px-4 sm:px-8 pb-4 pt-2">
            <div className="max-w-6xl mx-auto flex flex-col gap-2">
              {/* Garis progres estafet 6 bab */}
              <div className="h-1 w-full rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-teal-400 rounded-full"
                  style={{ width: `${Math.max(4, scrollProgress * 100)}%` }}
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
                              ? 'bg-teal-500 text-slate-950 shadow-sm'
                              : isPassed
                                ? 'bg-slate-950/55 text-teal-200 border border-teal-400/35 hover:bg-slate-950/75'
                                : 'bg-slate-950/40 text-slate-200/85 border border-white/15 hover:bg-slate-950/65'
                          }`}
                        >
                          {chapter.stepNumber} {chapter.shortLabel}
                        </button>
                        {idx < totalChapters - 1 && (
                          <ArrowRight className="h-3 w-3 text-white/45 shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Indikator Ringkas Mobile */}
                <div className="flex md:hidden items-center gap-1.5 text-[11px] font-semibold text-white/95 bg-slate-950/50 backdrop-blur-sm border border-white/15 rounded-full px-3 py-1">
                  <span>
                    {activeChapter.stepNumber}/{totalChapters}
                  </span>
                  <span className="text-white/50">·</span>
                  <span>{activeChapter.shortLabel}</span>
                </div>

                {/* Kontrol Navigasi & Petunjuk Gulir */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpToChapter(activeChapterIndex - 1)}
                    disabled={activeChapterIndex === 0}
                    aria-label="Tahap sebelumnya"
                    className="h-8 w-8 rounded-full bg-slate-950/55 hover:bg-slate-950/80 disabled:opacity-35 border border-white/20 text-white inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  {activeChapterIndex < totalChapters - 1 ? (
                    <button
                      type="button"
                      onClick={() => jumpToChapter(activeChapterIndex + 1)}
                      className="h-8 px-3 rounded-full bg-slate-950/60 hover:bg-slate-950/85 border border-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>
                        Lanjut: {STORY_CHAPTERS[activeChapterIndex + 1].shortLabel}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-teal-300" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => jumpToElement('masuk-workspace')}
                      className="h-8 px-3.5 rounded-full bg-teal-500 hover:bg-teal-400 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
