'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardPlus,
  Database,
  Eye,
  FileText,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { canAct, canView } from '@/lib/access-matrix';
import { cn, formatDateTime } from '@/lib/utils';
import { BatchOrderSuccess } from './_components/BatchOrderSuccess';
import { CriticalAlertBanner } from './_components/CriticalAlertBanner';
import { FhirPreview } from './_components/FhirPreview';
import { OrderForm } from './_components/OrderForm';
import { OrderSetPicker } from './_components/OrderSetPicker';
import { OrderSuccess } from './_components/OrderSuccess';
import { PatientCard } from './_components/PatientCard';
import { ReportPreview } from './_components/ReportPreview';
import { ResultHistory } from './_components/ResultHistory';
import { StatsStrip } from './_components/StatsStrip';
import { TatWatchlist } from './_components/TatWatchlist';
import {
  clearStoredDraft,
  readStoredDraft,
  useDraftAutosave,
  type StoredDraft,
} from './_hooks/useDraftAutosave';
import { useDokterData } from './_hooks/useDokterData';
import { submitLabOrder } from './_lib/data';
import type { OrderSet } from './_lib/orderSets';
import type { LabOrder, LoincTest, Patient } from '@/types/simrs';
import type { CreatedOrderInfo, DataSource, DokterTab, OrderDraft } from './_lib/types';

interface BatchResult {
  setName: string;
  created: CreatedOrderInfo[];
  failed: string[];
}

function toCreatedInfo(
  order: LabOrder,
  patient: Patient,
  test: LoincTest,
  source: DataSource | undefined
): CreatedOrderInfo {
  return {
    orderNumber: order.order_number,
    fhirServiceRequestId: order.fhir_service_request_id ?? '-',
    patientName: patient.full_name,
    patientMrn: patient.mrn,
    testName: test.test_name,
    loincCode: test.code,
    priority: order.priority,
    source: source ?? 'mock-fallback',
    createdAt: order.created_at ?? new Date().toISOString(),
    specimenName: test.specimen_name,
    snomedCode: test.snomed_specimen_code,
  };
}

const INITIAL_DRAFT: OrderDraft = {
  patient: null,
  test: null,
  priority: 'routine',
  clinicalNotes: '',
  diagnosisCode: '',
};

/**
 * PORTAL DOKTER PENGIRIM (CPOE PATOLOGI) — Anggota 1
 * ----------------------------------------------------------------------------
 * 1. Form Order CPOE (pasien & katalog LOINC dari Supabase / fallback mock)
 * 2. Riwayat Hasil Lab (GET /api/orders + lab_results, badge critical value,
 *    rincian synoptic_data PA, grafik tren PK)
 * 3. Cetak Laporan Diagnostik resmi via window.print()
 */
