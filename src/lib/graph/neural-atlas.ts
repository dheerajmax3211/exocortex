import type * as THREE from 'three';

export type CameraMode = 'orbit' | 'inside';

export type BrainLobeId =
  | 'frontal'
  | 'temporal'
  | 'parietal'
  | 'occipital'
  | 'limbic'
  | 'cerebellum';

export interface BrainLobeDef {
  id: BrainLobeId;
  name: string;
  shortLabel: string;
  subtitle: string;
  color: string;
  center: { x: number; y: number; z: number };
  labelAnchor: { x: number; y: number; z: number };
  radii: { rx: number; ry: number; rz: number };
  cameraOffset: { x: number; y: number; z: number };
  domains: string[];
}

export interface EntityCitation {
  id?: string;
  name: string;
  type?: string;
  lobe?: BrainLobeId;
}

export interface NodeFocusRequest {
  id?: string;
  name?: string;
  nonce: number;
}

export interface CameraAngles {
  yawDeg: number; // integer degrees in [0, 359]
  pitchDeg: number; // integer degrees in [-90, 90]
}

export interface InsideCameraPose {
  position: { x: number; y: number; z: number };
  yaw: number; // radians
  pitch: number; // radians, clamped to [-MAX_PITCH, MAX_PITCH]
}

export interface NeuralAtlasBuildResult {
  group: THREE.Group;
  cortexMaterial: THREE.PointsMaterial;
  tractsMaterial: THREE.LineBasicMaterial;
  setMode: (mode: CameraMode) => void;
  dispose: () => void;
}

export const BRAIN_SCALE = 165;

export const INSIDE_BOUNDS = {
  bx: 0.72 * BRAIN_SCALE,
  by: 0.52 * BRAIN_SCALE,
  bz: 0.92 * BRAIN_SCALE,
};

export const DEFAULT_ORBIT_CAMERA = {
  position: { x: 310, y: 65, z: 340 },
  target: { x: 0, y: 0, z: 0 },
};

export const MAX_PITCH = Math.PI / 2 - 0.02;

export const DEFAULT_INSIDE_POSE: InsideCameraPose = {
  position: { x: 0, y: 14, z: 28 },
  yaw: Math.PI,
  pitch: -0.08,
};

const CORTEX_POINT_COUNT = 33_000;
const CEREBELLUM_POINT_COUNT = 3_300;
const BRAINSTEM_POINT_COUNT = 1_400;
const TOTAL_POINT_COUNT = CORTEX_POINT_COUNT + CEREBELLUM_POINT_COUNT + BRAINSTEM_POINT_COUNT;

const TRACT_COUNT = 300;
const SURFACE_TRACT_COUNT = 165;
const TRACT_SEGMENTS = 40;

