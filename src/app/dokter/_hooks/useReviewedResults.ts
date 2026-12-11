'use client';

import { useCallback, useMemo, useState } from 'react';
import type { OrderRecord } from '../_lib/types';

const STORAGE_KEY = 'simrs_dokter_reviewed_results_v1';

/** Peta per dokter: { [actorName]: { [reviewKey]: ISO waktu ditinjau } }. */
type ReviewStore = Record<string, Record<string, string>>;

/**
 * Kunci tinjauan memakai versi hasil, sehingga hasil yang direvisi (amended)
 * otomatis kembali berstatus "belum ditinjau".
 */
export function reviewKey(order: OrderRecord): string | null {
  if (!order.result) return null;
  return `${order.id}:v${order.result.version}`;
}

function readStore(): ReviewStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as ReviewStore) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: ReviewStore) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // storage tidak tersedia: status tinjauan hanya berlaku di sesi ini
  }
}

/**
 * Menyimpan status "hasil sudah ditinjau" per dokter pengirim di localStorage,
 * agar dokter tahu hasil mana yang baru masuk dan belum dibaca.
 */
export function useReviewedResults(actorName: string) {
  const [store, setStore] = useState<ReviewStore>(readStore);
  const mine = useMemo(() => store[actorName] ?? {}, [store, actorName]);

  const reviewedAt = useCallback(
    (order: OrderRecord): string | null => {
      const key = reviewKey(order);
      return key ? (mine[key] ?? null) : null;
    },
    [mine]
  );

  const isUnreviewed = useCallback(
    (order: OrderRecord) => Boolean(order.result) && reviewedAt(order) === null,
    [reviewedAt]
  );

  const markReviewed = useCallback(
    (orders: OrderRecord[]) => {
      const now = new Date().toISOString();
      setStore((prev) => {
        const nextMine = { ...(prev[actorName] ?? {}) };
        for (const order of orders) {
          const key = reviewKey(order);
          if (key && !nextMine[key]) nextMine[key] = now;
        }
        const next = { ...prev, [actorName]: nextMine };
        writeStore(next);
        return next;
      });
    },
    [actorName]
  );

  return { reviewedAt, isUnreviewed, markReviewed };
}
