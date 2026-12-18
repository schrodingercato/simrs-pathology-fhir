'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

interface HospitalStoryCanvasProps {
  /** Kemajuan scroll keseluruhan di seluruh trek 6 bab (0..1) */
  progress: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Membuat tekstur layar UI klinis resolusi tajam pada kanvas 2D */
function createScreenTexture(
  variant: 'admin' | 'cpoe' | 'analyzer' | 'patolog' | 'fhir' | 'report'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Latar belakang layar bersih
    const isDark = variant === 'analyzer' || variant === 'fhir';
    ctx.fillStyle = isDark ? '#0B1622' : '#F8FAFC';
    ctx.fillRect(0, 0, 512, 320);

    // Bilah atas konsisten beraksen teal medis
    ctx.fillStyle = '#0F6E67';
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 17px sans-serif';

    const titles: Record<typeof variant, string> = {
      admin: 'SIMRS · REGISTRASI PASIEN',
      cpoe: 'CPOE PATOLOGI · ORDER LOINC',
      analyzer: 'LIS HEMATOLOGY & CHEMISTRY ANALYZER',
      patolog: 'PATOLOGI ANATOMI · MIKROSKOPI H&E',
      fhir: 'HL7 FHIR R4 · SATUSEHAT KEMENKES RI',
      report: 'LAPORAN PATOLOGI FINAL · TERVERIFIKASI',
    };
    ctx.fillText(titles[variant], 20, 29);

    if (variant === 'admin') {
      // Kartu identitas pasien & nomor RM
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(22, 66, 468, 96);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 66, 468, 96);

      ctx.fillStyle = '#0F6E67';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('RM-2026-001', 42, 102);
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('Budi Santoso · Laki-laki · 54 th', 42, 134);

      // Bar status koneksi unit
      const units = ['Poli Jantung', 'Lab Patologi', 'SATUSEHAT'];
      units.forEach((label, idx) => {
        const x = 22 + idx * 160;
        ctx.fillStyle = '#EBF7F6';
        ctx.fillRect(x, 186, 146, 54);
        ctx.strokeStyle = '#99D5CF';
        ctx.strokeRect(x, 186, 146, 54);
        ctx.fillStyle = '#0F6E67';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(label, x + 14, 218);
      });

      ctx.fillStyle = '#475569';
      ctx.font = '500 14px sans-serif';
      ctx.fillText('Status: Rekam Medis Tunggal Aktif', 22, 282);
    } else if (variant === 'cpoe') {
      // Baris katalog LOINC terpilih
      const rows = [
        ['10839-9', 'Troponin I (STAT)', '#B91C1C', '#FEF2F2'],
        ['718-7', 'Hemoglobin (PK)', '#0F6E67', '#EBF7F6'],
        ['22637-3', 'Biopsi Jaringan (PA)', '#0F6E67', '#EBF7F6'],
      ];
      rows.forEach(([code, name, fg, bg], i) => {
        const y = 66 + i * 64;
        ctx.fillStyle = bg;
        ctx.fillRect(22, y, 468, 52);
        ctx.strokeStyle = fg;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(22, y, 468, 52);
        ctx.fillStyle = fg;
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(`LOINC ${code}`, 38, y + 32);
        ctx.fillStyle = '#0F172A';
        ctx.font = '600 16px sans-serif';
        ctx.fillText(name, 190, y + 32);
      });

      ctx.fillStyle = '#0F6E67';
      ctx.fillRect(22, 266, 210, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('KIRIM ORDER KE LAB ->', 42, 290);
    } else if (variant === 'analyzer') {
      // Grid dan gelombang analyzer klinis
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      for (let x = 24; x < 490; x += 38) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x, 224);
        ctx.stroke();
      }
      for (let y = 72; y < 230; y += 34) {
        ctx.beginPath();
        ctx.moveTo(20, y);
        ctx.lineTo(492, y);
        ctx.stroke();
      }