export function createSeededRandom(seed = 23): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function unit3(a: [number, number, number]): [number, number, number] {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

const REGION_DIRS: [number, number, number][] = Array.from({ length: 23 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 23;
  const h = Math.sqrt(Math.max(0, 1 - y * y));
  return [h * Math.sin(i * 2.4), y, h * Math.cos(i * 2.4)] as [number, number, number];
}).sort((a, b) => Math.atan2(a[0], a[2]) - Math.atan2(b[0], b[2]));

export function brainRegion([x, y, z]: [number, number, number]): number {
  const q: [number, number, number] = [
    x + 0.08 * Math.sin(13 * y + 6 * z),
    y + 0.07 * Math.cos(15 * z + 4 * x),
    z + 0.06 * Math.sin(18 * x + 3 * y),
  ];
  let maxDot = -Infinity;
  let id = 0;
  for (let i = 0; i < REGION_DIRS.length; i++) {
    const d = dot3(q, REGION_DIRS[i]);
    if (d > maxDot) {
      maxDot = d;
      id = i;
    }
  }
  return id;
}

export function brainPoint([x, y, z]: [number, number, number]): [number, number, number] {
  const u = 17 * z + 3 * Math.sin(7 * y + 3 * x) + 2 * Math.sin(9 * x);
  const w = 18 * y + 3 * Math.cos(8 * z - 3 * x);
  const k =
    1 -
    0.07 * Math.exp(-5 * (Math.sin(u) + 0.6 * Math.cos(w)) ** 2) -
    0.045 * Math.exp(-7 * (Math.cos(w) + 0.4 * Math.sin(u)) ** 2) +
    0.022 * Math.sin(11 * x + 7 * z);
  return [
    x * 1.07 * k,
    0.16 +
      y * 0.91 * k * (1 - 0.18 * Math.exp(-100 * x * x)) +
      0.13 * z +
      0.14 * Math.max(0, -y) * Math.abs(z),
    z * 1.42 * k * (1 - 0.05 * Math.exp(-130 * x * x)),
  ];
}

export function generateBrainPointCloudData(scale = BRAIN_SCALE): {
  positions: Float32Array;
  colors: Float32Array;
  count: number;
} {
  const R = createSeededRandom(23);
  const randomDir = (): [number, number, number] => unit3([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]);

  const positions = new Float32Array(TOTAL_POINT_COUNT * 3);
  const colors = new Float32Array(TOTAL_POINT_COUNT * 3);

  // Palette constants (0..1 RGB)
  // Cortex azure #247bc8 -> cyan #38bdf8
  const cortexA = [0x24 / 255, 0x7b / 255, 0xc8 / 255] as const;
  const cortexB = [0x38 / 255, 0xbd / 255, 0xf8 / 255] as const;
  // Sparks: warm coral #fc7049 and bright cyan #91faff
  const sparkWarm = [0xfc / 255, 0x70 / 255, 0x49 / 255] as const;
  const sparkCyan = [0x91 / 255, 0xfa / 255, 0xff / 255] as const;
  // Cerebellum cobalt-indigo #3b72c4
  const cerebellumColor = [0x3b / 255, 0x72 / 255, 0xc4 / 255] as const;
  // Brainstem muted slate-blue #34628a
  const brainstemColor = [0x34 / 255, 0x62 / 255, 0x8a / 255] as const;

  let offset = 0;

  // 1. Cerebral cortex (33,000 points)
  for (let i = 0; i < CORTEX_POINT_COUNT; i++) {
    const y = 2 * R() - 1;
    const a = Math.PI * 2 * R();
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const d: [number, number, number] = [r * Math.cos(a), y, r * Math.sin(a)];
    const p = brainPoint(d);

    positions[offset] = p[0] * scale;
    positions[offset + 1] = p[1] * scale;
    positions[offset + 2] = p[2] * scale;

    const regionId = brainRegion(d);
    const isHot = R() < 0.009;
    const brightness = 0.22 + 0.78 * R();

    if (isHot) {
      const spark = R() < 0.5 ? sparkWarm : sparkCyan;
      const sparkScale = 0.75 + 0.25 * brightness;
      colors[offset] = spark[0] * sparkScale;
      colors[offset + 1] = spark[1] * sparkScale;
      colors[offset + 2] = spark[2] * sparkScale;
    } else {
      const regionBlend = 0.5 + 0.5 * Math.sin(regionId * 1.73);
      const rCol = cortexA[0] + (cortexB[0] - cortexA[0]) * regionBlend;
      const gCol = cortexA[1] + (cortexB[1] - cortexA[1]) * regionBlend;
      const bCol = cortexA[2] + (cortexB[2] - cortexA[2]) * regionBlend;
      colors[offset] = rCol * brightness;
      colors[offset + 1] = gCol * brightness;
      colors[offset + 2] = bCol * brightness;
    }

    offset += 3;
  }

  // 2. Cerebellum (3,300 points)
  for (let i = 0; i < CEREBELLUM_POINT_COUNT; i++) {
    const d = randomDir();
    positions[offset] = 0.61 * d[0] * scale;
    positions[offset + 1] = (0.36 * d[1] - 0.65) * scale;
    positions[offset + 2] = (0.53 * d[2] - 0.67) * scale;

    const brightness = 0.28 + 0.72 * R();
    colors[offset] = cerebellumColor[0] * brightness;
    colors[offset + 1] = cerebellumColor[1] * brightness;
    colors[offset + 2] = cerebellumColor[2] * brightness;

    offset += 3;
  }

  // 3. Brainstem (1,400 points)
  for (let i = 0; i < BRAINSTEM_POINT_COUNT; i++) {
    const d = randomDir();
    positions[offset] = 0.16 * d[0] * scale;
    positions[offset + 1] = (0.5 * d[1] - 0.65) * scale;
    positions[offset + 2] = (0.15 * d[2] - 0.25) * scale;

    const brightness = 0.28 + 0.72 * R();
    colors[offset] = brainstemColor[0] * brightness;
    colors[offset + 1] = brainstemColor[1] * brightness;
    colors[offset + 2] = brainstemColor[2] * brightness;

    offset += 3;
  }

  return {
    positions,
    colors,
    count: TOTAL_POINT_COUNT,
  };
}

export function generateConnectomeTractsData(scale = BRAIN_SCALE): {
  positions: Float32Array;
  colors: Float32Array;
  segmentCount: number;
} {
  const R = createSeededRandom(23 + 97);
  const randomDir = (): [number, number, number] => unit3([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]);

  const totalSegments = TRACT_COUNT * TRACT_SEGMENTS;
  const positions = new Float32Array(totalSegments * 2 * 3);
  const colors = new Float32Array(totalSegments * 2 * 3);

  // Surface tracts: #328dd7
  const surfaceColor = [0x32 / 255, 0x8d / 255, 0xd7 / 255] as const;
  // Deep white-matter tracts: #5ea2ff -> #71e9ff
  const deepBase = [0x5e / 255, 0xa2 / 255, 0xff / 255] as const;
  const deepPeak = [0x71 / 255, 0xe9 / 255, 0xff / 255] as const;

  const samplePoints = new Float32Array((TRACT_SEGMENTS + 1) * 3);
  const sampleColors = new Float32Array((TRACT_SEGMENTS + 1) * 3);

  let outOffset = 0;

  for (let i = 0; i < TRACT_COUNT; i++) {
    const d = randomDir();
    const e = randomDir();
    const a = brainPoint(d);
    const b = brainPoint(e);
    let h = randomDir();
    const isSurface = i < SURFACE_TRACT_COUNT;

    if (!isSurface) {
      const mid: [number, number, number] = [
        (a[0] + b[0]) * 0.5,
        (a[1] + b[1]) * 0.5 - 0.16,
        (a[2] + b[2]) * 0.5,
      ];
      if (dot3(h, mid) > 0) {
        h = [-h[0], -h[1], -h[2]];
      }
    }

    for (let k = 0; k <= TRACT_SEGMENTS; k++) {
      const t = k / TRACT_SEGMENTS;
      const arc = Math.sin(Math.PI * t);
      let pt: [number, number, number];

      if (isSurface) {
        const uDir = unit3([
          d[0] * (1 - t) + e[0] * t + 0.06 * Math.sin(13 * t) * arc,
          d[1] * (1 - t) + e[1] * t + 0.06 * Math.sin(13 * t + 1) * arc,
          d[2] * (1 - t) + e[2] * t + 0.06 * Math.sin(13 * t + 2) * arc,
        ]);
        pt = brainPoint(uDir);
      } else {
        const bow = 0.38 * arc;
        pt = [
          a[0] * (1 - t) + b[0] * t + h[0] * bow,
          a[1] * (1 - t) + b[1] * t + h[1] * bow,
          a[2] * (1 - t) + b[2] * t + h[2] * bow,
        ];
      }

      const sIdx = k * 3;
      samplePoints[sIdx] = pt[0] * scale;
      samplePoints[sIdx + 1] = pt[1] * scale;
      samplePoints[sIdx + 2] = pt[2] * scale;

      if (isSurface) {
        const mod = 0.72 + 0.28 * arc;
        sampleColors[sIdx] = surfaceColor[0] * mod;
        sampleColors[sIdx + 1] = surfaceColor[1] * mod;
        sampleColors[sIdx + 2] = surfaceColor[2] * mod;
      } else {
        const brighten = arc;
        sampleColors[sIdx] = deepBase[0] + (deepPeak[0] - deepBase[0]) * brighten;
        sampleColors[sIdx + 1] = deepBase[1] + (deepPeak[1] - deepBase[1]) * brighten;
        sampleColors[sIdx + 2] = deepBase[2] + (deepPeak[2] - deepBase[2]) * brighten;
      }
    }

    for (let k = 0; k < TRACT_SEGMENTS; k++) {
      const i0 = k * 3;
      const i1 = (k + 1) * 3;

      positions[outOffset] = samplePoints[i0];
      positions[outOffset + 1] = samplePoints[i0 + 1];
      positions[outOffset + 2] = samplePoints[i0 + 2];
      positions[outOffset + 3] = samplePoints[i1];
      positions[outOffset + 4] = samplePoints[i1 + 1];
      positions[outOffset + 5] = samplePoints[i1 + 2];

      colors[outOffset] = sampleColors[i0];
      colors[outOffset + 1] = sampleColors[i0 + 1];
      colors[outOffset + 2] = sampleColors[i0 + 2];
      colors[outOffset + 3] = sampleColors[i1];
      colors[outOffset + 4] = sampleColors[i1 + 1];
      colors[outOffset + 5] = sampleColors[i1 + 2];

      outOffset += 6;
    }
  }

  return {
    positions,
    colors,
    segmentCount: totalSegments,
  };
}

function createGlowTexture(three: typeof THREE): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(220, 245, 255, 0.72)');
    grad.addColorStop(0.7, 'rgba(120, 210, 255, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  const texture = new three.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function buildNeuralAtlasGroup(three: typeof THREE): NeuralAtlasBuildResult {
  const group = new three.Group();
  group.name = 'neural-atlas-brain';

  // 1. Point-cloud cortex, cerebellum, brainstem shell
  const pointData = generateBrainPointCloudData(BRAIN_SCALE);
  const pointsGeometry = new three.BufferGeometry();
  pointsGeometry.setAttribute('position', new three.BufferAttribute(pointData.positions, 3));
  pointsGeometry.setAttribute('color', new three.BufferAttribute(pointData.colors, 3));

  const glowTexture = createGlowTexture(three);
  const cortexMaterial = new three.PointsMaterial({
    ...(glowTexture ? { map: glowTexture } : {}),
    vertexColors: true,
    transparent: true,
    opacity: 0.34,
    size: 1.55,
    sizeAttenuation: true,
    blending: three.AdditiveBlending,
    depthWrite: false,
  });

  const points = new three.Points(pointsGeometry, cortexMaterial);
  points.name = 'neural-atlas-cortex';
  points.raycast = () => {};
  group.add(points);

  // 2. White-matter connectome fiber tracts
  const tractData = generateConnectomeTractsData(BRAIN_SCALE);
  const tractsGeometry = new three.BufferGeometry();
  tractsGeometry.setAttribute('position', new three.BufferAttribute(tractData.positions, 3));
  tractsGeometry.setAttribute('color', new three.BufferAttribute(tractData.colors, 3));

  const tractsMaterial = new three.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    blending: three.AdditiveBlending,
    depthWrite: false,
  });

  const tracts = new three.LineSegments(tractsGeometry, tractsMaterial);
  tracts.name = 'neural-atlas-tracts';
  tracts.raycast = () => {};
  group.add(tracts);

  const setMode = (mode: CameraMode) => {
    cortexMaterial.opacity = mode === 'inside' ? 0.42 : 0.34;
  };

  const dispose = () => {
    pointsGeometry.dispose();
    tractsGeometry.dispose();
    cortexMaterial.dispose();
    tractsMaterial.dispose();
    glowTexture?.dispose();
  };

  return {
    group,
    cortexMaterial,
    tractsMaterial,
    setMode,
    dispose,
  };
}

