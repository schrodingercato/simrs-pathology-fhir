'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

interface HospitalStoryCanvasProps {
  /** Ref kemajuan scroll (0..1) yang dibaca langsung di loop WebGL tanpa memicu re-render React */
  progressRef: React.MutableRefObject<number>;
}

interface StationCameraPose {
  widePos: THREE.Vector3;
  wideLook: THREE.Vector3;
  closePos: THREE.Vector3;
  closeLook: THREE.Vector3;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function smoothstep(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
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
    const isDark = variant === 'analyzer' || variant === 'fhir';
    ctx.fillStyle = isDark ? '#0B1622' : '#F8FAFC';
    ctx.fillRect(0, 0, 512, 320);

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
      ctx.fillStyle = '#FCE7F3';
      ctx.fillRect(22, 66, 210, 182);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(22, 66, 210, 182);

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

/** Karakter figur klinis minimalis bergaya maket arsitektural (ringan & halus) */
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

  if (!options.seated) {
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.56, 6, 12);
    const leftLeg = new THREE.Mesh(legGeo, accentMat);
    leftLeg.position.set(-0.11, 0.38, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, accentMat);
    rightLeg.position.set(0.11, 0.38, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);
  } else {
    const thighGeo = new THREE.CapsuleGeometry(0.085, 0.36, 6, 12);
    [-0.11, 0.11].forEach((x) => {
      const thigh = new THREE.Mesh(thighGeo, accentMat);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(x, 0.52, 0.18);
      thigh.castShadow = true;
      group.add(thigh);
    });
  }

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.21, 0.46, 8, 16),
    coatMat
  );
  torso.scale.set(1.06, 1, 0.72);
  torso.position.set(0, 1.06 + yOffset, 0);
  torso.castShadow = true;
  group.add(torso);

  const badge = new THREE.Mesh(
    new RoundedBoxGeometry(0.08, 0.11, 0.015, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x0f6e67, roughness: 0.3 })
  );
  badge.position.set(0.1, 1.15 + yOffset, 0.155);
  group.add(badge);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 0.12, 12),
    skinMat
  );
  neck.position.set(0, 1.44 + yOffset, 0);
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 16), skinMat);
  head.position.set(0, 1.61 + yOffset, 0.01);
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 1.63 + yOffset, -0.015);
  hair.rotation.x = -0.18;
  group.add(hair);

  const armGeo = new THREE.CapsuleGeometry(0.062, 0.38, 6, 12);
  const leftArm = new THREE.Mesh(armGeo, coatMat);
  leftArm.position.set(-0.25, 1.04 + yOffset, 0.16);
  leftArm.rotation.set(-0.92, 0, 0.18);
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, coatMat);
  rightArm.position.set(0.25, 1.04 + yOffset, 0.18);
  rightArm.rotation.set(-1.02, 0, -0.16);
  rightArm.castShadow = true;
  group.add(leftArm, rightArm);

  const handGeo = new THREE.SphereGeometry(0.056, 12, 10);
  const leftHand = new THREE.Mesh(handGeo, handMat);
  leftHand.position.set(-0.18, 0.92 + yOffset, 0.36);
  const rightHand = new THREE.Mesh(handGeo, handMat);
  rightHand.position.set(0.19, 0.91 + yOffset, 0.38);
  group.add(leftHand, rightHand);

  if (options.holdingScanner) {
    const scanner = new THREE.Mesh(
      new RoundedBoxGeometry(0.06, 0.11, 0.14, 2, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 })
    );
    scanner.position.set(0.19, 0.93 + yOffset, 0.45);
    scanner.rotation.x = 0.25;
    group.add(scanner);
  }

  return group;
}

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
    new RoundedBoxGeometry(width, 0.08, depth, 3, 0.02),
    topMat
  );
  tabletop.position.y = 0.78;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  desk.add(tabletop);

  const legGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.76, 12);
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
    new RoundedBoxGeometry(0.36, 0.025, 0.24, 2, 0.01),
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
    new RoundedBoxGeometry(width + 0.05, height + 0.05, 0.045, 3, 0.016),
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

