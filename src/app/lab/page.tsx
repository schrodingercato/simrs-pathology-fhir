'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FlaskConical,
  Lock,
  RefreshCw,
  TestTube2,
} from 'lucide-react';
import { useUserRole } from '@/components/RoleProvider';
import { canAct, canView } from '@/lib/access-matrix';
import {
  MOCK_LAB_ORDERS,
  MOCK_LAB_RESULTS,
  MOCK_SPECIMENS,
} from '@/lib/mock-data';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type {
  LabOrder,
  LabResult,
  OrderStatus,
  Specimen,
} from '@/types/simrs';
import { ResultEntryTab } from './components/ResultEntryTab';
import { SignOffTab } from './components/SignOffTab';
import { SpecimenTab } from './components/SpecimenTab';

type LabTab = 'specimen' | 'entry' | 'signoff';

interface FeedbackState {
  type: 'success' | 'error';
  message: string;
}

/**
 * SANDBOX ANGGOTA 2: WORKBENCH LABORATORIUM & PATOLOGI (src/app/lab/)
 * ----------------------------------------------------------------------------
 * Mengelola alur Pre-Analitik (Validasi Barcode Spesimen), Analitik (Input
 * Hasil PK + Simulator Analyzer & Synoptic PA), dan Pasca-Analitik (Sign-Off
 * Dokter Spesialis Patologi).
 */