export function computeForwardVector(
  yaw: number,
  pitch: number
): { x: number; y: number; z: number } {
  const safeYaw = Number.isFinite(yaw) ? yaw : 0;
  const safePitch = Number.isFinite(pitch) ? pitch : 0;
  const cosPitch = Math.cos(safePitch);
  return {
    x: Math.sin(safeYaw) * cosPitch,
    y: Math.sin(safePitch),
    z: Math.cos(safeYaw) * cosPitch,
  };
}

export function computeRightVector(yaw: number): { x: number; y: number; z: number } {
  const safeYaw = Number.isFinite(yaw) ? yaw : 0;
  return {
    x: -Math.cos(safeYaw),
    y: 0,
    z: Math.sin(safeYaw),
  };
}

export function clampInsideBrain(pos: { x: number; y: number; z: number }): {
  x: number;
  y: number;
  z: number;
} {
  if (!Number.isFinite(pos.x)) pos.x = 0;
  if (!Number.isFinite(pos.y)) pos.y = 0;
  if (!Number.isFinite(pos.z)) pos.z = 0;

  const k = Math.max(
    1,
    Math.hypot(pos.x / INSIDE_BOUNDS.bx, pos.y / INSIDE_BOUNDS.by, pos.z / INSIDE_BOUNDS.bz)
  );
  if (!Number.isFinite(k)) {
    pos.x = 0;
    pos.y = 0;
    pos.z = 0;
  } else if (k > 1) {
    pos.x /= k;
    pos.y /= k;
    pos.z /= k;
  }
  return pos;
}

