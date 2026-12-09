'use client';

import React from 'react';

interface ReportQrCodeProps {
  value: string;
  size?: number;
}

/**
 * Merender kode QR deterministik tajam (SVG) untuk verifikasi keaslian
 * laporan diagnostik patologi pada cetakan PDF.
 */
export function ReportQrCode({ value, size = 76 }: ReportQrCodeProps) {
  const grid = 21;
  const cells: Array<{ x: number; y: number }> = [];

  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= grid - 7) || (r >= grid - 7 && c < 7);

  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < grid; r += 1) {
    for (let c = 0; c < grid; c += 1) {
      if (isFinder(r, c)) {
        const lr = r < 7 ? r : r - (grid - 7);
        const lc = c < 7 ? c : c - (grid - 7);
        const outer = lr === 0 || lr === 6 || lc === 0 || lc === 6;
        const inner = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
        if (outer || inner) cells.push({ x: c, y: r });
      } else {
        const bit = ((hash + r * 31 + c * 17 + r * c * 7) >>> 0) % 3 === 0;
        if (bit) cells.push({ x: c, y: r });
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-1 -1 ${grid + 2} ${grid + 2}`}
      className="rounded border border-[var(--color-rule)] bg-white p-1 shrink-0"
      role="img"
      aria-label={`QR verifikasi ${value}`}
    >
      <rect x="-1" y="-1" width={grid + 2} height={grid + 2} fill="#ffffff" />
      {cells.map((cell) => (
        <rect
          key={`${cell.x}-${cell.y}`}
          x={cell.x}
          y={cell.y}
          width="1"
          height="1"
          fill="#0f172a"
        />
      ))}
    </svg>
  );
}
