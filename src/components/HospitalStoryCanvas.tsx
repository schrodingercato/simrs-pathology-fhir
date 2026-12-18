'use client';

import React from 'react';
import Image from 'next/image';

export interface StorySceneAsset {
  id: string;
  imageSrc: string;
  imageAlt: string;
  /** Titik fokus zoom agar objek utama di kanan-tengah makin tajam saat di-scroll */
  focalOrigin: string;
  /** Posisi objek saat layar ponsel agar subjek utama tidak terpotong */
  mobileObjectPosition: string;
}

interface HospitalStoryCanvasProps {
  scenes: StorySceneAsset[];
  /** Kemajuan scroll keseluruhan di seluruh trek cerita (0..1) */
  progress: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Kanvas visual scrollytelling berbasis 6 render 3D studio arsitektural.
 * Menggunakan properti GPU-composited (transform & opacity) agar halus 60fps
 * tanpa kotak buram yang menutupi objek utama di sisi kanan-tengah.
 */
export function HospitalStoryCanvas({
  scenes,
  progress,
}: HospitalStoryCanvasProps) {
  const total = scenes.length;
  const clamped = clamp(progress, 0, 1);
  const scaled = clamped * total;

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0f172a] select-none"
      aria-hidden="true"
    >
      {scenes.map((scene, index) => {
        // Setiap bab menempati rentang [index, index + 1] pada skala `scaled` (0..total).
        // Lapisan `index + 1` berada di atas `index` (zIndex lebih tinggi), sehingga
        // lapisan aktif tetap opacity 1 hingga lapisan berikutnya menutup penuh 100%
        // — hasil crossfade mulus tanpa efek gelap/kedip di tengah transisi.
        const local = scaled - index;
        const isFirst = index === 0;
        const isLast = index === total - 1;

        let opacity = 0;
        if (isFirst) {
          opacity = local <= 1.05 ? 1 : 0;
        } else if (isLast) {
          opacity = local < -0.22 ? 0 : smoothstep(-0.22, 0.02, local);
        } else if (local >= -0.22 && local <= 1.05) {
          opacity = smoothstep(-0.22, 0.02, local);
        }

        const activeLocal = clamp(local, 0, 1);
        // Zoom-in lembut (1.00 -> 1.11) + geser paralaks sangat halus
        const zoomScale = 1.01 + activeLocal * 0.1;
        const panX = (index % 2 === 0 ? -1 : 1) * (activeLocal - 0.5) * 1.4;
        const panY = (0.5 - activeLocal) * 0.8;

        const isVisible = opacity > 0.005;

        return (
          <div
            key={scene.id}
            className="absolute inset-0 will-change-transform"
            style={{
              opacity: isVisible ? opacity : 0,
              zIndex: index + 1,
              visibility: isVisible ? 'visible' : 'hidden',
            }}
          >
            <div
              className="relative h-full w-full will-change-transform"
              style={{
                transformOrigin: scene.focalOrigin,
                transform: `scale(${zoomScale.toFixed(4)}) translate3d(${panX.toFixed(2)}%, ${panY.toFixed(2)}%, 0)`,
              }}
            >
              <Image
                src={scene.imageSrc}
                alt={scene.imageAlt}
                fill
                priority={index < 2}
                sizes="100vw"
                quality={90}
                className={`object-cover ${scene.mobileObjectPosition} md:object-center`}
              />
            </div>
          </div>
        );
      })}

      {/* Scrim gradasi tipis HANYA di tepi kiri (desktop) dan tepi bawah (mobile/desktop)
          agar teks editorial terbaca jelas tanpa menutupi scenery 3D di kanan-tengah */}
      <div
        className="pointer-events-none absolute inset-0 z-20 hidden md:block"
        style={{
          background:
            'linear-gradient(96deg, rgba(15, 23, 42, 0.80) 0%, rgba(15, 23, 42, 0.56) 28%, rgba(15, 23, 42, 0.14) 50%, rgba(15, 23, 42, 0) 68%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 z-20 md:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(15, 23, 42, 0.18) 0%, rgba(15, 23, 42, 0.08) 34%, rgba(15, 23, 42, 0.72) 64%, rgba(15, 23, 42, 0.90) 100%)',
        }}
      />
      {/* Gradasi sangat halus di tepi paling bawah untuk bilah estafet */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 z-20 hidden md:block"
        style={{
          background:
            'linear-gradient(180deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, 0.62) 100%)',
        }}
      />
    </div>
  );
}
