'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Microscope,
  Search,
  Send,
  Star,
  TestTube2,
  Zap,
} from 'lucide-react';
import type { LoincTest, OrderPriority, Patient } from '@/types/simrs';
import { cn } from '@/lib/utils';
import {
  formatCriticalRange,
  formatReferenceRange,
  PRIORITY_META,
} from '../_lib/format';
import type { OrderDraft, OrderRecord, PathologyFilter } from '../_lib/types';
import { useFavoriteTests } from '../_hooks/useFavoriteTests';

const INPUT_CLASS =
  'w-full h-10 rounded-[var(--radius-control)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]';

const NOTE_TEMPLATES: Record<'clinical' | 'anatomical', string[]> = {
  clinical: [
    'Nyeri dada tipikal, suspek SKA. Mohon cito.',
    'Kontrol rutin pasien DM tipe 2.',
    'Evaluasi anemia, riwayat transfusi.',
    'Demam > 3 hari, suspek infeksi bakterial.',
  ],
  anatomical: [
    'Massa padat mammae, core needle biopsy. Fiksasi formalin 10%.',
    'Skrining kanker serviks rutin, LBC.',
    'Reseksi tumor kolorektal, mohon staging pTNM lengkap.',
  ],
};

const PRIORITIES: OrderPriority[] = ['routine', 'urgent', 'stat'];

interface OrderFormProps {
  patients: Patient[];
  catalog: LoincTest[];
  orders: OrderRecord[];
  draft: OrderDraft;
  onDraftChange: (draft: OrderDraft) => void;
  onSubmit: () => void;
  submitting: boolean;
  errorMessage: string | null;
}

/**
 * Form Order CPOE Patologi: pemilihan pasien, filter Patologi Klinik vs
 * Patologi Anatomi, katalog LOINC lengkap dengan kode SNOMED CT spesimen,
 * prioritas klinis, dan indikasi klinis.
 */