      // Kurva spektrum teal cerah
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      const pts: Array<[number, number]> = [
        [24, 190],
        [90, 186],
        [130, 102],
        [165, 206],
        [220, 152],
        [280, 168],
        [330, 82],
        [375, 196],
        [430, 160],
        [486, 158],
      ];
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = '#99F6E4';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('BARCODE: SPC-2026-091  ·  TROPONIN I: 1.85 ng/mL', 24, 264);
      ctx.fillStyle = '#FCA5A5';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('FLAG: NILAI KRITIS TERDETEKSI -> ESKALASI PATOLOG', 24, 294);
    } else if (variant === 'patolog') {
      // Pratinjau histopatologi H&E + sinoptik CAP
      ctx.fillStyle = '#FCE7F3';
      ctx.fillRect(22, 66, 210, 182);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(22, 66, 210, 182);

      // Pola sel jaringan H&E bergaya artistik rapi
      const cells = [
        [68, 114, 24, '#EC4899'],
        [124, 102, 28, '#A855F7'],
        [176, 128, 22, '#DB2777'],
        [88, 174, 30, '#C026D3'],
        [152, 188, 26, '#EC4899'],
        [192, 198, 18, '#9333EA'],
      ] as const;
      cells.forEach(([cx, cy, r, col]) => {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.arc(cx + 3, cy - 2, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Panel verifikasi & read-back kanan
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Sinoptik CAP & Validasi', 252, 92);
      ctx.fillStyle = '#334155';
      ctx.font = '500 14px sans-serif';
      ctx.fillText('• Foto Preparat H&E 40x', 252, 124);
      ctx.fillText('• Margin: Negatif (R0)', 252, 152);
      ctx.fillText('• Read-Back KARS: Tercatat', 252, 180);

      ctx.fillStyle = '#0F6E67';
      ctx.fillRect(252, 206, 236, 42);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('SIGN-OFF FINAL DISAHKAN', 274, 233);

      ctx.fillStyle = '#475569';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('dr. Hendra Wijaya, Sp.PK / Sp.PA', 22, 286);
    } else if (variant === 'fhir') {
      // Status bundle HL7 FHIR R4 -> SATUSEHAT
      const resources = [
        ['Encounter', '201 CREATED', '#2DD4BF'],
        ['ServiceRequest', '201 CREATED', '#2DD4BF'],
        ['Observation', '201 CREATED', '#2DD4BF'],
        ['Audit Trail', 'TERKUNCI · IT RS', '#38BDF8'],
      ];
      resources.forEach(([res, status, col], i) => {
        const y = 66 + i * 56;
        ctx.fillStyle = '#112233';
        ctx.fillRect(22, y, 468, 44);
        ctx.strokeStyle = '#1E3A5F';
        ctx.strokeRect(22, y, 468, 44);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(`FHIR ${res}`, 38, y + 28);
        ctx.fillStyle = col;
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText(status, 315, y + 28);
      });
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('api-satusehat-stg.dto.kemkes.go.id/fhir-r4/v1', 22, 304);
    } else {
      // Laporan final kembali ke dokter pengirim
      ctx.fillStyle = '#EBF7F6';
      ctx.beginPath();
      ctx.arc(82, 134, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0F6E67';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(64, 134);
      ctx.lineTo(78, 148);
      ctx.lineTo(104, 118);
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText('Hasil Final Diterima DPJP', 146, 122);
      ctx.fillStyle = '#475569';
      ctx.font = '500 15px sans-serif';
      ctx.fillText('Grafik tren & PDF berkop RS siap cetak', 146, 152);

      // Grafik tren batang bersih
      const bars = [48, 72, 62, 90, 56, 44];
      bars.forEach((h, i) => {
        const x = 44 + i * 74;
        ctx.fillStyle = i === 3 ? '#0F6E67' : '#99D5CF';
        ctx.fillRect(x, 280 - h, 46, h);
      });
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Karakter figur klinis minimalis bergaya maket arsitektural (halus, bukan kotak kaku) */
function buildStylizedClinician(options: {
  coatColor: number;
  accentColor: number;
  gloveColor?: number;
  skinColor?: number;
  seated?: boolean;
  holdingScanner?: boolean;
}): THREE.Group {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({
    color: options.coatColor,
    roughness: 0.42,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: options.accentColor,
    roughness: 0.45,
    metalness: 0.06,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: options.skinColor ?? 0xe8c4a8,
    roughness: 0.55,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
  });
  const handMat = new THREE.MeshStandardMaterial({
    color: options.gloveColor ?? options.skinColor ?? 0xe8c4a8,
    roughness: 0.35,
  });

  const yOffset = options.seated ? -0.26 : 0;

  // Kaki / celana rapi
  if (!options.seated) {
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.56, 8, 16);
    const leftLeg = new THREE.Mesh(legGeo, accentMat);
    leftLeg.position.set(-0.11, 0.38, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, accentMat);
    rightLeg.position.set(0.11, 0.38, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);
  } else {
    const thighGeo = new THREE.CapsuleGeometry(0.085, 0.36, 8, 16);
    [-0.11, 0.11].forEach((x) => {
      const thigh = new THREE.Mesh(thighGeo, accentMat);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(x, 0.52, 0.18);
      thigh.castShadow = true;
      group.add(thigh);
    });
  }

  // Jas putih / blazer klinis (siluet kapsul halus + kerah)
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.21, 0.46, 12, 24),
    coatMat
  );
  torso.scale.set(1.06, 1, 0.72);
  torso.position.set(0, 1.06 + yOffset, 0);
  torso.castShadow = true;
  group.add(torso);

  // Tanda pengenal ID rumah sakit kecil di dada
  const badge = new THREE.Mesh(
    new RoundedBoxGeometry(0.08, 0.11, 0.015, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x0f6e67, roughness: 0.3 })
  );
  badge.position.set(0.1, 1.15 + yOffset, 0.155);
  group.add(badge);

  // Leher & Kepala halus
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 0.12, 16),
    skinMat
  );
  neck.position.set(0, 1.44 + yOffset, 0);
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 28, 24), skinMat);
  head.position.set(0, 1.61 + yOffset, 0.01);
  head.castShadow = true;
  group.add(head);

  // Rambut rapi menyatu dengan kepala
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 1.63 + yOffset, -0.015);
  hair.rotation.x = -0.18;
  group.add(hair);

  // Lengan mengarah lembut ke meja kerja di depan
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.38, 8, 16);
  const leftArm = new THREE.Mesh(armGeo, coatMat);
  leftArm.position.set(-0.25, 1.04 + yOffset, 0.16);
  leftArm.rotation.set(-0.92, 0, 0.18);
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, coatMat);
  rightArm.position.set(0.25, 1.04 + yOffset, 0.18);
  rightArm.rotation.set(-1.02, 0, -0.16);
  rightArm.castShadow = true;
  group.add(leftArm, rightArm);

  // Tangan / sarung tangan nitril
  const handGeo = new THREE.SphereGeometry(0.056, 16, 14);
  const leftHand = new THREE.Mesh(handGeo, handMat);
  leftHand.position.set(-0.18, 0.92 + yOffset, 0.36);
  const rightHand = new THREE.Mesh(handGeo, handMat);
  rightHand.position.set(0.19, 0.91 + yOffset, 0.38);
  group.add(leftHand, rightHand);

  if (options.holdingScanner) {
    const scanner = new THREE.Mesh(
      new RoundedBoxGeometry(0.06, 0.11, 0.14, 3, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 })
    );
    scanner.position.set(0.19, 0.93 + yOffset, 0.45);
    scanner.rotation.x = 0.25;
    group.add(scanner);
  }

  return group;
}

/** Membangun meja klinis arsitektural rapi dengan kaki aluminium */
function buildClinicalDesk(
  width: number,
  depth: number,
  topColor: number
): THREE.Group {
  const desk = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    color: topColor,
    roughness: 0.28,
    metalness: 0.06,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.72,
  });

  const tabletop = new THREE.Mesh(
    new RoundedBoxGeometry(width, 0.08, depth, 4, 0.02),
    topMat
  );
  tabletop.position.y = 0.78;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  desk.add(tabletop);

  const legGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.76, 16);
  const lx = width / 2 - 0.14;
  const lz = depth / 2 - 0.12;
  [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(x, 0.38, z);
    leg.castShadow = true;
    desk.add(leg);
  });

  return desk;
}

