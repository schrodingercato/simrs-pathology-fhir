'use client';

import { useCallback, useState } from 'react';

const STORAGE_KEY = 'simrs_dokter_favorite_tests_v1';
export const MAX_FAVORITES = 8;

function readFavorites(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Daftar kode LOINC favorit dokter (disimpan di localStorage) agar
 * pemeriksaan yang sering dipesan bisa dipilih dengan satu klik.
 */
export function useFavoriteTests() {
  const [favorites, setFavorites] = useState<string[]>(readFavorites);

  const toggleFavorite = useCallback((code: string) => {
    setFavorites((prev) => {
      const next = prev.includes(code)
        ? prev.filter((c) => c !== code)
        : [...prev, code].slice(-MAX_FAVORITES);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // storage tidak tersedia: favorit hanya berlaku di sesi ini
      }
      return next;
    });
  }, []);

  return { favorites, toggleFavorite };
}