export function OrderForm({
  patients,
  catalog,
  orders,
  draft,
  onDraftChange,
  onSubmit,
  submitting,
  errorMessage,
}: OrderFormProps) {
  const [patientQuery, setPatientQuery] = useState('');
  const [testQuery, setTestQuery] = useState('');
  const [pathologyFilter, setPathologyFilter] = useState<PathologyFilter>('all');
  const [touched, setTouched] = useState(false);
  const { favorites, toggleFavorite } = useFavoriteTests();

  const favoriteTests = useMemo(
    () =>
      favorites
        .map((code) => catalog.find((t) => t.code === code))
        .filter((t): t is LoincTest => Boolean(t)),
    [favorites, catalog]
  );

  const update = (patch: Partial<OrderDraft>) => onDraftChange({ ...draft, ...patch });

  const filteredPatients = useMemo(() => {
    const q = patientQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) => p.full_name.toLowerCase().includes(q) || p.mrn.toLowerCase().includes(q)
    );
  }, [patients, patientQuery]);

  const filteredCatalog = useMemo(() => {
    const q = testQuery.trim().toLowerCase();
    return catalog.filter((t) => {
      if (pathologyFilter !== 'all' && t.pathology_type !== pathologyFilter) return false;
      if (!q) return true;
      return (
        t.test_name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.specimen_name.toLowerCase().includes(q)
      );
    });
  }, [catalog, pathologyFilter, testQuery]);

  const counts = useMemo(
    () => ({
      all: catalog.length,
      clinical: catalog.filter((t) => t.pathology_type === 'clinical').length,
      anatomical: catalog.filter((t) => t.pathology_type === 'anatomical').length,
    }),
    [catalog]
  );

  const isAnatomical = draft.test?.pathology_type === 'anatomical';
  const notesTooShort = isAnatomical && draft.clinicalNotes.trim().length < 10;

  const duplicateOrder = useMemo(() => {
    if (!draft.patient || !draft.test) return null;
    return (
      orders.find(
        (o) =>
          o.patient_id === draft.patient?.id &&
          o.loinc_code === draft.test?.code &&
          !['final', 'amended', 'rejected'].includes(o.status)
      ) ?? null
    );
  }, [orders, draft.patient, draft.test]);

  const validationErrors: string[] = [];
  if (!draft.patient) validationErrors.push('Pasien belum dipilih.');
  if (!draft.test) validationErrors.push('Jenis pemeriksaan (LOINC) belum dipilih.');
  if (notesTooShort) {
    validationErrors.push(
      'Pemeriksaan Patologi Anatomi wajib menyertakan indikasi klinis & lokasi jaringan (min. 10 karakter).'
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (validationErrors.length > 0) return;
    onSubmit();
  };

  return (
    <form onSubmit={handleSubmit} className="card-elevated p-6 space-y-5">
      <div className="border-b border-[var(--color-rule)] pb-3.5">
        <h2 className="text-base font-bold text-[var(--color-ink)]">
          Buat Order Pemeriksaan (CPOE)
        </h2>
        <p className="text-xs text-[var(--color-muted)] mt-0.5">
          Order akan dikirim sebagai HL7 FHIR R4 ServiceRequest ke Instalasi Patologi.
        </p>
      </div>

      {/* 1. Pasien */}
      <section className="space-y-2">
        <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
          1. Pasien
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
            <input
              type="search"
              value={patientQuery}
              onChange={(e) => setPatientQuery(e.target.value)}
              placeholder="Cari nama atau No. RM..."
              className={cn(INPUT_CLASS, 'pl-8')}
            />
          </div>
          <select
            value={draft.patient?.id ?? ''}
            onChange={(e) =>
              update({ patient: patients.find((p) => p.id === e.target.value) ?? null })
            }
            className={INPUT_CLASS}
          >
            <option value="" disabled>
              {filteredPatients.length ? 'Pilih pasien...' : 'Pasien tidak ditemukan'}
            </option>
            {filteredPatients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.mrn} — {p.full_name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 2. Pemeriksaan LOINC */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
            2. Jenis Pemeriksaan (LOINC)
          </label>
          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5">
            {(
              [
                ['all', 'Semua', null],
                ['clinical', 'Patologi Klinik', TestTube2],
                ['anatomical', 'Patologi Anatomi', Microscope],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPathologyFilter(value)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors',
                  pathologyFilter === value
                    ? 'bg-[var(--color-surface)] text-[var(--color-accent)] shadow-sm'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                {Icon && <Icon className="h-3 w-3" />}
                {label}
                <span className="text-[10px] opacity-70">({counts[value]})</span>
              </button>
            ))}
          </div>
        </div>

        {favoriteTests.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--color-muted)] inline-flex items-center gap-1">
              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
              Favorit:
            </span>
            {favoriteTests.map((test) => (
              <button
                key={test.code}
                type="button"
                onClick={() => update({ test })}
                title={test.test_name}
                className={cn(
                  'max-w-52 truncate px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors',
                  draft.test?.code === test.code
                    ? 'bg-[var(--color-accent)] text-white border-[var(--color-accent)]'
                    : 'bg-white text-[var(--color-ink-2)] border-[var(--color-rule)] hover:border-[var(--color-rule-strong)]'
                )}
              >
                {test.test_name}
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
          <input
            type="search"
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            placeholder="Cari nama tes, kode LOINC, atau spesimen..."
            className={cn(INPUT_CLASS, 'pl-8')}
          />
        </div>

        <div
          role="radiogroup"
          aria-label="Katalog pemeriksaan LOINC"
          className="max-h-72 overflow-y-auto rounded-[var(--radius-control)] border border-[var(--color-rule)] divide-y divide-[var(--color-rule)]"
        >
          {filteredCatalog.length === 0 && (
            <p className="px-3 py-4 text-xs text-[var(--color-muted)] text-center">
              Tidak ada pemeriksaan yang cocok dengan pencarian.
            </p>
          )}
          {filteredCatalog.map((test) => {
            const selected = draft.test?.code === test.code;
            const anatomical = test.pathology_type === 'anatomical';
            const favorite = favorites.includes(test.code);
            return (
              <div key={test.code} className="relative">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => update({ test })}
                  className={cn(
                    'w-full text-left pl-3 pr-10 py-2.5 flex items-start gap-3 transition-colors cursor-pointer',
                    selected
                      ? 'bg-[var(--color-accent-soft)]'
                      : 'hover:bg-[var(--color-paper)]'
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 h-7 w-7 rounded-md flex items-center justify-center shrink-0',
                      anatomical ? 'bg-violet-50 text-violet-700' : 'bg-sky-50 text-sky-700'
                    )}
                  >
                    {anatomical ? (
                      <Microscope className="h-3.5 w-3.5" />
                    ) : (
                      <TestTube2 className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[var(--color-accent)] whitespace-nowrap shrink-0">
                        {test.code}
                      </span>
                      <span className="text-xs font-semibold text-[var(--color-ink)] truncate">
                        {test.test_name}
                      </span>
                    </span>
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--color-muted)]">
                      <span>Spesimen: {test.specimen_name}</span>
                      <span>
                        SNOMED CT:{' '}
                        <span className="font-mono text-[var(--color-ink-2)]">
                          {test.snomed_specimen_code}
                        </span>
                      </span>
                      <span>Rujukan: {formatReferenceRange(test)}</span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      'mt-1 h-4 w-4 rounded-full border-2 shrink-0',
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] ring-2 ring-white ring-inset'
                        : 'border-[var(--color-rule-strong)]'
                    )}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => toggleFavorite(test.code)}
                  aria-pressed={favorite}
                  aria-label={
                    favorite
                      ? `Hapus ${test.test_name} dari favorit`
                      : `Jadikan ${test.test_name} favorit`
                  }
                  title={favorite ? 'Hapus dari favorit' : 'Jadikan favorit'}
                  className="absolute right-2 top-2 h-7 w-7 rounded-md inline-flex items-center justify-center cursor-pointer hover:bg-[var(--color-paper)]"
                >
                  <Star
                    className={cn(
                      'h-3.5 w-3.5',
                      favorite ? 'fill-amber-400 text-amber-500' : 'text-[var(--color-muted)]'
                    )}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {draft.test && draft.test.pathology_type === 'clinical' && (
          <p className="text-[11px] text-[var(--color-muted)]">
            Batas nilai kritis:{' '}
            <span className="font-semibold text-[var(--color-critical)]">
              {formatCriticalRange(draft.test)}
            </span>{' '}
            — hasil di luar batas ini akan dilaporkan segera (read-back KARS).
          </p>
        )}
      </section>

      {/* 3. Prioritas */}
      <section className="space-y-2">
        <label className="block text-xs font-semibold text-[var(--color-ink-2)]">
          3. Prioritas Klinis
        </label>
        <div className="grid grid-cols-3 gap-2">
          {PRIORITIES.map((value) => {
            const meta = PRIORITY_META[value];
            const selected = draft.priority === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => update({ priority: value })}
                className={cn(
                  'rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors cursor-pointer',
                  selected
                    ? value === 'stat'
                      ? 'border-[var(--color-critical)] bg-[var(--color-critical-soft)]'
                      : 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                    : 'border-[var(--color-rule)] hover:border-[var(--color-rule-strong)]'
                )}
              >
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs font-bold',
                    value === 'stat' ? 'text-[var(--color-critical)]' : 'text-[var(--color-ink)]'
                  )}
                >
                  {value === 'stat' && <Zap className="h-3 w-3" />}
                  {meta.label}
                </span>
                <span className="block text-[11px] text-[var(--color-muted)] mt-0.5">
                  {meta.sla}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Indikasi klinis */}
      <section className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-1">
            <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
              4. Diagnosis Kerja (ICD-10)
            </label>
            <input
              value={draft.diagnosisCode}
              onChange={(e) => update({ diagnosisCode: e.target.value.toUpperCase() })}
              placeholder="mis. I21.4"
              maxLength={12}
              className={cn(INPUT_CLASS, 'font-mono')}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[var(--color-ink-2)] mb-1.5">
              Catatan &amp; Indikasi Klinis
              {isAnatomical && <span className="text-[var(--color-critical)]"> *</span>}
            </label>
            <textarea
              rows={3}
              value={draft.clinicalNotes}
              maxLength={500}
              onChange={(e) => update({ clinicalNotes: e.target.value })}
              placeholder="Tuliskan diagnosis kerja, gejala utama, atau lokasi jaringan biopsi..."
              className={cn(
                'w-full rounded-[var(--radius-control)] border bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)]',
                touched && notesTooShort
                  ? 'border-[var(--color-critical)]'
                  : 'border-[var(--color-rule-strong)]'
              )}
            />
            <div className="flex items-center justify-between mt-1">
              <div className="flex flex-wrap gap-1">
                {NOTE_TEMPLATES[draft.test?.pathology_type ?? 'clinical'].map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => update({ clinicalNotes: tpl })}
                    className="px-2 py-0.5 rounded-full border border-[var(--color-rule)] text-[10px] text-[var(--color-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent-border)] cursor-pointer"
                  >
                    {tpl.length > 34 ? `${tpl.slice(0, 34)}…` : tpl}
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-[var(--color-muted)] tabular-nums shrink-0 ml-2">
                {draft.clinicalNotes.length}/500
              </span>
            </div>
          </div>
        </div>
      </section>

      {duplicateOrder && (
        <div className="flex items-start gap-2 text-xs text-[var(--color-warn)] bg-[var(--color-warn-soft)] border border-[var(--color-warn-rule)] px-3.5 py-2.5 rounded-[var(--radius-control)]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-px" />
          <span>
            Peringatan duplikasi: pasien ini masih memiliki order{' '}
            <b className="font-mono">{duplicateOrder.order_number}</b> untuk pemeriksaan yang
            sama dan belum final. Pastikan order baru memang diperlukan.
          </span>
        </div>
      )}

      {touched && validationErrors.length > 0 && (
        <ul className="text-xs text-[var(--color-critical)] bg-[var(--color-critical-soft)] border border-[var(--color-critical-rule)] px-3.5 py-2.5 rounded-[var(--radius-control)] space-y-0.5 list-disc list-inside">
          {validationErrors.map((msg) => (
            <li key={msg}>{msg}</li>
          ))}
        </ul>
      )}

      {errorMessage && (
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-critical)] bg-[var(--color-critical-soft)] border border-[var(--color-critical-rule)] px-3.5 py-2.5 rounded-[var(--radius-control)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-[var(--color-muted)]">
          Order tercatat di audit trail sebagai <span className="font-mono">CREATE_LAB_ORDER</span>.
        </p>
        <button
          type="submit"
          disabled={submitting}
          className="h-10 px-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] hover:bg-[var(--color-accent-deep)] text-[var(--color-accent-ink)] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 shrink-0"
        >
          <Send className="h-4 w-4" />
          {submitting ? 'Mengirim...' : 'Kirim Order'}
        </button>
      </div>
    </form>
  );
}