export function computeAnglesFromYawPitch(yaw: number, pitch: number): CameraAngles {
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) {
    return { yawDeg: 0, pitchDeg: 0 };
  }
  const rawYaw = (((yaw * 180) / Math.PI) % 360 + 360) % 360;
  const yawDeg = Math.round(rawYaw) % 360 || 0;
  const clampedPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
  const pitchDeg = Math.round((clampedPitch * 180) / Math.PI) || 0;
  return { yawDeg, pitchDeg };
}

export function computeAnglesFromDirection(dx: number, dy: number, dz: number): CameraAngles {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) {
    return { yawDeg: 0, pitchDeg: 0 };
  }
  const len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len) || len < 1e-8) {
    return { yawDeg: 0, pitchDeg: 0 };
  }
  const ny = Math.max(-1, Math.min(1, dy / len));
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.asin(ny);
  return computeAnglesFromYawPitch(yaw, pitch);
}

// =============================================================================
// Anatomical Brain Lobes, Domain Mapping & Shell Containment
// =============================================================================

const CORTICAL_CENTER = { x: 0, y: 0.16 * BRAIN_SCALE, z: 0 };
const CEREBELLUM_CENTER = {
  x: 0,
  y: -0.65 * BRAIN_SCALE,
  z: -0.67 * BRAIN_SCALE,
};
const CEREBELLUM_SEMI_AXES = {
  rx: 0.52 * BRAIN_SCALE,
  ry: 0.30 * BRAIN_SCALE,
  rz: 0.45 * BRAIN_SCALE,
};