function buildArchitecturalTree(scale = 1): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, 1.3, 10),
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
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), leafMat);
    sphere.position.set(x, y, z);
    sphere.castShadow = true;
    tree.add(sphere);
  });

  tree.scale.setScalar(scale);
  return tree;
}

/** Alas ruang diorama arsitektural — kaca reflektif cepat TANPA transmission pass */
function buildStationPlinth(
  radiusX: number,
  radiusZ: number,
  glassWallMat: THREE.Material,
  wallBack = true
): THREE.Group {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(
    new RoundedBoxGeometry(radiusX * 2, 0.18, radiusZ * 2, 3, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.05,
    })
  );
  plinth.position.y = -0.09;
  plinth.receiveShadow = true;
  g.add(plinth);

  const trim = new THREE.Mesh(
    new RoundedBoxGeometry(radiusX * 2 + 0.06, 0.04, radiusZ * 2 + 0.06, 2, 0.02),
    new THREE.MeshStandardMaterial({
      color: 0x0f6e67,
      roughness: 0.35,
      metalness: 0.2,
    })
  );
  trim.position.y = -0.14;
  g.add(trim);

  if (wallBack) {
    const glassWall = new THREE.Mesh(
      new RoundedBoxGeometry(radiusX * 1.9, 2.7, 0.07, 2, 0.02),
      glassWallMat
    );
    glassWall.position.set(0, 1.35, -radiusZ + 0.15);
    g.add(glassWall);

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

export function HospitalStoryCanvas({ progressRef }: HospitalStoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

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

    // Batasi pixelRatio <= 1.5 agar tajam di layar HiDPI namun sangat ringan di GPU laptop
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Bayangan dibake 1 kali (seluruh objek pencetak bayangan bersifat statis) -> hemat 100% beban shadow per frame!
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeaf1f5);
    scene.fog = new THREE.Fog(0xeaf1f5, 24, 58);

    // Studio PBR IBL (RoomEnvironment) untuk pantulan kaca & logam halus
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.78;

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      110
    );

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc9d7e3, 0.92);
    hemiLight.position.set(0, 24, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff9f0, 2.2);
    sunLight.position.set(16, 26, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 72;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 26;
    sunLight.shadow.camera.bottom = -26;
    sunLight.shadow.bias = -0.0006;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0xd9f2ef, 0.72);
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
    // Kaca arsitektural PBR cepat (tanpa transmission pass -> 60fps mulus di GPU laptop!)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfe9e4,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const glassWallMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9f1ee,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // =========================================================================
    // STASIUN 1: ADMIN SIMRS & GEDUNG RUMAH SAKIT MODERN (x: 0, z: 0)
    // =========================================================================
    const st1 = new THREE.Group();
    st1.position.set(0, 0, 0);
    st1.add(buildStationPlinth(5.2, 4.2, glassWallMat, false));

    const leftWing = new THREE.Mesh(
      new RoundedBoxGeometry(3.1, 3.3, 3.2, 3, 0.08),
      whiteConcreteMat
    );
    leftWing.position.set(-2.3, 1.65, -0.4);
    leftWing.castShadow = true;
    leftWing.receiveShadow = true;
    st1.add(leftWing);

    const rightWing = new THREE.Mesh(
      new RoundedBoxGeometry(3.1, 2.7, 3.0, 3, 0.08),
      whiteConcreteMat
    );
    rightWing.position.set(2.3, 1.35, -0.5);
    rightWing.castShadow = true;
    rightWing.receiveShadow = true;
    st1.add(rightWing);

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

    const atriumGlass = new THREE.Mesh(
      new RoundedBoxGeometry(2.3, 3.65, 2.7, 2, 0.06),
      glassMat
    );
    atriumGlass.position.set(0, 1.82, 0.05);
    st1.add(atriumGlass);

    const atriumRoof = new THREE.Mesh(
      new RoundedBoxGeometry(2.55, 0.14, 2.95, 2, 0.04),
      tealMat
    );
    atriumRoof.position.set(0, 3.68, 0.05);
    atriumRoof.castShadow = true;
    st1.add(atriumRoof);

    const canopy = new THREE.Mesh(
      new RoundedBoxGeometry(3.2, 0.16, 1.7, 2, 0.04),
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
        new THREE.CylinderGeometry(0.09, 0.09, 1.24, 12),
        steelMat
      );
      pillar.position.set(px, 0.62, 2.45);
      pillar.castShadow = true;
      st1.add(pillar);
    });

    const adminDesk = buildClinicalDesk(1.7, 0.72, 0xffffff);
    adminDesk.position.set(0, 0, 0.55);
    st1.add(adminDesk);

    const adminMonitor = buildMedicalMonitor(textures.admin, 0.88, 0.54);
    adminMonitor.position.set(0.15, 0.82, 0.55);
    adminMonitor.rotation.y = -0.18;
    st1.add(adminMonitor);

    const adminStaff = buildStylizedClinician({
      coatColor: 0x0f6e67,
      accentColor: 0x334155,
      seated: false,
    });
    adminStaff.position.set(-0.4, 0, 0.02);
    st1.add(adminStaff);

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
    st2.add(buildStationPlinth(3.2, 2.7, glassWallMat, true));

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

    const tabletStand = new THREE.Mesh(
      new RoundedBoxGeometry(0.42, 0.3, 0.03, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 })
    );
    tabletStand.position.set(1.3, 0.96, -0.1);
    tabletStand.rotation.set(-0.35, -0.45, 0);
    st2.add(tabletStand);

    const stethCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 0.84, 0.08),
      new THREE.Vector3(-0.1, 0.85, 0.22),
      new THREE.Vector3(0.18, 0.84, 0.14),
      new THREE.Vector3(0.28, 0.84, -0.02),
    ]);
    const stethTube = new THREE.Mesh(
      new THREE.TubeGeometry(stethCurve, 18, 0.016, 6, false),
      tealMat
    );
    const stethBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.024, 14),
      steelMat
    );
    stethBell.position.set(0.28, 0.84, -0.02);
    st2.add(stethTube, stethBell);

    const chairSeat = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, 0.09, 0.56, 2, 0.03),
      tealMat
    );
    chairSeat.position.set(-0.3, 0.48, -1.05);
    const chairBack = new THREE.Mesh(
      new RoundedBoxGeometry(0.58, 0.72, 0.09, 2, 0.03),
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
    st3.add(buildStationPlinth(3.6, 3.0, glassWallMat, true));

    const labBench = buildClinicalDesk(3.4, 1.25, 0xeef3f7);
    labBench.position.set(0.2, 0, -0.2);
    st3.add(labBench);

    const analyzerGroup = new THREE.Group();
    analyzerGroup.position.set(1.15, 0.82, -0.4);
    const analyzerBody = new THREE.Mesh(
      new RoundedBoxGeometry(1.18, 0.92, 0.82, 3, 0.07),
      whiteConcreteMat
    );
    analyzerBody.position.y = 0.46;
    analyzerBody.castShadow = true;
    analyzerGroup.add(analyzerBody);

    const analyzerWindow = new THREE.Mesh(
      new RoundedBoxGeometry(0.52, 0.44, 0.05, 2, 0.02),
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
      new THREE.SphereGeometry(0.032, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.8,
      })
    );
    analyzerStatusLed.position.set(0.46, 0.82, 0.41);
    analyzerGroup.add(analyzerStatusLed);
    st3.add(analyzerGroup);

    const centrifuge = new THREE.Group();
    centrifuge.position.set(-1.05, 0.82, -0.35);
    const centBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.34, 0.64, 3, 0.06),
      whiteConcreteMat
    );
    centBase.position.y = 0.17;
    centBase.castShadow = true;
    const centLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 0.08, 20),
      glassMat
    );
    centLid.position.y = 0.38;
    const centrifugeRotor = new THREE.Group();
    centrifugeRotor.position.y = 0.34;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const slot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10),
        tealMat
      );
      slot.position.set(Math.cos(angle) * 0.14, 0, Math.sin(angle) * 0.14);
      centrifugeRotor.add(slot);
    }
    centrifuge.add(centBase, centLid, centrifugeRotor);
    st3.add(centrifuge);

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
    const tubeGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.24, 12);
    const bloodGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.13, 10);
    const capGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.045, 12);

    for (let i = 0; i < 8; i++) {
      const tx = -0.3 + i * 0.086;
      const tube = new THREE.Mesh(tubeGeo, glassMat);
      tube.position.set(tx, 0.17, 0);
      const blood = new THREE.Mesh(bloodGeo, bloodMat);
      blood.position.set(tx, 0.12, 0);
      const cap = new THREE.Mesh(capGeo, i < 4 ? capPurple : capRed);
      cap.position.set(tx, 0.3, 0);
      rackGroup.add(tube, blood, cap);
    }
    st3.add(rackGroup);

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
    st4.add(buildStationPlinth(3.3, 2.8, glassWallMat, true));

    const patDesk = buildClinicalDesk(2.8, 1.2, 0xf8fafc);
    patDesk.position.set(0.25, 0, -0.15);
    st4.add(patDesk);

    const microscope = new THREE.Group();
    microscope.position.set(0.15, 0.82, 0.08);
    microscope.scale.setScalar(1.38);

    const mBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.48, 0.09, 0.58, 3, 0.025),
      whiteConcreteMat
    );
    mBase.position.y = 0.045;
    mBase.castShadow = true;

    const condenserGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 0.04, 18),
      new THREE.MeshStandardMaterial({
        color: 0xfff7d6,
        emissive: 0xfde68a,
        emissiveIntensity: 2.2,
      })
    );
    condenserGlow.position.set(0, 0.1, 0.08);

    const mArm = new THREE.Mesh(
      new RoundedBoxGeometry(0.14, 0.56, 0.14, 3, 0.03),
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

    const nosepiece = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 0.06, 18),
      stageMat
    );
    nosepiece.position.set(0, 0.52, 0.06);

    [-0.045, 0, 0.045].forEach((ox, idx) => {
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.016, idx === 1 ? 0.11 : 0.085, 12),
        steelMat
      );
      lens.position.set(ox, idx === 1 ? 0.445 : 0.46, 0.08);
      lens.rotation.z = -ox * 2.5;
      microscope.add(lens);
    });

    const headBlock = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, 0.14, 0.24, 2, 0.025),
      whiteConcreteMat
    );
    headBlock.position.set(0, 0.62, -0.02);

    [-0.048, 0.048].forEach((ex) => {
      const eyeTube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.024, 0.18, 14),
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

    const scopeLight = new THREE.PointLight(0xfde68a, 1.4, 3.2, 2);
    scopeLight.position.set(0.15, 1.25, 0.2);
    st4.add(scopeLight);

    const tray = new THREE.Mesh(
      new RoundedBoxGeometry(0.44, 0.03, 0.62, 2, 0.01),
      steelMat
    );
    tray.position.set(1.02, 0.835, 0.18);
    st4.add(tray);

    const spotMat = new THREE.MeshStandardMaterial({ color: 0xc026d3, roughness: 0.3 });
    for (let i = 0; i < 4; i++) {
      const sGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.012, 0.1),
        glassMat
      );
      sGlass.position.set(1.02, 0.858, -0.04 + i * 0.14);
      const sSpot = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.014, 0.06),
        spotMat
      );
      sSpot.position.set(1.02, 0.86, -0.04 + i * 0.14);
      st4.add(sGlass, sSpot);
    }

    const patMonitor = buildMedicalMonitor(textures.patolog, 1.22, 0.74);
    patMonitor.position.set(1.05, 0.82, -0.5);
    patMonitor.rotation.y = -0.32;
    st4.add(patMonitor);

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
    st5.add(buildStationPlinth(3.6, 3.0, glassWallMat, true));

    const serverBars: THREE.Mesh[] = [];
    const rackGeo = new RoundedBoxGeometry(0.76, 1.85, 0.62, 3, 0.05);
    const bladeGeo = new RoundedBoxGeometry(0.62, 0.16, 0.48, 2, 0.02);
    const ledGeo = new THREE.BoxGeometry(0.32, 0.026, 0.02);

    [-1.1, 0, 1.1].forEach((sx, idx) => {
      const rack = new THREE.Mesh(rackGeo, glassMat);
      rack.position.set(sx, 0.92, -0.95);
      st5.add(rack);

      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(bladeGeo, steelMat);
        blade.position.set(sx, 0.34 + b * 0.3, -0.95);
        st5.add(blade);

        const led = new THREE.Mesh(
          ledGeo,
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

    // Prisma Awan Kaca Kristal (SATUSEHAT Cloud) — reflektif cepat tanpa transmission pass
    const cloudHub = new THREE.Group();
    cloudHub.position.set(0, 2.75, -0.95);
    const cloudMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff7f4,
      roughness: 0.1,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.82,
    });
    const cloudNodes: Array<[number, number, number, number]> = [
      [0, 0.14, 0, 0.52],
      [-0.46, -0.02, 0.04, 0.36],
      [0.46, -0.04, -0.04, 0.38],
      [-0.22, 0.3, -0.1, 0.32],
      [0.24, 0.28, 0.12, 0.3],
    ];
    cloudNodes.forEach(([cx, cy, cz, r]) => {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
      puff.position.set(cx, cy, cz);
      cloudHub.add(puff);
    });
    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.018, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.2,
      })
    );
    orbitRing.rotation.x = Math.PI / 2.2;
    cloudHub.add(orbitRing);
    st5.add(cloudHub);

    [-1.1, 0, 1.1].forEach((sx) => {
      const fCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 1.84, -0.95),
        new THREE.Vector3(sx * 0.55, 2.22, -0.95),
        new THREE.Vector3(sx * 0.18, 2.55, -0.95),
      ]);
      const filament = new THREE.Mesh(
        new THREE.TubeGeometry(fCurve, 16, 0.022, 6, false),
        new THREE.MeshStandardMaterial({
          color: 0x14b8a6,
          emissive: 0x0f9b8e,
          emissiveIntensity: 1.1,
        })
      );
      st5.add(filament);
    });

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
    st6.add(buildStationPlinth(3.3, 2.8, glassWallMat, true));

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

    const finalMonitor = buildMedicalMonitor(textures.report, 1.32, 0.8);
    finalMonitor.position.set(0.42, 0.82, -0.35);
    finalMonitor.rotation.y = -0.18;
    st6.add(finalMonitor);

    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.16, 0.36, 14),
      whiteConcreteMat
    );
    pot.position.set(1.95, 0.18, -0.8);
    const plant = buildArchitecturalTree(0.62);
    plant.position.set(1.95, 0.22, -0.8);
    st6.add(pot, plant);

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
    // JALUR DATA OPTIK 3D YANG MENGHUBUNGKAN SELURUH 6 STASIUN
    // =========================================================================
    const loopCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0.04, 2.2),
        new THREE.Vector3(6.2, 0.04, 1.2),
        new THREE.Vector3(11.5, 0.04, -2.0),
        new THREE.Vector3(17.5, 0.04, -5.2),
        new THREE.Vector3(20.5, 0.04, -10.5),
        new THREE.Vector3(19.5, 0.04, -17.0),
        new THREE.Vector3(15.0, 0.04, -22.0),
        new THREE.Vector3(8.8, 0.04, -24.5),
        new THREE.Vector3(2.5, 0.04, -24.0),
        new THREE.Vector3(-4.2, 0.04, -20.5),
        new THREE.Vector3(-8.5, 0.04, -13.5),
        new THREE.Vector3(-5.8, 0.04, -5.5),
      ],
      true
    );

    const conduitMesh = new THREE.Mesh(
      new THREE.TubeGeometry(loopCurve, 140, 0.065, 8, true),
      new THREE.MeshStandardMaterial({
        color: 0x0f6e67,
        emissive: 0x0d9488,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      })
    );
    scene.add(conduitMesh);

    // 22 paket data optik dengan InstancedMesh (hanya 1 draw call untuk semua 22 bola!)
    const packetCount = 22;
    const packetGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x14b8a6,
      emissiveIntensity: 2.0,
      roughness: 0.15,
    });
    const packetInstanced = new THREE.InstancedMesh(
      packetGeo,
      packetMat,
      packetCount
    );
    scene.add(packetInstanced);

    // Render bayangan statis tepat 1 kali sekarang
    renderer.shadowMap.needsUpdate = true;

    // =========================================================================
    // MEKANISME ZOOM & GLIDE KONTINU C1 (TANPA LONCATAN DI BATAS BAB)
    // Tiap bab: 0.00..0.64 zoom-in mulus (wide -> close) ke fokus ruangan,
    //           0.64..1.00 meluncur melengkung (arc) mulus ke `wide` bab berikutnya!
    // =========================================================================
    const stations: StationCameraPose[] = [
      {
        // Bab 1: Gedung RS -> Zoom-in ke Atrium & Meja Admin RM
        widePos: new THREE.Vector3(-5.8, 5.8, 15.2),
        wideLook: new THREE.Vector3(-0.9, 1.9, 0.0),
        closePos: new THREE.Vector3(-2.3, 2.35, 6.8),
        closeLook: new THREE.Vector3(-0.35, 1.25, 0.45),
      },
      {
        // Bab 2: Ruang Dokter Pengirim -> Zoom-in ke Layar CPOE LOINC & Stetoskop
        widePos: new THREE.Vector3(7.6, 3.6, 5.2),
        wideLook: new THREE.Vector3(10.6, 1.35, -2.0),
        closePos: new THREE.Vector3(9.6, 1.95, 1.55),
        closeLook: new THREE.Vector3(11.35, 1.25, -2.1),
      },
      {
        // Bab 3: Ruang Lab Patologi -> Zoom-in ke Analis, Barcode Vacutainer & Analyzer
        widePos: new THREE.Vector3(16.4, 3.5, -3.4),
        wideLook: new THREE.Vector3(19.6, 1.25, -10.5),
        closePos: new THREE.Vector3(18.8, 1.9, -7.1),
        closeLook: new THREE.Vector3(20.45, 1.18, -10.4),
      },
      {
        // Bab 4: Ruang Patologi Anatomi -> Macro Zoom-in ke Mikroskop & Preparat H&E
        widePos: new THREE.Vector3(11.2, 3.1, -15.8),
        wideLook: new THREE.Vector3(14.3, 1.25, -21.9),
        closePos: new THREE.Vector3(13.5, 1.78, -19.3),
        closeLook: new THREE.Vector3(15.05, 1.22, -21.9),
      },
      {
        // Bab 5: Paviliun IT RS -> Zoom-in ke Awan FHIR R4 & Layar 201 Created
        widePos: new THREE.Vector3(-1.8, 3.8, -16.4),
        wideLook: new THREE.Vector3(1.6, 1.7, -24.0),
        closePos: new THREE.Vector3(0.6, 2.2, -19.7),
        closeLook: new THREE.Vector3(2.3, 1.62, -23.85),
      },
      {
        // Bab 6: Kembali ke Dokter Pengirim -> Zoom-in ke Laporan Final & Grafik Tren
        widePos: new THREE.Vector3(-12.6, 3.4, -6.8),
        wideLook: new THREE.Vector3(-9.2, 1.3, -13.5),
        closePos: new THREE.Vector3(-10.1, 1.92, -10.1),
        closeLook: new THREE.Vector3(-8.45, 1.28, -13.6),
      },
    ];

    const currentCamPos = stations[0].widePos.clone();
    const targetCamPos = stations[0].widePos.clone();
    const currentLookAt = stations[0].wideLook.clone();
    const targetLookAt = stations[0].wideLook.clone();
    const dummyMatrix = new THREE.Matrix4();
    const tmpPacketPos = new THREE.Vector3();

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);

    const evaluateCameraTarget = (
      p: number,
      outPos: THREE.Vector3,
      outLook: THREE.Vector3
    ) => {
      const total = stations.length;
      const clampedP = clamp(p, 0, 0.9999);
      const scaled = clampedP * total;
      const idx = Math.min(Math.floor(scaled), total - 1);
      const local = scaled - idx;
      const st = stations[idx];

      // Bab terakhir: seluruh rentang 0..1 melakukan zoom-in halus lalu diam tenang di close-up
      if (idx === total - 1) {
        const z = smoothstep(local / 0.72);
        outPos.lerpVectors(st.widePos, st.closePos, z);
        outLook.lerpVectors(st.wideLook, st.closeLook, z);
        return;
      }

      if (local <= 0.64) {
        // Fase 1 (0..0.64): Zoom-in halus dari wide -> close di dalam ruangan aktif
        const z = smoothstep(local / 0.64);
        outPos.lerpVectors(st.widePos, st.closePos, z);
        outLook.lerpVectors(st.wideLook, st.closeLook, z);
      } else {
        // Fase 2 (0.64..1.00): Meluncur melengkung (arc) keluar ke posisi wide ruangan berikutnya
        // Karena berakhir tepat di next.widePos, tidak ada lonjakan saat masuk bab berikutnya!
        const next = stations[idx + 1];
        const g = smoothstep((local - 0.64) / 0.36);
        outPos.lerpVectors(st.closePos, next.widePos, g);
        // Angkat sedikit di puncak perpindahan agar kamera meluncur di atas jalur data, bebas nabrak dinding
        outPos.y += Math.sin(g * Math.PI) * 1.45;
        outLook.lerpVectors(st.closeLook, next.wideLook, g);
      }
    };

    const pointer = { x: 0, y: 0 };
    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      pointer.x = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      pointer.y = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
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

    // Hentikan loop render otomatis saat kanvas tidak terlihat di layar (misal saat mengisi form di bawah)
    let isVisible = true;
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    observer.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!isVisible || document.hidden) return;
      elapsed += dt;

      evaluateCameraTarget(progressRef.current, targetCamPos, targetLookAt);

      if (!prefersReducedMotion) {
        targetCamPos.x += pointer.x * 0.24;
        targetCamPos.y += -pointer.y * 0.14;
      }

      // Damping eksponensial frame-rate independent (responsif & bebas patah-patah di 60Hz/120Hz)
      const alpha = prefersReducedMotion ? 1 : 1 - Math.exp(-9.5 * dt);
      currentCamPos.lerp(targetCamPos, alpha);
      currentLookAt.lerp(targetLookAt, alpha);
      camera.position.copy(currentCamPos);
      camera.lookAt(currentLookAt);

      if (!prefersReducedMotion) {
        centrifugeRotor.rotation.y = elapsed * 4.8;
        cloudHub.position.y = 2.75 + Math.sin(elapsed * 1.4) * 0.08;
        cloudHub.rotation.y = elapsed * 0.26;
        orbitRing.rotation.z = elapsed * 0.5;

        const pulse = 1.2 + Math.sin(elapsed * 3.4) * 0.6;
        (analyzerStatusLed.material as THREE.MeshStandardMaterial).emissiveIntensity =
          pulse;
        serverBars.forEach((bar, idx) => {
          (bar.material as THREE.MeshStandardMaterial).emissiveIntensity =
            1.1 + Math.sin(elapsed * 2.8 + idx * 1.4) * 0.65;
        });

        for (let i = 0; i < packetCount; i++) {
          const u = (i / packetCount + elapsed * 0.03) % 1;
          loopCurve.getPointAt(u, tmpPacketPos);
          tmpPacketPos.y += 0.05;
          dummyMatrix.makeTranslation(
            tmpPacketPos.x,
            tmpPacketPos.y,
            tmpPacketPos.z
          );
          packetInstanced.setMatrixAt(i, dummyMatrix);
        }
        packetInstanced.instanceMatrix.needsUpdate = true;
      } else if (elapsed < 0.1) {
        for (let i = 0; i < packetCount; i++) {
          loopCurve.getPointAt(i / packetCount, tmpPacketPos);
          tmpPacketPos.y += 0.05;
          dummyMatrix.makeTranslation(
            tmpPacketPos.x,
            tmpPacketPos.y,
            tmpPacketPos.z
          );
          packetInstanced.setMatrixAt(i, dummyMatrix);
        }
        packetInstanced.instanceMatrix.needsUpdate = true;
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);

      Object.values(textures).forEach((t) => t.dispose());
      envTarget.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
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
  }, [progressRef]);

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

      {/* Gradasi alabaster tipis HANYA di tepi kiri (desktop) & bawah (mobile) */}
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
