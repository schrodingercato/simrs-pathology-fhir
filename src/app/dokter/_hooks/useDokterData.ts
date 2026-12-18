'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LabOrder } from '@/types/simrs';
import { loadDokterData } from '../_lib/data';
import type { DokterDataBundle, OrderRecord } from '../_lib/types';

const EMPTY_BUNDLE: DokterDataBundle = {
  patients: [],
  catalog: [],
  orders: [],
  source: 'mock-fallback',
};

/**
 * Hook pusat data Portal Dokter: memuat pasien, katalog LOINC, order,
 * hasil lab, dan spesimen, serta menyediakan fungsi refresh manual.
 * Order yang dibuat saat mode demo disimpan sementara di state lokal
 * agar tetap muncul di riwayat meski tidak tersimpan di database.
 */
export function useDokterData() {
  const [bundle, setBundle] = useState<DokterDataBundle>(EMPTY_BUNDLE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [localOrders, setLocalOrders] = useState<OrderRecord[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadDokterData()
      .then((data) => {
        if (!active) return;
        setBundle(data);
        setError(null);
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const refresh = useCallback(() => {
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }, []);

  /** Menambahkan order baru ke riwayat sesi (dipakai saat mode demo). */
  const addLocalOrder = useCallback(
    (order: LabOrder) => {
      setLocalOrders((prev) => [
        {
          ...order,
          patient:
            order.patient ?? bundle.patients.find((p) => p.id === order.patient_id),
          loinc_test:
            order.loinc_test ??
            bundle.catalog.find((c) => c.code === order.loinc_code),
          result: null,
          specimen: null,
          isLocal: true,
        },
        ...prev,
      ]);
    },
    [bundle.patients, bundle.catalog]
  );

  /** Memperbarui order di state lokal (berguna pada mode demo/fallback). */
  const patchLocalOrder = useCallback(
    (updated: LabOrder) => {
      const enriched: OrderRecord = {
        ...updated,
        patient:
          updated.patient ??
          bundle.patients.find((p) => p.id === updated.patient_id),
        loinc_test:
          updated.loinc_test ??
          bundle.catalog.find((c) => c.code === updated.loinc_code),
        result: null,
        specimen: null,
        isLocal: true,
      };
      setLocalOrders((prev) => {
        const exists = prev.some((o) => o.id === updated.id);
        return exists
          ? prev.map((o) => (o.id === updated.id ? { ...o, ...enriched } : o))
          : [enriched, ...prev];
      });
      setBundle((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === updated.id
            ? {
                ...o,
                ...updated,
                loinc_test:
                  updated.loinc_test ??
                  prev.catalog.find((c) => c.code === updated.loinc_code) ??
                  o.loinc_test,
              }
            : o
        ),
      }));
    },
    [bundle.patients, bundle.catalog]
  );

  const orders = useMemo(() => {
    const knownIds = new Set(bundle.orders.map((o) => o.id));
    const pending = localOrders.filter((o) => !knownIds.has(o.id));
    return [...pending, ...bundle.orders];
  }, [bundle.orders, localOrders]);

  return {
    patients: bundle.patients,
    catalog: bundle.catalog,
    orders,
    source: bundle.source,
    loading,
    error,
    lastSyncedAt,
    refresh,
    addLocalOrder,
    patchLocalOrder,
  };
}