export const BRAIN_LOBES: Record<BrainLobeId, BrainLobeDef> = {
  frontal: {
    id: 'frontal',
    name: 'Frontal Lobe',
    shortLabel: 'FRONTAL · EXECUTIVE',
    subtitle: 'Career, Finance, Relocation & Philosophy',
    color: '#38bdf8',
    center: { x: 0, y: 40, z: 102 },
    labelAnchor: { x: 0, y: 80, z: 118 },
    radii: { rx: 64, ry: 40, rz: 54 },
    cameraOffset: { x: 135, y: 55, z: 185 },
    domains: [
      'Career & Professional',
      'Finance & Wealth',
      'International Relocation',
      'Mind & Philosophy',
    ],
  },
  temporal: {
    id: 'temporal',
    name: 'Temporal Lobe',
    shortLabel: 'TEMPORAL · MEMORY & MEDIA',
    subtitle: 'Cinema, Series, Literature & Audio',
    color: '#a78bfa',
    center: { x: -78, y: 6, z: 18 },
    labelAnchor: { x: -94, y: 42, z: 22 },
    radii: { rx: 42, ry: 32, rz: 52 },
    cameraOffset: { x: -195, y: 40, z: 120 },
    domains: ['Media & Entertainment'],
  },
  parietal: {
    id: 'parietal',
    name: 'Parietal Lobe',
    shortLabel: 'PARIETAL · SPATIAL & TRAVEL',
    subtitle: 'Travel, Destinations & Geography',
    color: '#34d399',
    center: { x: 0, y: 74, z: -46 },
    labelAnchor: { x: 0, y: 102, z: -50 },
    radii: { rx: 58, ry: 28, rz: 44 },
    cameraOffset: { x: 155, y: 125, z: -140 },
    domains: ['Travel & Places'],
  },
  occipital: {
    id: 'occipital',
    name: 'Occipital Lobe',
    shortLabel: 'OCCIPITAL · VISUAL & OPTICS',
    subtitle: 'Photography, Optics & Creative Vision',
    color: '#fb923c',
    center: { x: 0, y: 18, z: -124 },
    labelAnchor: { x: 0, y: 52, z: -134 },
    radii: { rx: 52, ry: 32, rz: 42 },
    cameraOffset: { x: 135, y: 45, z: -185 },
    domains: ['Photography'],
  },
  limbic: {
    id: 'limbic',
    name: 'Limbic Core',
    shortLabel: 'LIMBIC · SOCIAL & TASTE',
    subtitle: 'Relationships, Emotions & Food Preferences',
    color: '#f472b6',
    center: { x: 52, y: 16, z: 10 },
    labelAnchor: { x: 64, y: 50, z: 14 },
    radii: { rx: 40, ry: 32, rz: 44 },
    cameraOffset: { x: 190, y: 55, z: 120 },
    domains: ['Dating & Relationships', 'Food Preferences'],
  },
  cerebellum: {
    id: 'cerebellum',
    name: 'Cerebellum',
    shortLabel: 'CEREBELLUM · BODY & HABITS',
    subtitle: 'Health, Strength Training & Athletics',
    color: '#60a5fa',
    center: { x: 0, y: -107, z: -110 },
    labelAnchor: { x: 0, y: -76, z: -110 },
    radii: { rx: 60, ry: 34, rz: 52 },
    cameraOffset: { x: 145, y: -45, z: -175 },
    domains: ['Health & Fitness'],
  },
};

