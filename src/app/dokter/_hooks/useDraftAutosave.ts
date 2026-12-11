'use client';

import { useEffect, useState } from 'react';
import type { OrderPriority } from '@/types/simrs';
import type { OrderDraft } from '../_lib/types';

const STORAGE_KEY = 'simrs_dokter_order_draft_v1';
const SAVE_DELAY_MS = 600;

/** Bentuk draf yang disimpan di localStorage (hanya ID, bukan objek penuh). */
export interface StoredDraft {
  patientId: string | null;
  testCode: string | null;
  priority: OrderPriority;
  clinicalNotes: string;
  diagnosisCode: string;
  savedAt: string;
}

/** Membaca draf terakhir; aman dipanggil saat render server (mengembalikan null). */
export function readStoredDraft(): StoredDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearStoredDraft() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage tidak tersedia: abaikan
  }
}

/**
 * Menyimpan draf order CPOE otomatis (debounce) agar isian dokter tidak
 * hilang saat halaman dimuat ulang atau berpindah menu.
 */
export function useDraftAutosave(draft: OrderDraft, enabled: boolean) {
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => {
      const payload: StoredDraft = {
        patientId: draft.patient?.id ?? null,
        testCode: draft.test?.code ?? null,
        priority: draft.priority,
        clinicalNotes: draft.clinicalNotes,
        diagnosisCode: draft.diagnosisCode,
        savedAt: new Date().toISOString(),
      };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        setSavedAt(payload.savedAt);
      } catch {
        setSavedAt(null);
      }
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draft, enabled]);

  return { savedAt };
}
