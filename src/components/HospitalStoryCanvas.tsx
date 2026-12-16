'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface HospitalStoryCanvasProps {
  progress: number;
}

function createMonitorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 256, 160);

    // Header bar
    ctx.fillStyle = '#0F6E67';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('LIS ANALYZER // FHIR R4', 10, 17);

    // Subtle grid
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    for (let x = 16; x < 256; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
    for (let y = 40; y < 130; y += 22) {
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(248, y);
      ctx.stroke();
    }

    // Clinical curve
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(12, 108);
    ctx.lineTo(54, 106);
    ctx.lineTo(74, 58);
    ctx.lineTo(94, 118);
    ctx.lineTo(124, 92);
    ctx.lineTo(164, 96);
    ctx.lineTo(192, 46);
    ctx.lineTo(214, 104);
    ctx.lineTo(244, 102);
    ctx.stroke();

    // Footer values
    ctx.fillStyle = '#94A3B8';
    ctx.font = '11px monospace';
    ctx.fillText('LOINC 718-7  Hb 14.2 g/dL', 10, 148);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function HospitalStoryCanvas({ progress }: HospitalStoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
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
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Daylight Clinical Studio Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeaf0f4);
    scene.fog = new THREE.Fog(0xeaf0f4, 22, 48);

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      100
    );

    // Studio Daylight Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.15);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.5);
    sunLight.position.set(12, 18, 11);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 45;
    sunLight.shadow.camera.left = -14;
    sunLight.shadow.camera.right = 14;
    sunLight.shadow.camera.top = 14;
    sunLight.shadow.camera.bottom = -14;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const labFillLight = new THREE.PointLight(0xe6fffa, 2.2, 8);
    labFillLight.position.set(3.2, 3.1, 0.4);
    scene.add(labFillLight);

    // Materials (Daylight Clinical Studio Palette)
    const matWhiteWall = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.65,
      metalness: 0.04,
    });
    const matCoolConcrete = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.78,
      metalness: 0.05,
    });
    const matDarkSlate = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.15,
    });
    const matTeal = new THREE.MeshStandardMaterial({
      color: 0x0f6e67,
      roughness: 0.35,
      metalness: 0.1,
    });
    const matTealSoft = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.3,
      metalness: 0.12,
    });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xcbe4ee,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.34,
    });
    const matWindowTint = new THREE.MeshStandardMaterial({
      color: 0x94b8c8,
      roughness: 0.2,
      metalness: 0.25,
    });
    const matLabCoat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
    });
    const matSkin = new THREE.MeshStandardMaterial({
      color: 0xe6bfa0,
      roughness: 0.65,
    });
    const matGlove = new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      roughness: 0.4,
    });
    const matBenchTop = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.08,
    });
    const matTree = new THREE.MeshStandardMaterial({
      color: 0x6ba392,
      roughness: 0.8,
    });
    const matTrunk = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.9,
    });

    // Helper for meshes
    const addMesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      cast = true,
      receive = true
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
      return m;
    };

    // ------------------------------------------------------------------------
    // 1. STUDIO PLINTH & GRID
    // ------------------------------------------------------------------------
    const world = new THREE.Group();
    scene.add(world);

    addMesh(
      world,
      new THREE.BoxGeometry(22, 0.4, 16),
      matCoolConcrete,
      0,
      -0.2,
      0,
      false,
      true
    );

    const grid = new THREE.GridHelper(22, 22, 0xcbd5e1, 0xdbe3ec);
    grid.position.y = 0.01;
    world.add(grid);

    // ------------------------------------------------------------------------
    // 2. MAIN HOSPITAL TOWER (LEFT / CENTER)
    // ------------------------------------------------------------------------
    const hospital = new THREE.Group();
    world.add(hospital);

    // Tower body (4 stories)
    addMesh(hospital, new THREE.BoxGeometry(6.2, 5.4, 4.6), matWhiteWall, -2.1, 2.7, -0.5);

    // Horizontal architectural cornices
    for (let floor = 1; floor <= 4; floor += 1) {
      addMesh(
        hospital,
        new THREE.BoxGeometry(6.45, 0.14, 4.85),
        matCoolConcrete,
        -2.1,
        floor * 1.32,
        -0.5
      );
    }

    // Recessed window ribbons (front facade)
    for (let floor = 0; floor < 4; floor += 1) {
      for (let col = 0; col < 4; col += 1) {
        addMesh(
          hospital,
          new THREE.BoxGeometry(1.1, 0.65, 0.08),
          matWindowTint,
          -4.2 + col * 1.4,
          0.8 + floor * 1.32,
          1.82,
          false,
          false
        );
      }
    }

    // Rooftop penthouse + helipad
    addMesh(hospital, new THREE.BoxGeometry(2.4, 0.7, 2.0), matCoolConcrete, -3.4, 5.75, -1.1);
    const helipad = addMesh(
      hospital,
      new THREE.CylinderGeometry(1.15, 1.15, 0.08, 32),
      matDarkSlate,
      -0.6,
      5.44,
      -0.4,
      false,
      true
    );
    helipad.rotation.y = 0;
    // White "H" on helipad
    addMesh(hospital, new THREE.BoxGeometry(0.16, 0.03, 0.85), matWhiteWall, -0.88, 5.5, -0.4, false, false);
    addMesh(hospital, new THREE.BoxGeometry(0.16, 0.03, 0.85), matWhiteWall, -0.32, 5.5, -0.4, false, false);
    addMesh(hospital, new THREE.BoxGeometry(0.65, 0.03, 0.16), matWhiteWall, -0.6, 5.5, -0.4, false, false);

    // 3D Clinical Teal Medical Cross on tower facade
    addMesh(hospital, new THREE.BoxGeometry(0.32, 1.1, 0.14), matTeal, -2.1, 4.55, 1.88);
    addMesh(hospital, new THREE.BoxGeometry(1.1, 0.32, 0.14), matTeal, -2.1, 4.55, 1.88);

    // Entrance Canopy (IGD / Lobby)
    addMesh(hospital, new THREE.BoxGeometry(3.2, 0.18, 1.8), matTeal, -2.1, 1.55, 2.6);
    addMesh(hospital, new THREE.CylinderGeometry(0.08, 0.08, 1.55, 12), matWhiteWall, -3.4, 0.77, 3.25);
    addMesh(hospital, new THREE.CylinderGeometry(0.08, 0.08, 1.55, 12), matWhiteWall, -0.8, 0.77, 3.25);

    // Walkway strip
    addMesh(hospital, new THREE.BoxGeometry(3.4, 0.04, 3.6), matWhiteWall, -2.1, 0.02, 3.8, false, true);

    // Minimalist architectural trees
    const treePositions: Array<[number, number]> = [
      [-6.3, 2.8],
      [-5.6, 4.2],
      [6.8, 3.1],
      [-6.1, -2.6],
    ];
    for (const [tx, tz] of treePositions) {
      addMesh(hospital, new THREE.CylinderGeometry(0.08, 0.1, 0.7, 10), matTrunk, tx, 0.35, tz);
      addMesh(hospital, new THREE.DodecahedronGeometry(0.55, 1), matTree, tx, 1.05, tz);
    }

    // ------------------------------------------------------------------------
    // 3. PATHOLOGY PAVILION WING (RIGHT SIDE — GLASS SHOWCASE WITH LAB INSIDE)
    // ------------------------------------------------------------------------
    const labWing = new THREE.Group();
    labWing.position.set(3.2, 0, -0.2);
    world.add(labWing);

    // Floor slab & ceiling slab
    addMesh(labWing, new THREE.BoxGeometry(4.6, 0.25, 4.4), matWhiteWall, 0, 0.125, 0, false, true);
    addMesh(labWing, new THREE.BoxGeometry(4.8, 0.28, 4.6), matWhiteWall, 0, 3.35, 0);
    // Teal fascia stripe on pavilion roof
    addMesh(labWing, new THREE.BoxGeometry(4.86, 0.16, 4.66), matTeal, 0, 3.42, 0);

    // Back wall & right wall (solid clinical interior)
    addMesh(labWing, new THREE.BoxGeometry(4.6, 3.1, 0.18), matWhiteWall, 0, 1.75, -2.11);
    addMesh(labWing, new THREE.BoxGeometry(0.18, 3.1, 4.4), matWhiteWall, 2.21, 1.75, 0);
    // Interior teal wall accent stripe
    addMesh(labWing, new THREE.BoxGeometry(4.2, 0.12, 0.04), matTealSoft, 0, 2.55, -2.0, false, false);

    // Front transparent glass curtain wall + sleek mullions
    addMesh(labWing, new THREE.BoxGeometry(4.4, 3.0, 0.05), matGlass, 0, 1.75, 2.15, false, false);
    for (const mx of [-2.2, -0.75, 0.75, 2.2]) {
      addMesh(labWing, new THREE.BoxGeometry(0.07, 3.1, 0.09), matDarkSlate, mx, 1.75, 2.16, false, false);
    }

    // ------------------------------------------------------------------------
    // 4. INTERIOR PATHOLOGY LAB WORKBENCH, ANALYST, MICROSCOPE, SPECIMENS & ANALYZER
    // ------------------------------------------------------------------------
    const labInterior = new THREE.Group();
    labInterior.position.set(0, 0.25, -0.1);
    labWing.add(labInterior);

    // Lab workbench counter
    addMesh(labInterior, new THREE.BoxGeometry(3.2, 0.9, 1.15), matWhiteWall, 0, 0.45, 0.15);
    addMesh(labInterior, new THREE.BoxGeometry(3.28, 0.08, 1.24), matBenchTop, 0, 0.94, 0.15);
    // Drawer fronts
    addMesh(labInterior, new THREE.BoxGeometry(0.95, 0.28, 0.04), matCoolConcrete, -1.0, 0.65, 0.74, false, false);
    addMesh(labInterior, new THREE.BoxGeometry(0.95, 0.28, 0.04), matCoolConcrete, 0.0, 0.65, 0.74, false, false);
    addMesh(labInterior, new THREE.BoxGeometry(0.95, 0.28, 0.04), matCoolConcrete, 1.0, 0.65, 0.74, false, false);

    // --- 4A. 3D LAB ANALYST / ATLM FIGURE ---
    const analyst = new THREE.Group();
    analyst.position.set(0.05, 0, -0.82);
    labInterior.add(analyst);

    // Legs (clinical trousers)
    addMesh(analyst, new THREE.CylinderGeometry(0.11, 0.1, 0.85, 14), matDarkSlate, -0.15, 0.42, 0);
    addMesh(analyst, new THREE.CylinderGeometry(0.11, 0.1, 0.85, 14), matDarkSlate, 0.15, 0.42, 0);
    // White lab coat torso
    addMesh(analyst, new THREE.CylinderGeometry(0.24, 0.3, 0.92, 18), matLabCoat, 0, 1.22, 0);
    // Teal inner scrub collar V-neck
    addMesh(analyst, new THREE.BoxGeometry(0.14, 0.18, 0.08), matTeal, 0, 1.56, 0.2);
    // Head + hair + safety goggles
    addMesh(analyst, new THREE.SphereGeometry(0.21, 20, 16), matSkin, 0, 1.88, 0.02);
    addMesh(
      analyst,
      new THREE.SphereGeometry(0.22, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      matDarkSlate,
      0,
      1.92,
      -0.01
    );
    addMesh(analyst, new THREE.BoxGeometry(0.3, 0.07, 0.08), matGlass, 0, 1.89, 0.2, false, false);

    // Left arm resting near specimen rack
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.28, 1.55, 0.05);
    analyst.add(leftArm);
    const lUpper = addMesh(leftArm, new THREE.CapsuleGeometry(0.07, 0.34, 6, 12), matLabCoat, 0, -0.18, 0.12);
    lUpper.rotation.x = -0.65;
    addMesh(leftArm, new THREE.SphereGeometry(0.07, 12, 10), matGlove, 0.02, -0.34, 0.34);

    // Right arm (animated pipetting motion!)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.28, 1.55, 0.05);
    analyst.add(rightArmPivot);
    const rUpper = addMesh(
      rightArmPivot,
      new THREE.CapsuleGeometry(0.07, 0.36, 6, 12),
      matLabCoat,
      -0.02,
      -0.16,
      0.16
    );
    rUpper.rotation.x = -0.82;
    addMesh(rightArmPivot, new THREE.SphereGeometry(0.072, 12, 10), matGlove, -0.06, -0.3, 0.42);
    // Micropipette held in gloved hand
    const pipette = addMesh(
      rightArmPivot,
      new THREE.CylinderGeometry(0.016, 0.008, 0.34, 10),
      matDarkSlate,
      -0.08,
      -0.42,
      0.48
    );
    pipette.rotation.x = 0.12;
    addMesh(rightArmPivot, new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10), matTealSoft, -0.08, -0.25, 0.46);

    // --- 4B. 3D COMPOUND MICROSCOPE (LEFT OF BENCH) ---
    const microscope = new THREE.Group();
    microscope.position.set(-0.98, 0.98, 0.12);
    labInterior.add(microscope);

    addMesh(microscope, new THREE.BoxGeometry(0.36, 0.06, 0.44), matDarkSlate, 0, 0.03, 0);
    // Curved/angled stand arm
    const armStand = addMesh(microscope, new THREE.BoxGeometry(0.09, 0.46, 0.11), matWhiteWall, 0, 0.28, -0.14);
    armStand.rotation.x = 0.2;
    // Stage + H&E glass slide
    addMesh(microscope, new THREE.BoxGeometry(0.28, 0.03, 0.28), matDarkSlate, 0, 0.22, 0.04);
    addMesh(microscope, new THREE.BoxGeometry(0.18, 0.01, 0.07), matGlass, 0, 0.245, 0.05, false, false);
    addMesh(
      microscope,
      new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12),
      new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.4 }),
      0,
      0.25,
      0.05,
      false,
      false
    );
    // Nosepiece & objective lenses
    addMesh(microscope, new THREE.CylinderGeometry(0.07, 0.06, 0.05, 16), matTeal, 0, 0.42, 0.05);
    addMesh(microscope, new THREE.CylinderGeometry(0.02, 0.016, 0.1, 10), matDarkSlate, 0, 0.35, 0.05);
    // Binocular head + eyepieces
    const head = addMesh(microscope, new THREE.BoxGeometry(0.16, 0.12, 0.22), matWhiteWall, 0, 0.52, -0.01);
    head.rotation.x = -0.35;
    const eyeL = addMesh(microscope, new THREE.CylinderGeometry(0.025, 0.025, 0.15, 12), matDarkSlate, -0.045, 0.62, 0.07);
    eyeL.rotation.x = 0.65;
    const eyeR = addMesh(microscope, new THREE.CylinderGeometry(0.025, 0.025, 0.15, 12), matDarkSlate, 0.045, 0.62, 0.07);
    eyeR.rotation.x = 0.65;

    // --- 4C. 3D SPECIMEN TUBE RACK (CENTER OF BENCH) ---
    const rack = new THREE.Group();
    rack.position.set(0.02, 0.98, 0.05);
    labInterior.add(rack);

    addMesh(rack, new THREE.BoxGeometry(0.68, 0.04, 0.22), matTeal, 0, 0.02, 0);
    addMesh(rack, new THREE.BoxGeometry(0.68, 0.03, 0.22), matTeal, 0, 0.14, 0);
    addMesh(rack, new THREE.BoxGeometry(0.04, 0.16, 0.22), matTeal, -0.32, 0.08, 0);
    addMesh(rack, new THREE.BoxGeometry(0.04, 0.16, 0.22), matTeal, 0.32, 0.08, 0);

    const tubeCaps = [0x7c3aed, 0xd97706, 0x0284c7, 0xdc2626, 0x7c3aed, 0x0f6e67];
    const tubeFill = [0xb91c1c, 0xf59e0b, 0x991b1b, 0xdc2626, 0x991b1b, 0x14b8a6];
    tubeCaps.forEach((capColor, idx) => {
      const tx = -0.22 + idx * 0.088;
      // Glass tube
      addMesh(rack, new THREE.CylinderGeometry(0.024, 0.024, 0.26, 12), matGlass, tx, 0.15, 0, false, false);
      // Sample liquid
      addMesh(
        rack,
        new THREE.CylinderGeometry(0.019, 0.019, 0.13, 12),
        new THREE.MeshStandardMaterial({ color: tubeFill[idx], roughness: 0.35 }),
        tx,
        0.095,
        0,
        false,
        false
      );
      // Color-coded cap
      addMesh(
        rack,
        new THREE.CylinderGeometry(0.027, 0.026, 0.045, 12),
        new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.4 }),
        tx,
        0.295,
        0
      );
    });

    // --- 4D. 3D LIS AUTOMATED ANALYZER & MONITOR (RIGHT OF BENCH) ---
    const analyzer = new THREE.Group();
    analyzer.position.set(1.02, 0.98, 0.08);
    labInterior.add(analyzer);

    addMesh(analyzer, new THREE.BoxGeometry(0.76, 0.48, 0.56), matWhiteWall, 0, 0.24, 0);
    addMesh(analyzer, new THREE.BoxGeometry(0.78, 0.06, 0.58), matTeal, 0, 0.46, 0);
    const monitorTex = createMonitorTexture();
    const screenMat = new THREE.MeshBasicMaterial({ map: monitorTex });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.34), screenMat);
    screen.position.set(0, 0.25, 0.285);
    analyzer.add(screen);

    // --- 4E. FHIR / SATUSEHAT DATA NODES (ACT 3) ---
    const fhirGroup = new THREE.Group();
    fhirGroup.position.set(3.2, 2.35, -0.2);
    world.add(fhirGroup);

    const dataNodes: THREE.Mesh[] = [];
    const nodeGeo = new THREE.OctahedronGeometry(0.075, 0);
    for (let i = 0; i < 6; i += 1) {
      const m = new THREE.Mesh(nodeGeo, i % 2 === 0 ? matTeal : matTealSoft);
      m.position.set((i - 2.5) * 0.38, Math.sin(i) * 0.25, 0);
      fhirGroup.add(m);
      dataNodes.push(m);
    }

    // ------------------------------------------------------------------------
    // CAMERA KEYFRAMES (SMOOTH SCROLL CHOREOGRAPHY)
    // ------------------------------------------------------------------------
    const camStops = [
      { pos: new THREE.Vector3(12.2, 7.2, 13.8), look: new THREE.Vector3(0.4, 2.1, -0.2) },
      { pos: new THREE.Vector3(7.4, 3.8, 7.6), look: new THREE.Vector3(3.0, 1.75, -0.1) },
      { pos: new THREE.Vector3(4.5, 2.45, 3.3), look: new THREE.Vector3(3.15, 1.6, -0.25) },
      { pos: new THREE.Vector3(1.9, 3.1, 4.2), look: new THREE.Vector3(3.2, 1.75, -0.15) },
    ];

    const currentPos = camStops[0].pos.clone();
    const currentLook = camStops[0].look.clone();
    const targetPos = camStops[0].pos.clone();
    const targetLook = camStops[0].look.clone();

    let pointerX = 0;
    let pointerY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      pointerX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();

    const animate = () => {
      const elapsed = clock.getElapsedTime();
      const t = Math.min(Math.max(progressRef.current, 0), 1);

      // Piecewise linear interpolation across 4 stops
      const scaled = t * (camStops.length - 1);
      const idx = Math.min(Math.floor(scaled), camStops.length - 2);
      const localT = scaled - idx;
      const smoothT = localT * localT * (3 - 2 * localT);

      targetPos.lerpVectors(camStops[idx].pos, camStops[idx + 1].pos, smoothT);
      targetLook.lerpVectors(camStops[idx].look, camStops[idx + 1].look, smoothT);

      if (!prefersReducedMotion) {
        targetPos.x += pointerX * 0.25;
        targetPos.y -= pointerY * 0.16;

        // Analyst gentle pipetting motion
        rightArmPivot.rotation.x = Math.sin(elapsed * 2.2) * 0.14;
        rightArmPivot.position.y = 1.55 + Math.sin(elapsed * 2.2) * 0.025;

        // FHIR data nodes float subtly in Act 3
        const fhirVis = Math.max(0, Math.min(1, (t - 0.55) * 3.5));
        fhirGroup.visible = fhirVis > 0.02;
        dataNodes.forEach((node, i) => {
          const angle = elapsed * 0.9 + i * 1.05;
          node.position.x = Math.cos(angle) * 0.95;
          node.position.z = Math.sin(angle) * 0.65;
          node.position.y = 0.25 + Math.sin(elapsed * 1.8 + i) * 0.18;
          node.rotation.y = elapsed * 0.8 + i;
          node.scale.setScalar(fhirVis);
        });
      } else {
        fhirGroup.visible = t > 0.65;
      }

      const damp = prefersReducedMotion ? 1 : 0.08;
      currentPos.lerp(targetPos, damp);
      currentLook.lerp(targetLook, damp);
      camera.position.copy(currentPos);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    renderer.setAnimationLoop(animate);

    return () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      monitorTex.dispose();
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
      <div className="w-full h-full bg-[var(--bg)] flex items-center justify-center p-6 text-center text-sm text-[var(--text-muted)]">
        Visualisasi 3D membutuhkan WebGL. Silakan gulir ke bawah untuk memilih Mode Simulasi atau Mode Praktik.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      aria-label="Visualisasi 3D interaktif Rumah Sakit dan Laboratorium Patologi"
    />
  );
}
