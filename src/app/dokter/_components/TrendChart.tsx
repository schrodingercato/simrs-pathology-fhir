import React from 'react';
import { TrendingUp } from 'lucide-react';
import type { LoincTest } from '@/types/simrs';
import { formatDateTime } from '@/lib/utils';
import { isCriticalFlag } from '../_lib/format';
import type { OrderRecord } from '../_lib/types';

const WIDTH = 360;
const HEIGHT = 170;
const PAD = { top: 16, right: 16, bottom: 28, left: 44 };

/**
 * Grafik tren hasil numerik Patologi Klinik (SVG murni, tanpa library)
 * untuk satu pasien & satu kode LOINC. Menampilkan pita nilai rujukan
 * (hijau) dan garis batas nilai kritis (merah putus-putus).
 */
export function TrendChart({
  orders,
  test,
}: {
  orders: OrderRecord[];
  test: LoincTest | undefined;
}) {
  const points = orders
    .filter((o) => o.result && o.result.numeric_value !== null)
    .map((o) => ({
      id: o.id,
      at: o.result?.verified_at ?? o.created_at,
      value: o.result?.numeric_value as number,
      critical: isCriticalFlag(o.result?.abnormal_flag),
      abnormal: o.result?.abnormal_flag !== 'normal',
    }))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  if (!test || test.pathology_type !== 'clinical' || points.length === 0) {
    return (
      <p className="text-xs text-[var(--color-muted)]">
        Grafik tren tersedia untuk hasil numerik Patologi Klinik.
      </p>
    );
  }

  const candidates = [
    ...points.map((p) => p.value),
    test.ref_low,
    test.ref_high,
    test.critical_low,
    test.critical_high,
  ].filter((v): v is number => typeof v === 'number');
  let min = Math.min(...candidates);
  let max = Math.max(...candidates);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const nonNegative = min >= 0;
  min -= span * 0.08;
  max += span * 0.08;
  // Nilai laboratorium tidak pernah negatif: jangan tampilkan sumbu < 0.
  if (nonNegative) min = Math.max(0, min);

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * innerH;

  const ticks = Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.value)}`).join(' ');

  return (
    <figure className="space-y-2">
      <figcaption className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-2)]">
        <TrendingUp className="h-3.5 w-3.5 text-[var(--color-accent)]" />
        Tren {test.test_name} ({test.unit})
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full h-auto rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-white"
        role="img"
        aria-label={`Grafik tren ${test.test_name}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 6}
              y={y(t) + 3}
              textAnchor="end"
              fontSize={10}
              fill="#64748b"
            >
              {Number(t.toFixed(2))}
            </text>
          </g>
        ))}

        {test.ref_low !== null && test.ref_high !== null && (
          <rect
            x={PAD.left}
            width={innerW}
            y={y(test.ref_high)}
            height={Math.max(0, y(test.ref_low) - y(test.ref_high))}
            fill="#0f766e"
            opacity={0.08}
          />
        )}

        {[test.critical_low, test.critical_high].map((c, idx) =>
          c === null ? null : (
            <g key={idx}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(c)}
                y2={y(c)}
                stroke="#dc2626"
                strokeDasharray="4 3"
                strokeWidth={1}
              />
              <text
                x={WIDTH - PAD.right}
                y={y(c) - 3}
                textAnchor="end"
                fontSize={9}
                fill="#dc2626"
              >
                kritis {c}
              </text>
            </g>
          )
        )}

        <path d={path} fill="none" stroke="#0f766e" strokeWidth={2} />

        {points.map((p, i) => (
          <g key={p.id}>
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r={p.critical ? 5 : 4}
              fill={p.critical ? '#dc2626' : p.abnormal ? '#b45309' : '#0f766e'}
              stroke="#fff"
              strokeWidth={1.5}
            >
              <title>{`${p.value} ${test.unit ?? ''} — ${formatDateTime(p.at)}`}</title>
            </circle>
            <text
              x={x(i)}
              y={HEIGHT - 10}
              textAnchor="middle"
              fontSize={9}
              fill="#64748b"
            >
              {new Date(p.at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap gap-3 text-[10px] text-[var(--color-muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-3 bg-teal-700/20 inline-block" /> Rentang rujukan
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0 w-3 border-t border-dashed border-red-600 inline-block" /> Batas kritis
        </span>
        <span>{points.length} titik hasil</span>
      </div>
    </figure>
  );
}