export default function LabWorkbenchPage() {
  const { currentRole } = useUserRole();
  const canViewSpecimen = canView(currentRole, 'lab_spesimen');
  const canActSpecimen = canAct(currentRole, 'lab_spesimen');
  const canViewEntry = canView(currentRole, 'lab_input_hasil');
  const canActEntry = canAct(currentRole, 'lab_input_hasil');
  const canViewSignOff = canView(currentRole, 'lab_sign_off');
  const canActSignOff = canAct(currentRole, 'lab_sign_off');

  const hasAnyLabAccess = canViewSpecimen || canViewEntry || canViewSignOff;
  const isReadOnlyWorkbench = !canActSpecimen && !canActEntry && !canActSignOff;

  const [selectedTab, setSelectedTab] = useState<LabTab | null>(null);
  const [orders, setOrders] = useState<LabOrder[]>(MOCK_LAB_ORDERS);
  const [specimens, setSpecimens] = useState<Specimen[]>(MOCK_SPECIMENS);
  const [results, setResults] = useState<LabResult[]>(MOCK_LAB_RESULTS);
  const [usingFallback, setUsingFallback] = useState<boolean>(
    !isSupabaseConfigured
  );
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const fetchWorkbenchSnapshot = useCallback(async () => {
    const [ordersRes, specimensRes, resultsRes] = await Promise.all([
      fetch('/api/orders', { cache: 'no-store' }),
      fetch('/api/orders/specimens', { cache: 'no-store' }),
      supabase.from('lab_results').select('*'),
    ]);

    const ordersJson = (await ordersRes.json()) as { data?: LabOrder[] };
    const specimensJson = (await specimensRes.json()) as {
      data?: Specimen[];
    };

    const fetchedOrders = ordersJson.data ?? [];
    if (!ordersRes.ok || fetchedOrders.length === 0 || resultsRes.error) {
      return {
        orders: MOCK_LAB_ORDERS,
        specimens: MOCK_SPECIMENS,
        results: MOCK_LAB_RESULTS,
        usingFallback: true,
      };
    }

    return {
      orders: fetchedOrders,
      specimens: specimensJson.data ?? [],
      results: (resultsRes.data as LabResult[] | null) ?? [],
      usingFallback: false,
    };
  }, []);

  const handleManualRefresh = async () => {
    if (!isSupabaseConfigured) {
      setFeedback({
        type: 'success',
        message: 'Menampilkan data simulasi (Supabase belum dikonfigurasi).',
      });
      return;
    }

    setRefreshing(true);
    try {
      const snapshot = await fetchWorkbenchSnapshot();
      setOrders(snapshot.orders);
      setSpecimens(snapshot.specimens);
      setResults(snapshot.results);
      setUsingFallback(snapshot.usingFallback);
      setFeedback({
        type: 'success',
        message: snapshot.usingFallback
          ? 'Data fallback dimuat ulang (tabel Supabase kosong atau belum tersedia).'
          : 'Data antrean dan hasil laboratorium berhasil dimuat ulang.',
      });
    } catch {
      setOrders(MOCK_LAB_ORDERS);
      setSpecimens(MOCK_SPECIMENS);
      setResults(MOCK_LAB_RESULTS);
      setUsingFallback(true);
      setFeedback({
        type: 'error',
        message: 'Gagal memuat ulang dari Supabase, menampilkan data fallback.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let cancelled = false;
    fetchWorkbenchSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        setOrders(snapshot.orders);
        setSpecimens(snapshot.specimens);
        setResults(snapshot.results);
        setUsingFallback(snapshot.usingFallback);
      })
      .catch(() => {
        if (cancelled) return;
        setOrders(MOCK_LAB_ORDERS);
        setSpecimens(MOCK_SPECIMENS);
        setResults(MOCK_LAB_RESULTS);
        setUsingFallback(true);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchWorkbenchSnapshot]);

  const handleNotify = useCallback(
    (type: 'success' | 'error', message: string) => {
      setFeedback({ type, message });
    },
    []
  );

  const handleSpecimenRecorded = useCallback(
    (specimen: Specimen, nextOrderStatus: OrderStatus) => {
      setSpecimens((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.id === specimen.id || item.barcode === specimen.barcode
        );
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = specimen;
          return copy;
        }
        return [specimen, ...prev];
      });

      setOrders((prev) =>
        prev.map((order) =>
          order.id === specimen.order_id
            ? { ...order, status: nextOrderStatus }
            : order
        )
      );
    },
    []
  );

  const handleResultSaved = useCallback(
    (savedResult: LabResult, nextOrderStatus?: OrderStatus) => {
      setResults((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.id === savedResult.id || item.order_id === savedResult.order_id
        );
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = savedResult;
          return copy;
        }
        return [savedResult, ...prev];
      });

      if (nextOrderStatus) {
        setOrders((prev) =>
          prev.map((order) =>
            order.id === savedResult.order_id
              ? { ...order, status: nextOrderStatus }
              : order
          )
        );
      }
    },
    []
  );

  const handleOrderFinalized = useCallback(
    (orderId: string, updatedResult: LabResult) => {
      setResults((prev) =>
        prev.map((item) =>
          item.id === updatedResult.id || item.order_id === orderId
            ? updatedResult
            : item
        )
      );
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId ? { ...order, status: 'final' } : order
        )
      );
    },
    []
  );

  const counts = useMemo(() => {
    const preAnalytic = orders.filter(
      (o) => o.status === 'ordered' || o.status === 'specimen_collected'
    ).length;
    const analytic = orders.filter((o) => o.status !== 'rejected').length;
    const readySignOff = orders.filter(
      (o) =>
        o.status !== 'final' &&
        o.status !== 'rejected' &&
        results.some((r) => r.order_id === o.id)
    ).length;
    return { preAnalytic, analytic, readySignOff };
  }, [orders, results]);

  // Tab default otomatis mengikuti peran aktif:
  // - Analis Lab / ATLM -> Spesimen & Input Hasil (Sign-Off disembunyikan dari menu kerja utama)
  // - Dokter Spesialis Patologi -> langsung masuk ke Sign-Off Patolog
  // - Admin SIMRS -> Mode Pantau (Lihat Saja)
  const defaultTab: LabTab =
    currentRole === 'Dokter Spesialis Patologi' ? 'signoff' : 'specimen';

  const allowedTabs: LabTab[] = useMemo(() => {
    const list: LabTab[] = [];
    if (canViewSpecimen) list.push('specimen');
    if (canViewEntry) list.push('entry');
    // Bagi Analis Lab / ATLM, tab Sign-Off hanya ditampilkan bagi Patolog & Admin agar tidak rancu dengan tugas ATLM
    if (canViewSignOff && currentRole !== 'Analis Lab / ATLM') {
      list.push('signoff');
    }
    return list;
  }, [canViewSpecimen, canViewEntry, canViewSignOff, currentRole]);

  const activeTab: LabTab =
    selectedTab && allowedTabs.includes(selectedTab)
      ? selectedTab
      : allowedTabs.includes(defaultTab)
        ? defaultTab
        : (allowedTabs[0] ?? 'specimen');

  const isActiveTabReadOnly =
    (activeTab === 'specimen' && !canActSpecimen) ||
    (activeTab === 'entry' && !canActEntry) ||
    (activeTab === 'signoff' && !canActSignOff);

  if (!hasAnyLabAccess) {
    const fallbackRoute =
      currentRole === 'Dokter Pengirim'
        ? { href: '/dokter', label: 'Buka Portal Dokter (CPOE)' }
        : { href: '/', label: 'Kembali ke Ringkasan & SATUSEHAT' };

    return (
      <div className="card-elevated p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="h-12 w-12 rounded-full bg-[var(--danger-soft)] border border-[var(--danger-line)] text-[var(--danger)] flex items-center justify-center mx-auto">
          <Lock className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-[var(--text)]">
            Workbench Lab Tidak Tersedia untuk Peran Ini
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Anda sedang masuk sebagai <strong>{currentRole}</strong>. Penerimaan
            spesimen &amp; input hasil adalah kewenangan{' '}
            <strong>Analis Lab / ATLM</strong>, sedangkan verifikasi final adalah
            kewenangan <strong>Dokter Spesialis Patologi</strong>.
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

  return (
    <div className="space-y-6">
      {(isReadOnlyWorkbench || isActiveTabReadOnly) && (
        <div className="no-print flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface-2)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
          <Eye className="h-4 w-4 text-[var(--accent)] shrink-0" />
          <span>
            Mode Pantau (Lihat Saja) pada tab ini untuk peran{' '}
            <strong>{currentRole}</strong>. Perubahan data hanya diizinkan bagi
            peran yang berwenang.
          </span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-ink)]">
            {currentRole === 'Dokter Spesialis Patologi'
              ? 'Workbench Dokter Spesialis Patologi'
              : currentRole === 'Analis Lab / ATLM'
                ? 'Workbench Analis Lab (ATLM)'
                : 'Workbench Laboratorium & Patologi (Pantau)'}
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            {currentRole === 'Dokter Spesialis Patologi'
              ? 'Verifikasi hasil PK, laporan sinoptik & foto preparat PA, protokol Read-Back kritis, serta otorisasi sign-off final.'
              : currentRole === 'Analis Lab / ATLM'
                ? 'Validasi barcode spesimen pre-analitik, pencatatan mutu sampel, simulasi analyzer, serta pelaporan hasil PK & PA.'
                : 'Pemantauan operasional antrean spesimen, pemeriksaan lab, dan status verifikasi patologi.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1">
            {allowedTabs.includes('specimen') && (
              <button
                type="button"
                onClick={() => setSelectedTab('specimen')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                  activeTab === 'specimen'
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                <TestTube2 className="h-3.5 w-3.5" />
                <span>
                  Spesimen ({counts.preAnalytic})
                  {!canActSpecimen ? ' · Lihat' : ''}
                </span>
              </button>
            )}
            {allowedTabs.includes('entry') && (
              <button
                type="button"
                onClick={() => setSelectedTab('entry')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                  activeTab === 'entry'
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>
                  Input Hasil ({counts.analytic})
                  {!canActEntry ? ' · Lihat' : ''}
                </span>
              </button>
            )}
            {allowedTabs.includes('signoff') && (
              <button
                type="button"
                onClick={() => setSelectedTab('signoff')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                  activeTab === 'signoff'
                    ? 'bg-[var(--color-accent)] text-white'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                )}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>
                  Sign-Off Patolog ({counts.readySignOff})
                  {!canActSignOff ? ' · Lihat' : ''}
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={handleManualRefresh}
            className="h-9 px-3 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)] text-xs font-semibold text-[var(--color-ink-2)] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
            />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {usingFallback && (
        <div className="no-print rounded-[var(--radius-control)] border border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] px-4 py-2.5 text-xs text-[var(--color-warn)]">
          Mode simulasi aktif (menggunakan data fallback lokal karena Supabase belum terhubung atau tabel masih kosong).
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            'no-print flex items-center justify-between gap-3 text-xs font-medium px-4 py-3 rounded-[var(--radius-control)] border',
            feedback.type === 'error'
              ? 'text-[var(--color-critical)] bg-[var(--color-critical-soft)] border-[var(--color-critical-rule)]'
              : 'text-[var(--color-accent)] bg-[var(--color-accent-soft)] border-[var(--color-accent-border)]'
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-semibold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {loading ? (
        <div className="card-elevated p-8 text-center text-sm text-[var(--color-muted)]">
          Memuat antrean laboratorium dan hasil pemeriksaan...
        </div>
      ) : (
        <>
          {activeTab === 'specimen' && (
            <div className={isActiveTabReadOnly ? 'pointer-events-none opacity-80 select-none' : undefined}>
              <SpecimenTab
                orders={orders}
                specimens={specimens}
                onSpecimenRecorded={handleSpecimenRecorded}
                onNotify={handleNotify}
              />
            </div>
          )}

          {activeTab === 'entry' && (
            <div className={isActiveTabReadOnly ? 'pointer-events-none opacity-80 select-none' : undefined}>
              <ResultEntryTab
                orders={orders}
                results={results}
                onResultSaved={handleResultSaved}
                onNotify={handleNotify}
              />
            </div>
          )}

          {activeTab === 'signoff' && (
            <div className={isActiveTabReadOnly ? 'pointer-events-none opacity-80 select-none' : undefined}>
              <SignOffTab
                orders={orders}
                results={results}
                onOrderFinalized={handleOrderFinalized}
                onNotify={handleNotify}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