export const BRAIN_LOBE_LIST: BrainLobeDef[] = [
  BRAIN_LOBES.frontal,
  BRAIN_LOBES.temporal,
  BRAIN_LOBES.parietal,
  BRAIN_LOBES.occipital,
  BRAIN_LOBES.limbic,
  BRAIN_LOBES.cerebellum,
];

const DOMAIN_NAME_TO_LOBE: Record<string, BrainLobeId> = {
  'career & professional': 'frontal',
  career: 'frontal',
  'finance & wealth': 'frontal',
  finance: 'frontal',
  finances: 'frontal',
  'international relocation': 'frontal',
  relocation: 'frontal',
  'mind & philosophy': 'frontal',
  mindset: 'frontal',
  philosophy: 'frontal',
  'media & entertainment': 'temporal',
  media: 'temporal',
  entertainment: 'temporal',
  'travel & places': 'parietal',
  travel: 'parietal',
  photography: 'occipital',
  'photography & filmmaking': 'occipital',
  'dating & relationships': 'limbic',
  dating: 'limbic',
  relationships: 'limbic',
  'food preferences': 'limbic',
  food: 'limbic',
  'health & fitness': 'cerebellum',
  health: 'cerebellum',
  fitness: 'cerebellum',
  'gym & fitness': 'cerebellum',
};

const CANONICAL_DOMAIN_EXACT_TO_LOBE: Record<string, BrainLobeId> = {
  'career & professional': 'frontal',
  'finance & wealth': 'frontal',
  'international relocation': 'frontal',
  'mind & philosophy': 'frontal',
  'media & entertainment': 'temporal',
  'travel & places': 'parietal',
  photography: 'occipital',
  'dating & relationships': 'limbic',
  'food preferences': 'limbic',
  'health & fitness': 'cerebellum',
};

const ENTITY_TYPE_TO_LOBE: Record<string, BrainLobeId> = {
  person: 'limbic',
  restaurant: 'limbic',
  dish: 'limbic',
  movie: 'temporal',
  show: 'temporal',
  book: 'temporal',
  place: 'parietal',
  item: 'occipital',
  school: 'frontal',
  org: 'frontal',
  event: 'frontal',
  period: 'frontal',
  other: 'frontal',
};