/** Monitor medis aluminium dengan layar kanvas bercahaya lembut */
function buildMedicalMonitor(
  texture: THREE.CanvasTexture,
  width = 1.12,
  height = 0.68
): THREE.Group {
  const group = new THREE.Group();
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ec,
    roughness: 0.22,
    metalness: 0.78,
  });

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(0.36, 0.025, 0.24, 3, 0.01),
    aluMat
  );
  base.position.y = 0.012;
  const stem = new THREE.Mesh(
    new RoundedBoxGeometry(0.07, 0.26, 0.04, 2, 0.01),
    aluMat
  );
  stem.position.set(0, 0.15, -0.03);
  stem.rotation.x = -0.08;

  const bezel = new THREE.Mesh(
    new RoundedBoxGeometry(width + 0.05, height + 0.05, 0.045, 4, 0.016),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  bezel.position.set(0, 0.28 + height / 2, 0);
  bezel.castShadow = true;

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    })
  );
  screen.position.set(0, 0.28 + height / 2, 0.024);

  group.add(base, stem, bezel, screen);
  return group;
}

/** Pohon hias arsitektural lembut (tidak kaku) */
function buildArchitecturalTree(scale = 1): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, 1.3, 12),
    new THREE.MeshStandardMaterial({ color: 0x8d6e53, roughness: 0.85 })
  );
  trunk.position.y = 0.65;
  trunk.castShadow = true;
  tree.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x2f8573,
    roughness: 0.72,
  });
  const clusters: Array<[number, number, number, number]> = [
    [0, 1.55, 0, 0.62],
    [0.36, 1.38, 0.18, 0.42],
    [-0.34, 1.42, -0.16, 0.44],
    [0.12, 1.88, -0.1, 0.38],
  ];
  clusters.forEach(([x, y, z, r]) => {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), leafMat);
    sphere.position.set(x, y, z);
    sphere.castShadow = true;
    tree.add(sphere);
  });

  tree.scale.setScalar(scale);
  return tree;
}

/** Alas ruang diorama arsitektural (plinth putih berbingkai teal tipis) */
function buildStationPlinth(
  radiusX: number,
  radiusZ: number,
  wallBack = true
): THREE.Group {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(
    new RoundedBoxGeometry(radiusX * 2, 0.18, radiusZ * 2, 4, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.05,
    })
  );
  plinth.position.y = -0.09;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Garis aksen teal tipis di sekeliling plinth
  const trim = new THREE.Mesh(
    new RoundedBoxGeometry(radiusX * 2 + 0.06, 0.04, radiusZ * 2 + 0.06, 3, 0.02),
    new THREE.MeshStandardMaterial({
      color: 0x0f6e67,
      roughness: 0.35,
      metalness: 0.2,
    })
  );
  trim.position.y = -0.14;
  g.add(trim);

  if (wallBack) {
    // Dinding kaca lengkung/frosted ringan di sisi belakang ruangan
    const glassWall = new THREE.Mesh(
      new RoundedBoxGeometry(radiusX * 1.9, 2.7, 0.08, 3, 0.02),
      new THREE.MeshPhysicalMaterial({
        color: 0xdff2f0,
        roughness: 0.14,
        metalness: 0.05,
        transmission: 0.55,
        transparent: true,
        opacity: 0.72,
        thickness: 0.3,
      })
    );
    glassWall.position.set(0, 1.35, -radiusZ + 0.15);
    g.add(glassWall);

    // Bingkai dinding bagian atas
    const topBar = new THREE.Mesh(
      new RoundedBoxGeometry(radiusX * 1.94, 0.08, 0.12, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0x0f6e67,
        roughness: 0.32,
        metalness: 0.3,
      })
    );
    topBar.position.set(0, 2.72, -radiusZ + 0.15);
    g.add(topBar);
  }

  return g;
}