export default function DokterPortalPage() {
  const { identity, currentRole } = useUserRole();
  const canViewPortal = canView(currentRole, 'portal_dokter');
  const canCreateOrder = canAct(currentRole, 'portal_dokter');
  const {
    patients,
    catalog,
    orders,
    source,
    loading,
    error,
    lastSyncedAt,
    refresh,
    addLocalOrder,
    patchLocalOrder,
  } = useDokterData();

  const [activeTab, setActiveTab] = useState<DokterTab>('order');
  // Draf terakhir dari localStorage (null saat render server).
  const [stored, setStored] = useState<StoredDraft | null>(readStoredDraft);
  const [draft, setDraft] = useState<OrderDraft>(() => ({
    ...INITIAL_DRAFT,
    priority: stored?.priority ?? INITIAL_DRAFT.priority,
    clinicalNotes: stored?.clinicalNotes ?? '',
    diagnosisCode: stored?.diagnosisCode ?? '',
  }));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedOrderInfo | null>(null);
  const [batch, setBatch] = useState<BatchResult | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [printId, setPrintId] = useState<string | null>(null);

  // Default pilihan: draf tersimpan, lalu pasien & pemeriksaan pertama.
  const effectiveDraft: OrderDraft = useMemo(
    () => ({
      ...draft,
      patient:
        draft.patient ??
        patients.find((p) => p.id === stored?.patientId) ??
        patients[0] ??
        null,
      test:
        draft.test ?? catalog.find((t) => t.code === stored?.testCode) ?? catalog[0] ?? null,
    }),
    [draft, patients, catalog, stored]
  );

  const { savedAt } = useDraftAutosave(effectiveDraft, !loading && patients.length > 0);

  const resetDraft = () => {
    clearStoredDraft();
    setStored(null);
    setDraft(INITIAL_DRAFT);
  };

  const handleSubmit = async () => {
    const { patient, test } = effectiveDraft;
    if (!patient || !test) return;
    setSubmitting(true);
    setSubmitError(null);
    setCreated(null);
    setBatch(null);

    const notes = [
      effectiveDraft.clinicalNotes.trim(),
      effectiveDraft.diagnosisCode.trim()
        ? `Dx kerja (ICD-10): ${effectiveDraft.diagnosisCode.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const response = await submitLabOrder({
      patient_id: patient.id,
      doctor_name: identity.actorName,
      loinc_code: test.code,
      clinical_notes: notes,
      priority: effectiveDraft.priority,
    });

    setSubmitting(false);
    if (!response.ok || !response.order) {
      setSubmitError(response.error ?? 'Gagal mengirim order.');
      return;
    }

    const order = response.order;
    setCreated(toCreatedInfo(order, patient, test, response.source));
    setDraft((prev) => ({ ...prev, clinicalNotes: '', diagnosisCode: '' }));

    if (response.source === 'supabase') {
      refresh();
    } else {
      addLocalOrder(order);
    }
  };

  /** Mengirim seluruh pemeriksaan dalam satu paket secara berurutan. */
  const handleSubmitSet = async (set: OrderSet, tests: LoincTest[]) => {
    const patient = effectiveDraft.patient;
    if (!patient || tests.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    setCreated(null);
    setBatch(null);

    const notes = effectiveDraft.clinicalNotes.trim() || set.defaultNotes;
    const createdList: CreatedOrderInfo[] = [];
    const failed: string[] = [];
    let anySupabase = false;

    for (const test of tests) {
      const response = await submitLabOrder({
        patient_id: patient.id,
        doctor_name: identity.actorName,
        loinc_code: test.code,
        clinical_notes: `[${set.name}] ${notes}`,
        priority: set.suggestedPriority,
      });
      if (response.ok && response.order) {
        createdList.push(toCreatedInfo(response.order, patient, test, response.source));
        if (response.source === 'supabase') anySupabase = true;
        else addLocalOrder(response.order);
      } else {
        failed.push(`${test.code} (${response.error ?? 'gagal'})`);
      }
    }

    setSubmitting(false);
    setBatch({ setName: set.name, created: createdList, failed });
    if (anySupabase) refresh();
  };

  const openOrder = (orderId: string) => {
    setActiveTab('history');
    setExpandedId(orderId);
    window.setTimeout(() => {
      document
        .getElementById(`order-${orderId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const openPrint = (orderId: string) => {
    setPrintId(orderId);
    setActiveTab('print');
  };

  // Guard RBAC ketat: Analis Lab / ATLM & IT RS tidak boleh membuka Portal Dokter / membuat order CPOE
  if (!canViewPortal) {
    const fallbackRoute =
      currentRole === 'Analis Lab / ATLM'
        ? { href: '/lab', label: 'Buka Workbench Lab (ATLM)' }
        : { href: '/', label: 'Kembali ke Ringkasan & SATUSEHAT' };

    return (
      <div className="card-elevated p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="h-12 w-12 rounded-full bg-[var(--danger-soft)] border border-[var(--danger-line)] text-[var(--danger)] flex items-center justify-center mx-auto">
          <Lock className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-[var(--text)]">
            Portal Dokter Tidak Tersedia untuk Peran Ini
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Anda sedang masuk sebagai <strong>{currentRole}</strong>. Pembuatan
            order pemeriksaan CPOE merupakan kewenangan{' '}
            <strong>Dokter Pengirim</strong>.
          </p>
        </div>
        <Link
          href={fallbackRoute.href}
          className="inline-flex h-10 px-4 items-center rounded-[var(--radius-md)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold"
        >
          {fallbackRoute.label}
        </Link>
      </div>
    );
  }

  const effectiveTab: DokterTab =
    !canCreateOrder && activeTab === 'order' ? 'history' : activeTab;

  const tabs: Array<{ key: DokterTab; label: string; icon: typeof History; count?: number }> = [
    ...(canCreateOrder
      ? [{ key: 'order' as DokterTab, label: 'Order Baru', icon: ClipboardPlus }]
      : []),
    { key: 'history', label: 'Riwayat Hasil', icon: History, count: orders.length },
    {
      key: 'print',
      label: 'Cetak Laporan',
      icon: FileText,
      count: orders.filter((o) => o.result).length,
    },
  ];

  return (
    <div className="space-y-6">
      {!canCreateOrder && (
        <div className="no-print flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface-2)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
          <Eye className="h-4 w-4 text-[var(--accent)] shrink-0" />
          <span>
            Mode Pantau (Lihat Saja) untuk peran <strong>{currentRole}</strong>.
            Tab <strong>Order Baru (CPOE)</strong> hanya aktif untuk{' '}
            <strong>Dokter Pengirim</strong>.
          </span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">Portal Dokter Pengirim</h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            CPOE Patologi Klinik &amp; Anatomi — {identity.actorName} · {identity.department}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold',
                source === 'supabase'
                  ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                  : 'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[var(--color-warn-rule)]'
              )}
            >
              <Database className="h-3 w-3" />
              {source === 'supabase' ? 'Terhubung Supabase' : 'Mode Demo (data fallback)'}
            </span>
            {lastSyncedAt && (
              <span className="text-[var(--color-muted)]">
                Sinkron terakhir {formatDateTime(lastSyncedAt)}
              </span>
            )}
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="inline-flex items-center gap-1 text-[var(--color-accent)] font-semibold hover:underline cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
              Muat ulang
            </button>
          </div>
        </div>

        <div
          role="tablist"
          className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1 self-start lg:self-auto"
        >
          {tabs.map(({ key, label, icon: Icon, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={effectiveTab === key}
              onClick={() => setActiveTab(key)}
              className={cn(
                'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5',
                effectiveTab === key
                  ? 'bg-[var(--color-accent)] text-white'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              {count !== undefined && (
                <span
                  className={cn(
                    'px-1.5 rounded-full text-[10px] tabular-nums',
                    effectiveTab === key ? 'bg-white/20' : 'bg-[var(--color-paper-2)]'
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="no-print text-xs text-[var(--color-critical)] bg-[var(--color-critical-soft)] border border-[var(--color-critical-rule)] px-3.5 py-2.5 rounded-[var(--radius-control)]">
          Gagal memuat data: {error}
        </div>
      )}

      <div className="no-print space-y-4">
        <StatsStrip orders={orders} actorName={identity.actorName} loading={loading} />
        <CriticalAlertBanner
          orders={orders}
          onOpen={openOrder}
          actorName={identity.actorName}
          actorRole={currentRole}
        />
      </div>

      {loading && orders.length === 0 ? (
        <div className="card-elevated p-10 flex items-center justify-center gap-2 text-sm text-[var(--color-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat data pasien, katalog LOINC, dan riwayat order...
        </div>
      ) : (
        <>
          {effectiveTab === 'order' && canCreateOrder && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                {batch && (
                  <BatchOrderSuccess
                    setName={batch.setName}
                    created={batch.created}
                    failed={batch.failed}
                    onDismiss={() => setBatch(null)}
                    onViewHistory={() => setActiveTab('history')}
                  />
                )}
                {created && (
                  <OrderSuccess
                    info={created}
                    onDismiss={() => setCreated(null)}
                    onViewHistory={() => setActiveTab('history')}
                  />
                )}
                <OrderForm
                  patients={patients}
                  catalog={catalog}
                  orders={orders}
                  draft={effectiveDraft}
                  onDraftChange={setDraft}
                  onSubmit={handleSubmit}
                  submitting={submitting}
                  errorMessage={submitError}
                />
                <div className="flex items-center justify-between text-[11px] text-[var(--color-muted)] px-1">
                  <span className="inline-flex items-center gap-1">
                    <Save className="h-3 w-3" />
                    {savedAt
                      ? `Draf tersimpan otomatis ${formatDateTime(savedAt)}`
                      : 'Draf akan tersimpan otomatis'}
                  </span>
                  <button
                    type="button"
                    onClick={resetDraft}
                    className="font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
                  >
                    Kosongkan draf
                  </button>
                </div>
              </div>
              <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-4">
                <PatientCard
                  patient={effectiveDraft.patient}
                  test={effectiveDraft.test}
                  orders={orders}
                />
                <OrderSetPicker
                  patient={effectiveDraft.patient}
                  catalog={catalog}
                  submitting={submitting}
                  onSubmitSet={handleSubmitSet}
                />
                <FhirPreview draft={effectiveDraft} doctorName={identity.actorName} />
              </div>
            </div>
          )}

          {effectiveTab === 'history' && (
            <div className="space-y-4">
              <TatWatchlist orders={orders} onOpen={openOrder} />
              <ResultHistory
                orders={orders}
                catalog={catalog}
                expandedId={expandedId}
                onExpand={setExpandedId}
                onPrint={openPrint}
                actorName={identity.actorName}
                actorRole={currentRole}
                canManageOrders={canCreateOrder}
                onOrderMutated={(updated, persisted) => {
                  if (persisted) {
                    refresh();
                  } else {
                    patchLocalOrder(updated);
                  }
                }}
              />
            </div>
          )}

          {effectiveTab === 'print' && (
            <ReportPreview
              orders={orders}
              selectedId={printId}
              onSelect={setPrintId}
              actorName={identity.actorName}
              actorRole={currentRole}
            />
          )}
        </>
      )}
    </div>
  );
}