export function mapEntityToBrainLobe(input: {
  name?: string;
  type?: string;
  isUser?: boolean;
  isDomainHub?: boolean;
  domainName?: string;
}): BrainLobeId {
  if (input.isUser) {
    return 'limbic';
  }

  if (input.domainName) {
    const normDomain = input.domainName.toLowerCase().trim();
    const mapped = DOMAIN_NAME_TO_LOBE[normDomain];
    if (mapped) return mapped;
  }

  if (input.name) {
    const normName = input.name.toLowerCase().trim();
    const exact = CANONICAL_DOMAIN_EXACT_TO_LOBE[normName];
    if (exact) return exact;
    if (input.isDomainHub) {
      const aliasMapped = DOMAIN_NAME_TO_LOBE[normName];
      if (aliasMapped) return aliasMapped;
    }
  }

  if (input.type) {
    const normType = input.type.toLowerCase().trim();
    const typeMapped = ENTITY_TYPE_TO_LOBE[normType];
    if (typeMapped) return typeMapped;
  }

  return 'frontal';
}

export function getBrainShellPoint(
  dir: [number, number, number],
  scale = BRAIN_SCALE
): { x: number; y: number; z: number } {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : BRAIN_SCALE;
  const dx = dir[0];
  const dy = dir[1];
  const dz = dir[2];
  const len =
    Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz)
      ? Math.hypot(dx, dy, dz)
      : 0;
  const u: [number, number, number] =
    len > 1e-8 ? [dx / len, dy / len, dz / len] : [0, 1, 0];
  const pt = brainPoint(u);
  return {
    x: pt[0] * safeScale,
    y: pt[1] * safeScale,
    z: pt[2] * safeScale,
  };
}

function isInsideCerebellumEllipsoid(
  pos: { x: number; y: number; z: number },
  maxShellRatio: number
): boolean {
  const ratioScale = maxShellRatio / 0.85;
  if (!Number.isFinite(ratioScale) || ratioScale <= 0) return false;
  const norm = Math.hypot(
    (pos.x - CEREBELLUM_CENTER.x) / (CEREBELLUM_SEMI_AXES.rx * ratioScale),
    (pos.y - CEREBELLUM_CENTER.y) / (CEREBELLUM_SEMI_AXES.ry * ratioScale),
    (pos.z - CEREBELLUM_CENTER.z) / (CEREBELLUM_SEMI_AXES.rz * ratioScale)
  );
  return Number.isFinite(norm) && norm <= 1;
}

function isInsideCortexShell(
  pos: { x: number; y: number; z: number },
  maxShellRatio: number
): boolean {
  const dx = pos.x - CORTICAL_CENTER.x;
  const dy = pos.y - CORTICAL_CENTER.y;
  const dz = pos.z - CORTICAL_CENTER.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(dist)) return false;
  if (dist < 1e-6) return true;

  const shell = getBrainShellPoint([dx / dist, dy / dist, dz / dist], BRAIN_SCALE);
  const shellDist = Math.hypot(
    shell.x - CORTICAL_CENTER.x,
    shell.y - CORTICAL_CENTER.y,
    shell.z - CORTICAL_CENTER.z
  );
  if (!Number.isFinite(shellDist) || shellDist < 1e-6) return false;
  return dist <= maxShellRatio * shellDist;
}

export function isInsideBrainShell(
  pos: { x: number; y: number; z: number },
  lobeId?: BrainLobeId,
  maxShellRatio = 0.85
): boolean {
  if (
    !pos ||
    !Number.isFinite(pos.x) ||
    !Number.isFinite(pos.y) ||
    !Number.isFinite(pos.z) ||
    !Number.isFinite(maxShellRatio) ||
    maxShellRatio <= 0
  ) {
    return false;
  }

  if (lobeId === 'cerebellum') {
    return isInsideCerebellumEllipsoid(pos, maxShellRatio);
  }
  if (lobeId !== undefined) {
    return isInsideCortexShell(pos, maxShellRatio);
  }
  return (
    isInsideCortexShell(pos, maxShellRatio) ||
    isInsideCerebellumEllipsoid(pos, maxShellRatio)
  );
}