export function HospitalStoryCanvas({ progress }: HospitalStoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
  const pointerRef = useRef({ x: 0, y: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeaf1f5);
    scene.fog = new THREE.Fog(0xeaf1f5, 24, 58);

    // Studio PBR Image-Based Lighting (RoomEnvironment) agar logam, kaca, dan porselen tampak realistis
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      120
    );

    // Pencahayaan Studio Daylight Arsitektural
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc9d7e3, 0.9);
    hemiLight.position.set(0, 24, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff9f0, 2.2);
    sunLight.position.set(16, 26, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 75;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 26;
    sunLight.shadow.camera.bottom = -26;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0xd9f2ef, 0.7);
    fillLight.position.set(-18, 12, -16);
    scene.add(fillLight);

    // Lantai kampus arsitektural luas + grid tipis halus
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({
        color: 0xe6eef3,
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.18;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(90, 60, 0xbcd0dc, 0xd4e1ea);
    grid.position.y = -0.175;
    scene.add(grid);

    // Tekstur layar untuk 6 stasiun
    const textures = {
      admin: createScreenTexture('admin'),
      cpoe: createScreenTexture('cpoe'),
      analyzer: createScreenTexture('analyzer'),
      patolog: createScreenTexture('patolog'),
      fhir: createScreenTexture('fhir'),
      report: createScreenTexture('report'),
    };

    const whiteConcreteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.42,
      metalness: 0.04,
    });
    const oakMat = new THREE.MeshStandardMaterial({
      color: 0xc2956b,
      roughness: 0.62,
      metalness: 0.02,
    });
    const tealMat = new THREE.MeshStandardMaterial({
      color: 0x0f6e67,
      roughness: 0.34,
      metalness: 0.14,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3eb,
      roughness: 0.22,
      metalness: 0.82,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfe9e4,
      roughness: 0.1,
      metalness: 0.05,
      transmission: 0.72,
      transparent: true,
      opacity: 0.78,
      ior: 1.48,
      thickness: 0.4,
    });

    // =========================================================================
    // STASIUN 1: ADMIN SIMRS & GEDUNG RUMAH SAKIT MODERN (x: 0, z: 0)
    // =========================================================================
    const st1 = new THREE.Group();
    st1.position.set(0, 0, 0);
    st1.add(buildStationPlinth(5.2, 4.2, false));

    // Sayap kiri & kanan gedung RS putih modern
    const leftWing = new THREE.Mesh(
      new RoundedBoxGeometry(3.1, 3.3, 3.2, 4, 0.08),
      whiteConcreteMat
    );
    leftWing.position.set(-2.3, 1.65, -0.4);
    leftWing.castShadow = true;
    leftWing.receiveShadow = true;
    st1.add(leftWing);

    const rightWing = new THREE.Mesh(
      new RoundedBoxGeometry(3.1, 2.7, 3.0, 4, 0.08),
      whiteConcreteMat
    );
    rightWing.position.set(2.3, 1.35, -0.5);
    rightWing.castShadow = true;
    rightWing.receiveShadow = true;
    st1.add(rightWing);

    // Kisi-kisi kayu ek vertikal di fasad sayap
    for (let i = 0; i < 9; i++) {
      const finL = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 1.15, 0.12),
        oakMat
      );
      finL.position.set(-3.45 + i * 0.28, 2.35, 1.2);
      st1.add(finL);
    }
    for (let i = 0; i < 8; i++) {
      const finR = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.95, 0.12),
        oakMat
      );
      finR.position.set(1.25 + i * 0.28, 1.9, 1.0);
      st1.add(finR);
    }

    // Atrium kaca pusat setinggi 3 lantai berbingkai teal
    const atriumGlass = new THREE.Mesh(
      new RoundedBoxGeometry(2.3, 3.65, 2.7, 3, 0.06),
      glassMat
    );
    atriumGlass.position.set(0, 1.82, 0.05);
    st1.add(atriumGlass);

    const atriumRoof = new THREE.Mesh(
      new RoundedBoxGeometry(2.55, 0.14, 2.95, 3, 0.04),
      tealMat
    );
    atriumRoof.position.set(0, 3.68, 0.05);
    atriumRoof.castShadow = true;
    st1.add(atriumRoof);

    // Kanopi pintu masuk berlapis kayu
    const canopy = new THREE.Mesh(
      new RoundedBoxGeometry(3.2, 0.16, 1.7, 3, 0.04),
      whiteConcreteMat
    );
    canopy.position.set(0.4, 1.28, 1.85);
    canopy.castShadow = true;
    st1.add(canopy);

    const canopyUnder = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.04, 1.5),
      oakMat
    );
    canopyUnder.position.set(0.4, 1.19, 1.85);
    st1.add(canopyUnder);

    [-0.95, 1.75].forEach((px) => {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 1.24, 16),
        steelMat
      );
      pillar.position.set(px, 0.62, 2.45);
      pillar.castShadow = true;
      st1.add(pillar);
    });

    // Meja resepsionis Admin + layar RM di lobi kaca
    const adminDesk = buildClinicalDesk(1.7, 0.72, 0xffffff);
    adminDesk.position.set(0, 0, 0.45);
    st1.add(adminDesk);

    const adminMonitor = buildMedicalMonitor(textures.admin, 0.84, 0.52);
    adminMonitor.position.set(0.15, 0.82, 0.45);
    adminMonitor.rotation.y = -0.18;
    st1.add(adminMonitor);

    const adminStaff = buildStylizedClinician({
      coatColor: 0x0f6e67,
      accentColor: 0x334155,
      seated: false,
    });
    adminStaff.position.set(-0.4, 0, -0.05);
    st1.add(adminStaff);

    // Tanda palang medis 3D rapi di atas atrium
    const crossV = new THREE.Mesh(
      new RoundedBoxGeometry(0.16, 0.56, 0.08, 2, 0.03),
      tealMat
    );
    crossV.position.set(0, 4.1, 1.38);
    const crossH = new THREE.Mesh(
      new RoundedBoxGeometry(0.56, 0.16, 0.08, 2, 0.03),
      tealMat
    );
    crossH.position.set(0, 4.1, 1.38);
    st1.add(crossV, crossH);

    // Pepohonan taman RS
    const tree1 = buildArchitecturalTree(1.05);
    tree1.position.set(-4.1, 0, 2.2);
    const tree2 = buildArchitecturalTree(0.88);
    tree2.position.set(4.1, 0, 2.0);
    const tree3 = buildArchitecturalTree(0.95);
    tree3.position.set(4.4, 0, -2.2);
    st1.add(tree1, tree2, tree3);
    scene.add(st1);

    // =========================================================================
    // STASIUN 2: DOKTER PENGIRIM — RUANG CPOE PATOLOGI (x: 11.5, z: -2.0)
    // =========================================================================
    const st2 = new THREE.Group();
    st2.position.set(11.5, 0, -2.0);
    st2.add(buildStationPlinth(3.2, 2.7, true));

    // Aksen panel kayu hangat di belakang dokter
    const woodBack = new THREE.Mesh(
      new RoundedBoxGeometry(2.1, 2.2, 0.08, 2, 0.02),
      oakMat
    );
    woodBack.position.set(1.5, 1.15, -2.42);
    st2.add(woodBack);

    const docDesk = buildClinicalDesk(2.5, 1.05, 0xffffff);
    docDesk.position.set(0.3, 0, -0.2);
    st2.add(docDesk);

    const cpoeMonitor = buildMedicalMonitor(textures.cpoe, 1.24, 0.74);
    cpoeMonitor.position.set(0.55, 0.82, -0.45);
    cpoeMonitor.rotation.y = -0.22;
    st2.add(cpoeMonitor);

    // Tablet CPOE miring di kanan meja
    const tabletStand = new THREE.Mesh(
      new RoundedBoxGeometry(0.42, 0.3, 0.03, 3, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 })
    );
    tabletStand.position.set(1.3, 0.96, -0.1);
    tabletStand.rotation.set(-0.35, -0.45, 0);
    st2.add(tabletStand);

    // Stetoskop melengkung (TubeGeometry) di atas meja
    const stethCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 0.84, 0.08),
      new THREE.Vector3(-0.1, 0.85, 0.22),
      new THREE.Vector3(0.18, 0.84, 0.14),
      new THREE.Vector3(0.28, 0.84, -0.02),
    ]);
    const stethTube = new THREE.Mesh(
      new THREE.TubeGeometry(stethCurve, 24, 0.016, 8, false),
      tealMat
    );
    const stethBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.024, 20),
      steelMat
    );
    stethBell.position.set(0.28, 0.84, -0.02);
    st2.add(stethTube, stethBell);

    // Kursi ergonomis teal + Figur Dokter Pengirim
    const chairSeat = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, 0.09, 0.56, 3, 0.03),
      tealMat
    );
    chairSeat.position.set(-0.3, 0.48, -1.05);
    const chairBack = new THREE.Mesh(
      new RoundedBoxGeometry(0.58, 0.72, 0.09, 3, 0.03),
      tealMat
    );
    chairBack.position.set(-0.3, 0.88, -1.32);
    st2.add(chairSeat, chairBack);

    const doctorFig = buildStylizedClinician({
      coatColor: 0xffffff,
      accentColor: 0x0f6e67,
      seated: true,
    });
    doctorFig.position.set(-0.3, 0.12, -1.05);
    doctorFig.rotation.y = 0.22;
    st2.add(doctorFig);
    scene.add(st2);

    // =========================================================================
    // STASIUN 3: ANALIS LAB / ATLM — PRA-ANALITIK & ANALYZER (x: 20.5, z: -10.5)
    // =========================================================================
    const st3 = new THREE.Group();
    st3.position.set(20.5, 0, -10.5);
    st3.add(buildStationPlinth(3.6, 3.0, true));

    // Meja kerja stainless steel laboratorium
    const labBench = buildClinicalDesk(3.4, 1.25, 0xeef3f7);
    labBench.position.set(0.2, 0, -0.2);
    st3.add(labBench);

    // Instrumen Hematology & Chemistry Analyzer (halus & detail)
    const analyzerGroup = new THREE.Group();
    analyzerGroup.position.set(1.15, 0.82, -0.4);
    const analyzerBody = new THREE.Mesh(
      new RoundedBoxGeometry(1.18, 0.92, 0.82, 5, 0.07),
      whiteConcreteMat
    );
    analyzerBody.position.y = 0.46;
    analyzerBody.castShadow = true;
    analyzerGroup.add(analyzerBody);

    const analyzerWindow = new THREE.Mesh(
      new RoundedBoxGeometry(0.52, 0.44, 0.05, 3, 0.02),
      glassMat
    );
    analyzerWindow.position.set(-0.24, 0.48, 0.41);
    analyzerGroup.add(analyzerWindow);

    const analyzerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.28),
      new THREE.MeshStandardMaterial({
        map: textures.analyzer,
        emissive: 0xffffff,
        emissiveMap: textures.analyzer,
        emissiveIntensity: 0.65,
      })
    );
    analyzerScreen.position.set(0.28, 0.56, 0.415);
    analyzerGroup.add(analyzerScreen);

    const analyzerStatusLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.8,
      })
    );
    analyzerStatusLed.position.set(0.46, 0.82, 0.41);
    analyzerGroup.add(analyzerStatusLed);
    st3.add(analyzerGroup);

    // Centrifuge meja dengan rotor berputar di dalamnya
    const centrifuge = new THREE.Group();
    centrifuge.position.set(-1.05, 0.82, -0.35);
    const centBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.34, 0.64, 4, 0.06),
      whiteConcreteMat
    );
    centBase.position.y = 0.17;
    centBase.castShadow = true;
    const centLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 0.08, 28),
      glassMat
    );
    centLid.position.y = 0.38;
    const centrifugeRotor = new THREE.Group();
    centrifugeRotor.position.y = 0.34;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const slot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.06, 12),
        tealMat
      );
      slot.position.set(Math.cos(angle) * 0.14, 0, Math.sin(angle) * 0.14);
      centrifugeRotor.add(slot);
    }
    centrifuge.add(centBase, centLid, centrifugeRotor);
    st3.add(centrifuge);

    // Rak tabung vacutainer kaca dengan tutup ungu & merah + cairan darah
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0.05, 0.82, 0.16);
    const rackBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.76, 0.08, 0.26, 2, 0.015),
      steelMat
    );
    rackBase.position.y = 0.04;
    rackGroup.add(rackBase);

    const bloodMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.2,
    });
    const capPurple = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      roughness: 0.35,
    });
    const capRed = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
    });

    for (let i = 0; i < 8; i++) {
      const tx = -0.3 + i * 0.086;
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.24, 16),
        glassMat
      );
      tube.position.set(tx, 0.17, 0);
      const blood = new THREE.Mesh(
        new THREE.CylinderGeometry(0.019, 0.019, 0.13, 14),
        bloodMat
      );
      blood.position.set(tx, 0.12, 0);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.027, 0.027, 0.045, 16),
        i < 4 ? capPurple : capRed
      );
      cap.position.set(tx, 0.3, 0);
      rackGroup.add(tube, blood, cap);
    }
    st3.add(rackGroup);

    // Garis laser pemindai barcode halus
    const scanBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.014),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    scanBeam.position.set(0.08, 1.09, 0.18);
    scanBeam.rotation.x = Math.PI / 2;
    st3.add(scanBeam);

    // Figur Analis Lab (ATLM) bersarung tangan teal memegang barcode scanner
    const analystFig = buildStylizedClinician({
      coatColor: 0xffffff,
      accentColor: 0x334155,
      gloveColor: 0x0f9b8e,
      seated: false,
      holdingScanner: true,
    });
    analystFig.position.set(-0.08, 0, -0.78);
    analystFig.rotation.y = 0.08;
    st3.add(analystFig);

    // Monitor LIS Lab di belakang kanan
    const labMonitor = buildMedicalMonitor(textures.analyzer, 1.05, 0.62);
    labMonitor.position.set(-0.95, 0.82, -1.65);
    labMonitor.rotation.y = 0.25;
    st3.add(labMonitor);
    scene.add(st3);

    // =========================================================================
    // STASIUN 4: DOKTER SPESIALIS PATOLOGI — MIKROSKOPI PA & H&E (x: 15.0, z: -22.0)
    // =========================================================================
    const st4 = new THREE.Group();
    st4.position.set(15.0, 0, -22.0);
    st4.add(buildStationPlinth(3.3, 2.8, true));

    const patDesk = buildClinicalDesk(2.8, 1.2, 0xf8fafc);
    patDesk.position.set(0.25, 0, -0.15);
    st4.add(patDesk);

    // Mikroskop binokular patologi anatomi berpresisi tinggi (diperbesar sedikit sebagai centerpiece)
    const microscope = new THREE.Group();
    microscope.position.set(0.15, 0.82, 0.08);
    microscope.scale.setScalar(1.38);

    const mBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.48, 0.09, 0.58, 4, 0.025),
      whiteConcreteMat
    );
    mBase.position.y = 0.045;
    mBase.castShadow = true;

    // Lampu kondensor bawah hangat yang menyorot preparat H&E
    const condenserGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 0.04, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfff7d6,
        emissive: 0xfde68a,
        emissiveIntensity: 2.2,
      })
    );
    condenserGlow.position.set(0, 0.1, 0.08);

    const mArm = new THREE.Mesh(
      new RoundedBoxGeometry(0.14, 0.56, 0.14, 4, 0.03),
      whiteConcreteMat
    );
    mArm.position.set(0, 0.36, -0.17);
    mArm.rotation.x = 0.18;
    mArm.castShadow = true;

    const mAccent = new THREE.Mesh(
      new RoundedBoxGeometry(0.15, 0.18, 0.06, 2, 0.015),
      tealMat
    );
    mAccent.position.set(0, 0.44, -0.23);

    // Meja preparat hitam mekanis
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.45,
    });
    const mStage = new THREE.Mesh(
      new RoundedBoxGeometry(0.36, 0.03, 0.32, 2, 0.008),
      stageMat
    );
    mStage.position.set(0, 0.31, 0.07);

    // Kaca preparat biopsi berpewarnaan H&E pink-ungu
    const slideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.012, 0.09),
      glassMat
    );
    slideGlass.position.set(0, 0.332, 0.08);
    const heStain = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.014, 0.055),
      new THREE.MeshStandardMaterial({
        color: 0xdb2777,
        emissive: 0xf472b6,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      })
    );
    heStain.position.set(0, 0.334, 0.08);

    // Turret lensa objektif logam mengilap
    const nosepiece = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 0.06, 24),
      stageMat
    );
    nosepiece.position.set(0, 0.52, 0.06);

    [-0.045, 0, 0.045].forEach((ox, idx) => {
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.016, idx === 1 ? 0.11 : 0.085, 16),
        steelMat
      );
      lens.position.set(ox, idx === 1 ? 0.445 : 0.46, 0.08);
      lens.rotation.z = -ox * 2.5;
      microscope.add(lens);
    });

    // Kepala prisma & dua lensa okuler binokular
    const headBlock = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, 0.14, 0.24, 3, 0.025),
      whiteConcreteMat
    );
    headBlock.position.set(0, 0.62, -0.02);

    [-0.048, 0.048].forEach((ex) => {
      const eyeTube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.024, 0.18, 18),
        stageMat
      );
      eyeTube.position.set(ex, 0.72, 0.08);
      eyeTube.rotation.x = 0.68;
      microscope.add(eyeTube);
    });

    microscope.add(
      mBase,
      condenserGlow,
      mArm,
      mAccent,
      mStage,
      slideGlass,
      heStain,
      nosepiece,
      headBlock
    );
    st4.add(microscope);

    // Cahaya lembut di sekitar meja mikroskop
    const scopeLight = new THREE.PointLight(0xfde68a, 1.4, 3.2, 2);
    scopeLight.position.set(0.15, 1.25, 0.2);
    st4.add(scopeLight);

    // Baki aluminium berisi 4 preparat kaca H&E tambahan
    const tray = new THREE.Mesh(
      new RoundedBoxGeometry(0.44, 0.03, 0.62, 3, 0.01),
      steelMat
    );
    tray.position.set(1.02, 0.835, 0.18);
    st4.add(tray);

    for (let i = 0; i < 4; i++) {
      const sGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.012, 0.1),
        glassMat
      );
      sGlass.position.set(1.02, 0.858, -0.04 + i * 0.14);
      const sSpot = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.014, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xc026d3, roughness: 0.3 })
      );
      sSpot.position.set(1.02, 0.86, -0.04 + i * 0.14);
      st4.add(sGlass, sSpot);
    }

    // Monitor Patologi Digital (Sinoptik CAP + Foto H&E)
    const patMonitor = buildMedicalMonitor(textures.patolog, 1.22, 0.74);
    patMonitor.position.set(1.05, 0.82, -0.5);
    patMonitor.rotation.y = -0.32;
    st4.add(patMonitor);

    // Figur Dokter Spesialis Patologi
    const patologFig = buildStylizedClinician({
      coatColor: 0xffffff,
      accentColor: 0x0f172a,
      seated: false,
    });
    patologFig.position.set(-0.62, 0, -0.68);
    patologFig.rotation.y = 0.48;
    st4.add(patologFig);
    scene.add(st4);

    // =========================================================================
    // STASIUN 5: IT RS & INTEROPERABILITAS SATUSEHAT (x: 2.5, z: -24.0)
    // =========================================================================
    const st5 = new THREE.Group();
    st5.position.set(2.5, 0, -24.0);
    st5.add(buildStationPlinth(3.6, 3.0, true));

    // Rak server kaca buram arsitektural (bukan gelap cyberpunk)
    const serverBars: THREE.Mesh[] = [];
    [-1.1, 0, 1.1].forEach((sx, idx) => {
      const rack = new THREE.Mesh(
        new RoundedBoxGeometry(0.76, 1.85, 0.62, 4, 0.05),
        glassMat
      );
      rack.position.set(sx, 0.92, -0.95);
      rack.castShadow = true;
      st5.add(rack);

      // Lapisan modul server internal & bar LED teal lembut
      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(
          new RoundedBoxGeometry(0.62, 0.16, 0.48, 2, 0.02),
          steelMat
        );
        blade.position.set(sx, 0.34 + b * 0.3, -0.95);
        st5.add(blade);

        const led = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.026, 0.02),
          new THREE.MeshStandardMaterial({
            color: 0x2dd4bf,
            emissive: 0x0f9b8e,
            emissiveIntensity: 1.4,
          })
        );
        led.position.set(sx, 0.34 + b * 0.3, -0.7);
        st5.add(led);
        if (b === idx + 1) serverBars.push(led);
      }
    });

    // Prisma Awan Kaca Kristal (SATUSEHAT Cloud) melayang di atas rak server
    const cloudHub = new THREE.Group();
    cloudHub.position.set(0, 2.75, -0.95);
    const cloudMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9f7f4,
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.78,
      transparent: true,
      opacity: 0.88,
      ior: 1.42,
      thickness: 0.8,
      clearcoat: 1.0,
    });
    const cloudNodes: Array<[number, number, number, number]> = [
      [0, 0.14, 0, 0.52],
      [-0.46, -0.02, 0.04, 0.36],
      [0.46, -0.04, -0.04, 0.38],
      [-0.22, 0.3, -0.1, 0.32],
      [0.24, 0.28, 0.12, 0.3],
    ];
    cloudNodes.forEach(([cx, cy, cz, r]) => {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), cloudMat);
      puff.position.set(cx, cy, cz);
      cloudHub.add(puff);
    });
    // Cincin orbit optik tipis di sekitar awan FHIR
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.018, 12, 64),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.2,
      })
    );
    orbitRing.rotation.x = Math.PI / 2.2;
    cloudHub.add(orbitRing);
    st5.add(cloudHub);

    // Filamen optik menghubungkan 3 server ke awan SATUSEHAT
    [-1.1, 0, 1.1].forEach((sx) => {
      const fCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 1.84, -0.95),
        new THREE.Vector3(sx * 0.55, 2.22, -0.95),
        new THREE.Vector3(sx * 0.18, 2.55, -0.95),
      ]);
      const filament = new THREE.Mesh(
        new THREE.TubeGeometry(fCurve, 20, 0.022, 8, false),
        new THREE.MeshStandardMaterial({
          color: 0x14b8a6,
          emissive: 0x0f9b8e,
          emissiveIntensity: 1.1,
        })
      );
      st5.add(filament);
    });

    // Meja monitoring IT RS + layar FHIR R4 201 Created
    const itDesk = buildClinicalDesk(2.1, 0.9, 0xffffff);
    itDesk.position.set(0.25, 0, 0.85);
    st5.add(itDesk);

    const fhirMonitor = buildMedicalMonitor(textures.fhir, 1.26, 0.76);
    fhirMonitor.position.set(0.45, 0.82, 0.72);
    fhirMonitor.rotation.y = -0.2;
    st5.add(fhirMonitor);

    const itFig = buildStylizedClinician({
      coatColor: 0x1e293b,
      accentColor: 0x0f6e67,
      seated: false,
    });
    itFig.position.set(-0.62, 0, 0.62);
    itFig.rotation.y = 0.52;
    st5.add(itFig);
    scene.add(st5);

    // =========================================================================
    // STASIUN 6: KEMBALI KE DOKTER PENGIRIM — KEPUTUSAN TERAPI (x: -8.5, z: -13.5)
    // =========================================================================
    const st6 = new THREE.Group();
    st6.position.set(-8.5, 0, -13.5);
    st6.add(buildStationPlinth(3.3, 2.8, true));

    // Panel kayu ek hangat sebagai latar konsultasi ramah pasien
    for (let i = 0; i < 12; i++) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 2.35, 0.06),
        oakMat
      );
      slat.position.set(-1.3 + i * 0.24, 1.2, -2.42);
      st6.add(slat);
    }

    const careDesk = buildClinicalDesk(2.4, 1.05, 0xfdfbf7);
    careDesk.position.set(0.25, 0, -0.15);
    st6.add(careDesk);

    // Layar laporan final terverifikasi + centang hijau-teal
    const finalMonitor = buildMedicalMonitor(textures.report, 1.32, 0.8);
    finalMonitor.position.set(0.42, 0.82, -0.35);
    finalMonitor.rotation.y = -0.18;
    st6.add(finalMonitor);

    // Tanaman hias pot keramik di sudut meja/ruang
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.36, 20),
      whiteConcreteMat
    );
    pot.position.set(1.95, 0.18, -0.8);
    const plant = buildArchitecturalTree(0.62);
    plant.position.set(1.95, 0.22, -0.8);
    st6.add(pot, plant);

    // Dokter pengirim menyambut hasil final
    const finalDoctor = buildStylizedClinician({
      coatColor: 0xffffff,
      accentColor: 0x0f6e67,
      seated: false,
    });
    finalDoctor.position.set(-0.62, 0, -0.68);
    finalDoctor.rotation.y = 0.42;
    st6.add(finalDoctor);
    scene.add(st6);

    // =========================================================================
    // JALUR DATA OPTIK 3D YANG MENGHUBUNGKAN SELURUH 6 STASIUN (ESTAFET NYATA)
    // =========================================================================
    const loopCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0.04, 2.2), // St 1 Admin
        new THREE.Vector3(6.2, 0.04, 1.2),
        new THREE.Vector3(11.5, 0.04, -2.0), // St 2 Dokter CPOE
        new THREE.Vector3(17.5, 0.04, -5.2),
        new THREE.Vector3(20.5, 0.04, -10.5), // St 3 Analis Lab
        new THREE.Vector3(19.5, 0.04, -17.0),
        new THREE.Vector3(15.0, 0.04, -22.0), // St 4 Patolog Mikroskop
        new THREE.Vector3(8.8, 0.04, -24.5),
        new THREE.Vector3(2.5, 0.04, -24.0), // St 5 IT RS SATUSEHAT
        new THREE.Vector3(-4.2, 0.04, -20.5),
        new THREE.Vector3(-8.5, 0.04, -13.5), // St 6 Kembali ke Dokter
        new THREE.Vector3(-5.8, 0.04, -5.5),
      ],
      true
    );

    const conduitMesh = new THREE.Mesh(
      new THREE.TubeGeometry(loopCurve, 180, 0.065, 10, true),
      new THREE.MeshStandardMaterial({
        color: 0x0f6e67,
        emissive: 0x0d9488,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      })
    );
    scene.add(conduitMesh);

    // 26 paket data FHIR bercahaya yang mengalir kontinu menyusuri seluruh siklus 6 stasiun
    const packetGeo = new THREE.SphereGeometry(0.11, 14, 12);
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x14b8a6,
      emissiveIntensity: 2.0,
      roughness: 0.15,
    });
    const packets: THREE.Mesh[] = [];
    const packetCount = 26;
    for (let i = 0; i < packetCount; i++) {
      const p = new THREE.Mesh(packetGeo, packetMat);
      scene.add(p);
      packets.push(p);
    }

    // =========================================================================
    // REL KAMERA 3D CATMULL-ROM HALUS (6 TITIK FOKUS DI KANAN-TENGAH LAYAR)
    // =========================================================================
    // Posisi lookAt digeser sedikit ke kiri objek agar subjek 3D utama tampil di kanan-tengah
    // dan ruang kosong kiri layar selalu lapang untuk teks storytelling!
    const cameraPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.2, 5.2, 13.8), // Bab 1: Gedung RS & Admin (establishing)
      new THREE.Vector3(8.6, 2.75, 4.1), // Bab 2: Zoom masuk ke Dokter Pengirim CPOE
      new THREE.Vector3(17.4, 2.6, -4.6), // Bab 3: Meluncur ke Analis Lab & Analyzer
      new THREE.Vector3(12.2, 2.25, -17.4), // Bab 4: Macro push-in ke Mikroskop Patolog H&E
      new THREE.Vector3(-0.8, 3.0, -17.4), // Bab 5: Paviliun IT RS & Awan FHIR SATUSEHAT
      new THREE.Vector3(-11.4, 2.55, -7.8), // Bab 6: Kembali ke Dokter Pengirim (siklus tuntas)
    ]);

    const lookAtPath = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.1, 1.85, 0.2), // Bab 1
      new THREE.Vector3(10.6, 1.25, -2.0), // Bab 2
      new THREE.Vector3(19.6, 1.2, -10.5), // Bab 3
      new THREE.Vector3(14.3, 1.22, -21.9), // Bab 4
      new THREE.Vector3(1.6, 1.65, -24.1), // Bab 5
      new THREE.Vector3(-9.3, 1.25, -13.6), // Bab 6
    ]);

    const currentCamPos = new THREE.Vector3();
    const targetCamPos = new THREE.Vector3();
    const currentLookAt = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();

    // Posisikan awal tanpa lonjakan
    cameraPath.getPoint(0, currentCamPos);
    lookAtPath.getPoint(0, currentLookAt);
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);

    let smoothedProgress = clamp(progressRef.current, 0, 1);

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      pointerRef.current.x = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      pointerRef.current.y = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      const desired = clamp(progressRef.current, 0, 1);
      smoothedProgress += (desired - smoothedProgress) * (prefersReducedMotion ? 1 : 0.085);

      // Kurva jeda per-stasiun (station-dwell):
      // Kamera menetap dengan dolly halus saat narasi bab dibaca (0..0.72),
      // lalu meluncur mulus mengikuti jalur data 3D ke stasiun berikutnya (0.72..1.00).
      const totalStations = 6;
      const chapterFloat = smoothedProgress * totalStations;
      const stationIdx = Math.min(Math.floor(chapterFloat), totalStations - 1);
      const localP = chapterFloat - stationIdx;
      const transition = clamp((localP - 0.72) / 0.28, 0, 1);
      const easedTransition = transition * transition * (3 - 2 * transition);
      const curveT = clamp(
        (stationIdx + (stationIdx < totalStations - 1 ? easedTransition : 0)) /
          (totalStations - 1),
        0,
        1
      );

      cameraPath.getPoint(curveT, targetCamPos);
      lookAtPath.getPoint(curveT, targetLookAt);

      // Micro-zoom sangat halus selama menetap di dalam stasiun agar terasa hidup
      if (!prefersReducedMotion) {
        const dwellZoom = clamp(localP / 0.72, 0, 1) * 0.42;
        const dirToLook = targetLookAt.clone().sub(targetCamPos).normalize();
        targetCamPos.addScaledVector(dirToLook, dwellZoom);
      }

      // Paralaks kursor sangat lembut agar kedalaman 3D terasa hidup
      const px = prefersReducedMotion ? 0 : pointerRef.current.x * 0.32;
      const py = prefersReducedMotion ? 0 : -pointerRef.current.y * 0.18;
      targetCamPos.x += px;
      targetCamPos.y += py;

      currentCamPos.lerp(targetCamPos, prefersReducedMotion ? 1 : 0.12);
      currentLookAt.lerp(targetLookAt, prefersReducedMotion ? 1 : 0.12);
      camera.position.copy(currentCamPos);
      camera.lookAt(currentLookAt);

      if (!prefersReducedMotion) {
        // Animasi mikro hidup di dalam dunia RS 3D
        centrifugeRotor.rotation.y = elapsed * 5.2;
        cloudHub.position.y = 2.75 + Math.sin(elapsed * 1.4) * 0.09;
        cloudHub.rotation.y = elapsed * 0.28;
        orbitRing.rotation.z = elapsed * 0.55;

        // Denyut lembut LED analyzer & server
        const pulse = 1.2 + Math.sin(elapsed * 3.4) * 0.65;
        (analyzerStatusLed.material as THREE.MeshStandardMaterial).emissiveIntensity =
          pulse;
        serverBars.forEach((bar, idx) => {
          (bar.material as THREE.MeshStandardMaterial).emissiveIntensity =
            1.1 + Math.sin(elapsed * 2.8 + idx * 1.4) * 0.7;
        });

        // Paket data optik bergerak kontinu sepanjang jalur 6 stasiun
        for (let i = 0; i < packetCount; i++) {
          const u = (i / packetCount + elapsed * 0.032) % 1;
          loopCurve.getPointAt(u, packets[i].position);
          packets[i].position.y += 0.05;
        }
      } else {
        for (let i = 0; i < packetCount; i++) {
          loopCurve.getPointAt(i / packetCount, packets[i].position);
          packets[i].position.y += 0.05;
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);

      // Bersihkan seluruh memori WebGL agar tidak bocor saat navigasi
      Object.values(textures).forEach((t) => t.dispose());
      envTarget.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#eaf1f5] text-sm text-[var(--text-muted)]">
        Pratinjau 3D WebGL tidak tersedia di perangkat ini. Anda tetap dapat melanjutkan ke Workspace di bawah.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eaf1f5]">
      <div ref={containerRef} className="h-full w-full" aria-hidden="true" />

      {/* Gradasi alabaster tipis HANYA di tepi kiri (desktop) & bawah (mobile)
          agar teks editorial tetap kontras tinggi tanpa kotak tebal yang menutupi 3D */}
      <div
        className="pointer-events-none absolute inset-0 z-20 hidden md:block"
        style={{
          background:
            'linear-gradient(96deg, rgba(240, 245, 249, 0.90) 0%, rgba(240, 245, 249, 0.72) 26%, rgba(240, 245, 249, 0.14) 45%, rgba(240, 245, 249, 0) 60%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 z-20 md:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(240, 245, 249, 0) 0%, rgba(240, 245, 249, 0.08) 42%, rgba(240, 245, 249, 0.84) 68%, rgba(240, 245, 249, 0.95) 100%)',
        }}
      />
    </div>
  );
}
