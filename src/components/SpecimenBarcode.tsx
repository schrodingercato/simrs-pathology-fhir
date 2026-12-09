'use client';

import React from 'react';

interface SpecimenBarcodeProps {
  code: string;
  snomedCode?: string;
  subtitle?: string;
}

/**
 * Merender barcode 1D deterministik bergaya Code-128 dalam format SVG tajam
 * untuk label stiker tabung spesimen laboratorium.
 */
export function SpecimenBarcode({
  code,
  snomedCode,
  subtitle,
}: SpecimenBarcodeProps) {
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 6;

  // Start guard bars
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < code.length; i += 1) {
    const charCode = code.charCodeAt(i);
    const w1 = (charCode % 3) + 1;
    const g1 = ((charCode >> 2) % 2) + 1;
    const w2 = ((charCode >> 3) % 2) + 1;
    const g2 = ((charCode >> 4) % 2) + 2;

    bars.push({ x: cursor, w: w1 });
    cursor += w1 + g1;
    bars.push({ x: cursor, w: w2 });
    cursor += w2 + g2;
  }

  // Stop guard bars
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 2 });
  cursor += 8;

  const totalWidth = Math.max(cursor, 180);

  return (
    <div className="inline-flex flex-col items-start rounded-lg border border-[var(--color-rule)] bg-white px-3.5 py-2.5">
      <svg
        viewBox={`0 0 ${totalWidth} 44`}
        className="h-11 w-full max-w-[230px]"
        role="img"
        aria-label={`Barcode spesimen ${code}`}
      >
        <rect x="0" y="0" width={totalWidth} height="44" fill="#ffffff" />
        {bars.map((bar, idx) => (
          <rect
            key={`${bar.x}-${idx}`}
            x={bar.x}
            y="2"
            width={bar.w}
            height="40"
            fill="#0f172a"
          />
        ))}
      </svg>
      <div className="mt-1.5 w-full flex items-center justify-between gap-3 text-[11px] font-mono text-[var(--color-ink)]">
        <span className="font-semibold tracking-wide">{code}</span>
        {snomedCode && (
          <span className="text-[var(--color-muted)]">SNOMED {snomedCode}</span>
        )}
      </div>
      {subtitle && (
        <p className="text-[10px] text-[var(--color-muted)] mt-0.5 truncate max-w-[230px]">
          {subtitle}
        </p>
      )}
    </div>
  );
}