export function clampPointToBrainShell(
  pos: { x: number; y: number; z: number },
  lobeId?: BrainLobeId,
  maxShellRatio = 0.84
): { x: number; y: number; z: number } {
  if (!Number.isFinite(pos.x)) pos.x = 0;
  if (!Number.isFinite(pos.y)) pos.y = 0;
  if (!Number.isFinite(pos.z)) pos.z = 0;

  const safeRatio =
    Number.isFinite(maxShellRatio) && maxShellRatio > 0 ? maxShellRatio : 0.84;

  if (lobeId === 'cerebellum') {
    const ratioScale = (safeRatio / 0.85) * (1 - 1e-5);
    const rx = CEREBELLUM_SEMI_AXES.rx * ratioScale;
    const ry = CEREBELLUM_SEMI_AXES.ry * ratioScale;
    const rz = CEREBELLUM_SEMI_AXES.rz * ratioScale;
    const dx = pos.x - CEREBELLUM_CENTER.x;
    const dy = pos.y - CEREBELLUM_CENTER.y;
    const dz = pos.z - CEREBELLUM_CENTER.z;
    const norm = Math.hypot(dx / rx, dy / ry, dz / rz);
    if (!Number.isFinite(norm)) {
      pos.x = CEREBELLUM_CENTER.x;
      pos.y = CEREBELLUM_CENTER.y;
      pos.z = CEREBELLUM_CENTER.z;
    } else if (norm > 1) {
      pos.x = CEREBELLUM_CENTER.x + dx / norm;
      pos.y = CEREBELLUM_CENTER.y + dy / norm;
      pos.z = CEREBELLUM_CENTER.z + dz / norm;
    }
    return pos;
  }

  if (lobeId === undefined && isInsideBrainShell(pos, undefined, safeRatio)) {
    return pos;
  }

  const dx = pos.x - CORTICAL_CENTER.x;
  const dy = pos.y - CORTICAL_CENTER.y;
  const dz = pos.z - CORTICAL_CENTER.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(dist)) {
    pos.x = CORTICAL_CENTER.x;
    pos.y = CORTICAL_CENTER.y;
    pos.z = CORTICAL_CENTER.z;
    return pos;
  }
  if (dist < 1e-6) {
    return pos;
  }

  const shell = getBrainShellPoint([dx / dist, dy / dist, dz / dist], BRAIN_SCALE);
  const shellDist = Math.hypot(
    shell.x - CORTICAL_CENTER.x,
    shell.y - CORTICAL_CENTER.y,
    shell.z - CORTICAL_CENTER.z
  );
  const maxAllowed = safeRatio * shellDist * (1 - 1e-5);
  if (Number.isFinite(maxAllowed) && dist > maxAllowed) {
    const scaleFactor = maxAllowed / dist;
    pos.x = CORTICAL_CENTER.x + dx * scaleFactor;
    pos.y = CORTICAL_CENTER.y + dy * scaleFactor;
    pos.z = CORTICAL_CENTER.z + dz * scaleFactor;
  }
  return pos;
}

export function clampNodeToBrainLobe(
  pos: { x: number; y: number; z: number },
  lobeId: BrainLobeId,
  role: 'user' | 'hub' | 'category' | 'leaf'
): { x: number; y: number; z: number } {
  if (role === 'user') {
    pos.x = 0;
    pos.y = 0;
    pos.z = 0;
    return pos;
  }

  const lobe = BRAIN_LOBES[lobeId] ?? BRAIN_LOBES.frontal;
  if (!Number.isFinite(pos.x)) pos.x = lobe.center.x;
  if (!Number.isFinite(pos.y)) pos.y = lobe.center.y;
  if (!Number.isFinite(pos.z)) pos.z = lobe.center.z;

  const roleScale = role === 'hub' ? 0.55 : role === 'category' ? 0.85 : 1.0;
  const rx = lobe.radii.rx * roleScale;
  const ry = lobe.radii.ry * roleScale;
  const rz = lobe.radii.rz * roleScale;

  const dx = pos.x - lobe.center.x;
  const dy = pos.y - lobe.center.y;
  const dz = pos.z - lobe.center.z;
  const norm = Math.hypot(dx / rx, dy / ry, dz / rz);

  if (!Number.isFinite(norm)) {
    pos.x = lobe.center.x;
    pos.y = lobe.center.y;
    pos.z = lobe.center.z;
  } else if (norm > 1) {
    pos.x = lobe.center.x + dx / norm;
    pos.y = lobe.center.y + dy / norm;
    pos.z = lobe.center.z + dz / norm;
  }

  return clampPointToBrainShell(pos, lobe.id, 0.84);
}
