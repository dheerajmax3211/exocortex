'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface MemoryConstellation3DProps {
  /**
   * 0 = Hero full organic constellation
   * 1 = Capture (incoming thought crystallizing into nodes)
   * 2 = Isolation (splits cleanly into two isolated hemispheres: zero cross-mixing)
   * 3 = Brief & Receipts (orbital constellation framing receipt traces)
   * 4 = Sovereign Vault / Sandbox (protected crystalline core)
   */
  stage: number;
  /** Increment to trigger an organic synaptic ripple (e.g. while user types in live sandbox) */
  pulseSignal?: number;
  className?: string;
}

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
    grad.addColorStop(0.22, 'rgba(224,242,254,0.88)');
    grad.addColorStop(0.55, 'rgba(125,211,252,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic PRNG so SSR/hydration and renders stay consistent and silky smooth */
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

export default function MemoryConstellation3D({
  stage,
  pulseSignal = 0,
  className = '',
}: MemoryConstellation3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef(stage);
  const pulseRef = useRef(0);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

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
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 7.6);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const rand = mulberry32(20261226);
    const NODE_COUNT = 220;

    // Precompute 5 spatial formations so scrolling morphs seamlessly in 3D space!
    const targets: Float32Array[] = Array.from({ length: 5 }, () => new Float32Array(NODE_COUNT * 3));
    const currentPos = new Float32Array(NODE_COUNT * 3);
    const colors = new Float32Array(NODE_COUNT * 3);
    const phases = new Float32Array(NODE_COUNT);

    const palette = [
      new THREE.Color('#f5f4f0'), // warm alabaster
      new THREE.Color('#7dd3fc'), // optical ice
      new THREE.Color('#a5b4fc'), // soft periwinkle
      new THREE.Color('#34d399'), // verified receipt emerald
      new THREE.Color('#fbbf24'), // open promise amber
    ];

    for (let i = 0; i < NODE_COUNT; i++) {
      phases[i] = rand() * Math.PI * 2;
      const side = i % 2 === 0 ? -1 : 1;

      // Formation 0: Bi-hemispheric cortical memory cloud (subtle brain silhouette!)
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 1.65 + Math.pow(rand(), 0.55) * 1.15;
      const bx = Math.sin(phi) * Math.cos(theta) * r * 0.92 + side * 0.42;
      const by = Math.cos(phi) * r * 0.78 + Math.sin(theta * 2) * 0.12;
      const bz = Math.sin(phi) * Math.sin(theta) * r * 1.08;
      targets[0][i * 3] = bx;
      targets[0][i * 3 + 1] = by;
      targets[0][i * 3 + 2] = bz;

      // Formation 1: Capture — spiraling neural stream funneling into structured memory
      const tNorm = i / NODE_COUNT;
      const spiralAngle = tNorm * Math.PI * 10;
      const spiralRadius = 0.55 + (1 - tNorm) * 2.55;
      targets[1][i * 3] = Math.cos(spiralAngle) * spiralRadius;
      targets[1][i * 3 + 1] = (tNorm - 0.5) * 3.2;
      targets[1][i * 3 + 2] = Math.sin(spiralAngle) * spiralRadius;

      // Formation 2: Isolation — two completely separated luminous spheres (zero cross-contamination!)
      const rIso = 0.65 + Math.pow(rand(), 0.6) * 0.85;
      targets[2][i * 3] = Math.sin(phi) * Math.cos(theta) * rIso + side * 2.05;
      targets[2][i * 3 + 1] = Math.cos(phi) * rIso * 0.95;
      targets[2][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rIso;

      // Formation 3: Brief & Receipts — crystalline orbital ring with central receipt axis
      const ringAngle = (i / NODE_COUNT) * Math.PI * 2;
      const ringLayer = (i % 3) * 0.38;
      const ringR = 2.25 + ringLayer + (rand() - 0.5) * 0.25;
      targets[3][i * 3] = Math.cos(ringAngle) * ringR;
      targets[3][i * 3 + 1] = Math.sin(ringAngle) * ringR * 0.58 + (rand() - 0.5) * 0.45;
      targets[3][i * 3 + 2] = Math.sin(ringAngle * 2) * 0.85;

      // Formation 4: Sovereign Vault — tight protective geodesic shield
      const rCore = 1.95 + (i % 5 === 0 ? 0.42 : 0);
      targets[4][i * 3] = Math.sin(phi) * Math.cos(theta) * rCore;
      targets[4][i * 3 + 1] = Math.cos(phi) * rCore;
      targets[4][i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rCore;

      // Seed initial positions at Formation 0
      currentPos[i * 3] = targets[0][i * 3];
      currentPos[i * 3 + 1] = targets[0][i * 3 + 1];
      currentPos[i * 3 + 2] = targets[0][i * 3 + 2];

      const col =
        i % 19 === 0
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

    // Luminous Memory Points
    const pointsGeom = new THREE.BufferGeometry();
    pointsGeom.setAttribute('position', new THREE.BufferAttribute(currentPos, 3));
    pointsGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const pointsMat = new THREE.PointsMaterial({
      size: 0.21,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const pointsMesh = new THREE.Points(pointsGeom, pointsMat);
    rootGroup.add(pointsMesh);

    // Precompute intra-hemisphere synaptic edges so Isolation stage literally leaves a clean gap!
    const edgePairs: Array<[number, number]> = [];
    for (let i = 0; i < NODE_COUNT; i++) {
      let connections = 0;
      for (let j = i + 1; j < NODE_COUNT && connections < 2; j++) {
        // Keep same-parity clusters connected so when stage 2 splits left/right, zero wires cross the void!
        if (i % 2 !== j % 2 && edgePairs.length % 7 !== 0) continue;
        const dx = targets[0][i * 3] - targets[0][j * 3];
        const dy = targets[0][i * 3 + 1] - targets[0][j * 3 + 1];
        const dz = targets[0][i * 3 + 2] - targets[0][j * 3 + 2];
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 1.05 && distSq > 0.08) {
          edgePairs.push([i, j]);
          connections++;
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
      opacity: 0.17,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const linesMesh = new THREE.LineSegments(linesGeom, linesMat);
    rootGroup.add(linesMesh);

    // Traveling synaptic light sparks along active edges
    const SPARK_COUNT = Math.min(28, edgePairs.length);
    const sparkPositions = new Float32Array(SPARK_COUNT * 3);
    const sparkGeom = new THREE.BufferGeometry();
    sparkGeom.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.28,
      map: glowTex,
      color: new THREE.Color('#bae6fd'),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkMesh = new THREE.Points(sparkGeom, sparkMat);
    rootGroup.add(sparkMesh);

    // Ambient distant starfield dust for subtle spatial depth
    const DUST_COUNT = 120;
    const dustPos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 18;
      dustPos[i * 3 + 1] = (rand() - 0.5) * 12;
      dustPos[i * 3 + 2] = -3 - rand() * 8;
    }
    const dustGeom = new THREE.BufferGeometry();
    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.06,
      map: glowTex,
      color: new THREE.Color('#e2e8f0'),
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(dustGeom, dustMat));

    // Smooth pointer parallax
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
      const s = Math.max(0, Math.min(4, Math.round(stageRef.current)));
      const targetArr = targets[s];

      // Decay interactive typing pulse smoothly
      pulseRef.current *= 0.93;
      const pulseBoost = pulseRef.current;

      // Smoothly lerp pointer
      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;

      // Morph node coordinates smoothly toward active formation + gentle breathing
      const posAttr = pointsGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < NODE_COUNT; i++) {
        const idx = i * 3;
        const breathe = 1 + Math.sin(t * 0.85 + phases[i]) * 0.032 + pulseBoost * 0.07;
        const tx = targetArr[idx] * breathe;
        const ty = targetArr[idx + 1] * breathe + Math.cos(t * 0.6 + phases[i]) * 0.035;
        const tz = targetArr[idx + 2] * breathe;

        currentPos[idx] += (tx - currentPos[idx]) * 0.055;
        currentPos[idx + 1] += (ty - currentPos[idx + 1]) * 0.055;
        currentPos[idx + 2] += (tz - currentPos[idx + 2]) * 0.055;
      }
      posAttr.needsUpdate = true;

      // Update synaptic edges (hide cross-hemisphere links smoothly when in stage 2 Isolation!)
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
        const fade = dist > 2.3 ? 0 : Math.max(0, 1 - dist / 2.3);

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
      linesMat.opacity = 0.16 + pulseBoost * 0.14;

      // Advance traveling synaptic sparks
      const spAttr = sparkGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < SPARK_COUNT; k++) {
        const [a, b] = edgePairs[(k * 7) % edgePairs.length];
        const frac = (t * (0.28 + (k % 5) * 0.06) + k * 0.19) % 1;
        sparkPositions[k * 3] = currentPos[a * 3] + (currentPos[b * 3] - currentPos[a * 3]) * frac;
        sparkPositions[k * 3 + 1] =
          currentPos[a * 3 + 1] + (currentPos[b * 3 + 1] - currentPos[a * 3 + 1]) * frac;
        sparkPositions[k * 3 + 2] =
          currentPos[a * 3 + 2] + (currentPos[b * 3 + 2] - currentPos[a * 3 + 2]) * frac;
      }
      spAttr.needsUpdate = true;
      pointsMat.size = 0.21 + pulseBoost * 0.06;

      // Gentle continuous rotation + pointer parallax
      rootGroup.rotation.y = t * 0.11 + pointer.x * 0.34;
      rootGroup.rotation.x = Math.sin(t * 0.22) * 0.08 + pointer.y * 0.2;

      // Subtle camera push per chapter for cinematic depth
      const targetZ = s === 0 ? 7.4 : s === 2 ? 8.1 : s === 3 ? 7.8 : 7.5;
      camera.position.z += (targetZ - camera.position.z) * 0.04;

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
