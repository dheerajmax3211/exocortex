'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';

export interface MemoryConstellation3DProps {
  /**
   * Continuous scroll progress (0.0 → 1.0) read at 60fps inside Three.js
   * so every millimeter scrolled physically morphs, rotates, zooms, and splits the 3D constellation.
   *
   * Keyframe formations along 0..1:
   *  0.00 = Scattered chaos / Hero cosmic memory cloud
   *  0.22 = Capture funnel — spiraling thought stream crystallizing inward
   *  0.44 = Split isolation — two completely separate glowing hemispheres (zero wires crossing!)
   *  0.65 = Receipt brief — luminous precision ring & glowing receipt axis
   *  0.83 = Instant Ask — focused neural beam converging on one answer core
   *  1.00 = Full blooming harmonic brain sphere behind the finale CTA
   */
  scrollProgress?: MotionValue<number>;
  /** Increment to trigger an organic synaptic shockwave (e.g. while typing in sandbox) */
  pulseSignal?: number;
  className?: string;
}

const KEYFRAME_STOPS = [0.0, 0.22, 0.44, 0.65, 0.83, 1.0];

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.24, 'rgba(224,242,254,0.92)');
    grad.addColorStop(0.55, 'rgba(125,211,252,0.24)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export default function MemoryConstellation3D({
  scrollProgress,
  pulseSignal = 0,
  className = '',
}: MemoryConstellation3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollMvRef = useRef<MotionValue<number> | undefined>(scrollProgress);
  const pulseRef = useRef(0);

  useEffect(() => {
    scrollMvRef.current = scrollProgress;
  }, [scrollProgress]);

  useEffect(() => {
    if (pulseSignal > 0) {
      pulseRef.current = 1.0;
    }
  }, [pulseSignal]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.1, 7.6);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const rand = mulberry32(20261226);
    const NODE_COUNT = 260;
    const FORMATIONS = KEYFRAME_STOPS.length;

    const formations: Float32Array[] = Array.from(
      { length: FORMATIONS },
      () => new Float32Array(NODE_COUNT * 3)
    );
    const currentPos = new Float32Array(NODE_COUNT * 3);
    const colors = new Float32Array(NODE_COUNT * 3);
    const phases = new Float32Array(NODE_COUNT);

    const palette = [
      new THREE.Color('#f5f4f0'), // alabaster
      new THREE.Color('#7dd3fc'), // optical ice
      new THREE.Color('#a5b4fc'), // indigo mist
      new THREE.Color('#34d399'), // verified emerald
      new THREE.Color('#fbbf24'), // warm promise gold
    ];

    for (let i = 0; i < NODE_COUNT; i++) {
      phases[i] = rand() * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);

      // 0 (0.00): Wide organic floating memory cloud (Hero)
      const r0 = 1.9 + Math.pow(rand(), 0.5) * 1.6;
      formations[0][i * 3] = Math.sin(phi) * Math.cos(theta) * r0 * 1.15 + side * 0.35;
      formations[0][i * 3 + 1] = Math.cos(phi) * r0 * 0.82;
      formations[0][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r0 * 1.05;

      // 1 (0.22): Capture — dynamic golden-angle helix pulling messy thoughts into structure
      const tNorm = i / NODE_COUNT;
      const helixAngle = tNorm * Math.PI * 11;
      const helixR = 0.45 + Math.sin(tNorm * Math.PI) * 2.45;
      formations[1][i * 3] = Math.cos(helixAngle) * helixR;
      formations[1][i * 3 + 1] = (tNorm - 0.5) * 3.8;
      formations[1][i * 3 + 2] = Math.sin(helixAngle) * helixR;

      // 2 (0.44): Organize / Isolate — clean physical split into TWO separated spheres!
      const r2 = 0.55 + Math.pow(rand(), 0.58) * 0.82;
      formations[2][i * 3] = Math.sin(phi) * Math.cos(theta) * r2 + side * 2.45;
      formations[2][i * 3 + 1] = Math.cos(phi) * r2 * 0.95;
      formations[2][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r2;

      // 3 (0.65): Brief & Receipts — precision orbital halo framing the center card
      const ringA = (i / NODE_COUNT) * Math.PI * 2;
      const ringBand = (i % 4) * 0.28;
      const ringR = 2.65 + ringBand + (rand() - 0.5) * 0.18;
      formations[3][i * 3] = Math.cos(ringA) * ringR;
      formations[3][i * 3 + 1] = Math.sin(ringA) * ringR * 0.62 + (rand() - 0.5) * 0.28;
      formations[3][i * 3 + 2] = Math.sin(ringA * 3) * 0.65;

      // 4 (0.83): Ask Anything — converging diamond core radiating outward answers
      const r4 = i < 90 ? 0.25 + rand() * 0.85 : 1.7 + rand() * 1.3;
      formations[4][i * 3] = Math.sin(phi) * Math.cos(theta) * r4;
      formations[4][i * 3 + 1] = Math.cos(phi) * r4 * 1.1;
      formations[4][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r4;

      // 5 (1.00): Finale — serene balanced bi-hemispheric living brain sphere
      const r5 = 1.85 + Math.pow(rand(), 0.6) * 1.05;
      formations[5][i * 3] = Math.sin(phi) * Math.cos(theta) * r5 * 0.95 + side * 0.48;
      formations[5][i * 3 + 1] = Math.cos(phi) * r5 * 0.8 + Math.sin(theta * 2) * 0.14;
      formations[5][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r5 * 1.1;

      currentPos[i * 3] = formations[0][i * 3];
      currentPos[i * 3 + 1] = formations[0][i * 3 + 1];
      currentPos[i * 3 + 2] = formations[0][i * 3 + 2];

      const col =
        i % 17 === 0
          ? palette[4]
          : i % 11 === 0
            ? palette[3]
            : side < 0
              ? i % 3 === 0
                ? palette[0]
                : palette[1]
              : i % 3 === 0
                ? palette[0]
                : palette[2];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const glowTex = createGlowTexture();

    const pointsGeom = new THREE.BufferGeometry();
    pointsGeom.setAttribute('position', new THREE.BufferAttribute(currentPos, 3));
    pointsGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const pointsMat = new THREE.PointsMaterial({
      size: 0.22,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    rootGroup.add(new THREE.Points(pointsGeom, pointsMat));

    // Intra-cluster synaptic edges (so splitting hemispheres in Scene 3 leaves a clean pure void!)
    const edgePairs: Array<[number, number]> = [];
    for (let i = 0; i < NODE_COUNT; i++) {
      let count = 0;
      for (let j = i + 1; j < NODE_COUNT && count < 2; j++) {
        if (i % 2 !== j % 2 && edgePairs.length % 9 !== 0) continue;
        const dx = formations[5][i * 3] - formations[5][j * 3];
        const dy = formations[5][i * 3 + 1] - formations[5][j * 3 + 1];
        const dz = formations[5][i * 3 + 2] - formations[5][j * 3 + 2];
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 1.1 && dSq > 0.08) {
          edgePairs.push([i, j]);
          count++;
        }
      }
    }

    const linePositions = new Float32Array(edgePairs.length * 6);
    const lineColors = new Float32Array(edgePairs.length * 6);
    const linesGeom = new THREE.BufferGeometry();
    linesGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    linesGeom.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));

    const linesMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    rootGroup.add(new THREE.LineSegments(linesGeom, linesMat));

    // Traveling light impulses along synaptic edges
    const SPARK_COUNT = Math.min(34, edgePairs.length);
    const sparkPositions = new Float32Array(SPARK_COUNT * 3);
    const sparkGeom = new THREE.BufferGeometry();
    sparkGeom.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.3,
      map: glowTex,
      color: new THREE.Color('#bae6fd'),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    rootGroup.add(new THREE.Points(sparkGeom, sparkMat));

    // Subtle deep-space dust stars
    const DUST_COUNT = 140;
    const dustPos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 20;
      dustPos[i * 3 + 1] = (rand() - 0.5) * 14;
      dustPos[i * 3 + 2] = -3 - rand() * 9;
    }
    const dustGeom = new THREE.BufferGeometry();
    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.065,
      map: glowTex,
      color: new THREE.Color('#e2e8f0'),
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(dustGeom, dustMat));

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const resize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Read continuous scroll progress directly at 60fps!
      const rawP = scrollMvRef.current ? scrollMvRef.current.get() : 0;
      const p = Math.max(0, Math.min(1, Number.isFinite(rawP) ? rawP : 0));

      // Locate enclosing keyframe pair for continuous smoothstep interpolation
      let seg = 0;
      while (seg < KEYFRAME_STOPS.length - 2 && p > KEYFRAME_STOPS[seg + 1]) {
        seg++;
      }
      const segStart = KEYFRAME_STOPS[seg];
      const segEnd = KEYFRAME_STOPS[seg + 1];
      const localT = smoothstep((p - segStart) / Math.max(0.0001, segEnd - segStart));

      const fA = formations[seg];
      const fB = formations[seg + 1];

      pulseRef.current *= 0.92;
      const pulseBoost = pulseRef.current;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      const posAttr = pointsGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < NODE_COUNT; i++) {
        const idx = i * 3;
        const breathe = 1 + Math.sin(t * 0.8 + phases[i]) * 0.028 + pulseBoost * 0.075;
        const tx = (fA[idx] + (fB[idx] - fA[idx]) * localT) * breathe;
        const ty =
          (fA[idx + 1] + (fB[idx + 1] - fA[idx + 1]) * localT) * breathe +
          Math.cos(t * 0.55 + phases[i]) * 0.03;
        const tz = (fA[idx + 2] + (fB[idx + 2] - fA[idx + 2]) * localT) * breathe;

        currentPos[idx] += (tx - currentPos[idx]) * 0.14;
        currentPos[idx + 1] += (ty - currentPos[idx + 1]) * 0.14;
        currentPos[idx + 2] += (tz - currentPos[idx + 2]) * 0.14;
      }
      posAttr.needsUpdate = true;

      // Update synaptic edges (fade seamlessly when nodes stretch apart during split!)
      const lPosAttr = linesGeom.getAttribute('position') as THREE.BufferAttribute;
      const lColAttr = linesGeom.getAttribute('color') as THREE.BufferAttribute;
      for (let e = 0; e < edgePairs.length; e++) {
        const [a, b] = edgePairs[e];
        const ax = currentPos[a * 3];
        const ay = currentPos[a * 3 + 1];
        const az = currentPos[a * 3 + 2];
        const bx = currentPos[b * 3];
        const by = currentPos[b * 3 + 1];
        const bz = currentPos[b * 3 + 2];
        const dx = ax - bx;
        const dy = ay - by;
        const dz = az - bz;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const fade = dist > 2.35 ? 0 : Math.max(0, 1 - dist / 2.35);

        const base = e * 6;
        linePositions[base] = ax;
        linePositions[base + 1] = ay;
        linePositions[base + 2] = az;
        linePositions[base + 3] = bx;
        linePositions[base + 4] = by;
        linePositions[base + 5] = bz;

        lineColors[base] = colors[a * 3] * fade;
        lineColors[base + 1] = colors[a * 3 + 1] * fade;
        lineColors[base + 2] = colors[a * 3 + 2] * fade;
        lineColors[base + 3] = colors[b * 3] * fade;
        lineColors[base + 4] = colors[b * 3 + 1] * fade;
        lineColors[base + 5] = colors[b * 3 + 2] * fade;
      }
      lPosAttr.needsUpdate = true;
      lColAttr.needsUpdate = true;
      linesMat.opacity = 0.18 + pulseBoost * 0.15;

      const spAttr = sparkGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < SPARK_COUNT; k++) {
        const [a, b] = edgePairs[(k * 7) % edgePairs.length];
        const frac = (t * (0.28 + (k % 5) * 0.06) + k * 0.17 + p * 2.5) % 1;
        sparkPositions[k * 3] = currentPos[a * 3] + (currentPos[b * 3] - currentPos[a * 3]) * frac;
        sparkPositions[k * 3 + 1] =
          currentPos[a * 3 + 1] + (currentPos[b * 3 + 1] - currentPos[a * 3 + 1]) * frac;
        sparkPositions[k * 3 + 2] =
          currentPos[a * 3 + 2] + (currentPos[b * 3 + 2] - currentPos[a * 3 + 2]) * frac;
      }
      spAttr.needsUpdate = true;
      pointsMat.size = 0.22 + pulseBoost * 0.07;

      // Scroll physically rotates the 3D constellation through ~2.2 full turns + gentle idle drift!
      rootGroup.rotation.y = t * 0.07 + p * Math.PI * 2.6 + pointer.x * 0.3;
      rootGroup.rotation.x = Math.sin(p * Math.PI * 2) * 0.26 + pointer.y * 0.18;

      // Dynamic camera dolly driven continuously by scroll depth
      const desiredZ = 7.6 - Math.sin(p * Math.PI) * 1.15 + (p > 0.35 && p < 0.55 ? 0.9 : 0);
      camera.position.z += (desiredZ - camera.position.z) * 0.08;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      pointsGeom.dispose();
      pointsMat.dispose();
      linesGeom.dispose();
      linesMat.dispose();
      sparkGeom.dispose();
      sparkMat.dispose();
      dustGeom.dispose();
      dustMat.dispose();
      glowTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
