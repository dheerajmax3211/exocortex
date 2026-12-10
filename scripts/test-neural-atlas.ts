import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BRAIN_LOBES,
  BRAIN_LOBE_LIST,
  BRAIN_SCALE,
  DEFAULT_INSIDE_POSE,
  DEFAULT_ORBIT_CAMERA,
  INSIDE_BOUNDS,
  MAX_PITCH,
  brainPoint,
  brainRegion,
  buildNeuralAtlasGroup,
  clampInsideBrain,
  clampNodeToBrainLobe,
  clampPointToBrainShell,
  computeAnglesFromDirection,
  computeAnglesFromYawPitch,
  computeForwardVector,
  computeRightVector,
  createSeededRandom,
  generateBrainPointCloudData,
  generateConnectomeTractsData,
  getBrainShellPoint,
  isInsideBrainShell,
  mapEntityToBrainLobe,
  type BrainLobeId,
} from '../src/lib/graph/neural-atlas';

function approxEqual(actual: number, expected: number, eps = 1e-5, label = ''): void {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
    `${label ? `${label}: ` : ''}expected ${actual} to be within ${eps} of ${expected}`
  );
}

function runTest(name: string, fn: () => void): void {
  fn();
  console.log(`✅ ${name}`);
}

function main(): void {
  console.log('🧪 Running Neural-Atlas Black-Box Acceptance & Unit Test Suite...\n');

  // 1. Seeded PRNG determinism
  runTest('createSeededRandom(23) is deterministic, bounded in [0, 1), and seed-sensitive', () => {
    const r1 = createSeededRandom(23);
    const r2 = createSeededRandom(23);
    const rOther = createSeededRandom(99);

    let differsFromOther = false;
    for (let i = 0; i < 500; i++) {
      const a = r1();
      const b = r2();
      const c = rOther();
      assert.equal(a, b, `PRNG mismatch at index ${i}`);
      assert.ok(Number.isFinite(a) && a >= 0 && a < 1, `PRNG out of [0,1) at index ${i}: ${a}`);
      if (a !== c) differsFromOther = true;
    }
    assert.ok(differsFromOther, 'Different seeds should produce distinct sequences');
  });

  // 2. Parametric brainPoint & brainRegion contracts
  runTest('brainPoint produces finite coordinates, left/right symmetry, longitudinal fissure, and gyri/sulci modulation', () => {
    const midlineTop = brainPoint([0, 1, 0]);
    for (const v of midlineTop) assert.ok(Number.isFinite(v), 'midlineTop coordinate must be finite');
    assert.equal(midlineTop[0], 0, 'Midline x=0 must map to px=0');

    // Left/right hemisphere sign & gross envelope symmetry
    const invLen = 1 / Math.hypot(0.8, 0.2, 0.3);
    const rightPt = brainPoint([0.8 * invLen, 0.2 * invLen, 0.3 * invLen]);
    const leftPt = brainPoint([-0.8 * invLen, 0.2 * invLen, 0.3 * invLen]);
    assert.ok(rightPt[0] > 0, `Right hemisphere sample should have px > 0, got ${rightPt[0]}`);
    assert.ok(leftPt[0] < 0, `Left hemisphere sample should have px < 0, got ${leftPt[0]}`);
    assert.ok(
      Math.abs(Math.abs(rightPt[0]) - Math.abs(leftPt[0])) < 0.15,
      `Hemisphere lateral extents should be roughly symmetric: ${rightPt[0]} vs ${leftPt[0]}`
    );

    // Longitudinal fissure indentation near x = 0 at superior crown
    const paraRight = brainPoint([0.35, Math.sqrt(1 - 0.35 * 0.35), 0]);
    const paraLeft = brainPoint([-0.35, Math.sqrt(1 - 0.35 * 0.35), 0]);
    assert.ok(
      midlineTop[1] < paraRight[1] - 0.05 && midlineTop[1] < paraLeft[1] - 0.05,
      `Expected superior longitudinal fissure indentation at x=0: midY=${midlineTop[1]}, paraRightY=${paraRight[1]}, paraLeftY=${paraLeft[1]}`
    );

    // Gyri/sulci modulation: radial values along a meridian should vary (non-flat k)
    const radii: number[] = [];
    for (let i = 0; i < 64; i++) {
      const theta = (i / 64) * Math.PI - Math.PI / 2;
      const p = brainPoint([Math.cos(theta) * 0.7, Math.sin(theta), Math.cos(theta) * Math.sqrt(1 - 0.49)]);
      for (const v of p) assert.ok(Number.isFinite(v), 'meridian coordinate must be finite');
      radii.push(Math.hypot(p[0], p[1] - 0.16, p[2]));
    }
    const minR = Math.min(...radii);
    const maxR = Math.max(...radii);
    assert.ok(maxR - minR > 0.1, `Expected cortical gyri/sulci & lobe radius variation, got span ${maxR - minR}`);

    // brainRegion covers valid integer region IDs [0..22]
    for (const dir of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as [number, number, number][]) {
      const id = brainRegion(dir);
      assert.ok(Number.isInteger(id) && id >= 0 && id < 23, `Invalid brainRegion id: ${id}`);
    }
  });

  // 3. Point cloud generation
  runTest('generateBrainPointCloudData produces exact 37,700 vertices, valid cerebellum/brainstem bounds, and [0,1] colors', () => {
    const data1 = generateBrainPointCloudData(BRAIN_SCALE);
    const data2 = generateBrainPointCloudData(BRAIN_SCALE);

    const EXPECTED_POINTS = 37_700;
    const EXPECTED_FLOATS = EXPECTED_POINTS * 3;

    assert.equal(data1.count, EXPECTED_POINTS);
    assert.equal(data1.positions.length, EXPECTED_FLOATS);
    assert.equal(data1.colors.length, EXPECTED_FLOATS);
    assert.deepEqual(data1.positions, data2.positions, 'Point cloud positions must be deterministic');
    assert.deepEqual(data1.colors, data2.colors, 'Point cloud colors must be deterministic');

    for (let i = 0; i < EXPECTED_FLOATS; i++) {
      assert.ok(Number.isFinite(data1.positions[i]), `Position NaN/Inf at float ${i}`);
      const c = data1.colors[i];
      assert.ok(Number.isFinite(c) && c >= 0 && c <= 1, `Color out of [0,1] at float ${i}: ${c}`);
    }

    // Cortex bounds (0 .. 32,999): AP elongation > lateral width
    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let p = 0; p < 33_000; p++) {
      const idx = p * 3;
      maxAbsX = Math.max(maxAbsX, Math.abs(data1.positions[idx]));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(data1.positions[idx + 2]));
    }
    assert.ok(maxAbsZ > maxAbsX, `Expected anterior-posterior elongation (${maxAbsZ} > ${maxAbsX})`);

    // Cerebellum bounds (33,000 .. 36,299)
    for (let p = 33_000; p < 36_300; p++) {
      const idx = p * 3;
      const x = data1.positions[idx];
      const y = data1.positions[idx + 1];
      const z = data1.positions[idx + 2];
      assert.ok(Math.abs(x) <= 0.62 * BRAIN_SCALE, `Cerebellum x out of bounds: ${x}`);
      assert.ok(
        y >= -1.02 * BRAIN_SCALE && y <= -0.28 * BRAIN_SCALE,
        `Cerebellum y out of inferior bounds: ${y}`
      );
      assert.ok(
        z >= -1.21 * BRAIN_SCALE && z <= -0.13 * BRAIN_SCALE,
        `Cerebellum z out of posterior bounds: ${z}`
      );
    }

    // Brainstem bounds (36,300 .. 37,699)
    for (let p = 36_300; p < 37_700; p++) {
      const idx = p * 3;
      const x = data1.positions[idx];
      const y = data1.positions[idx + 1];
      const z = data1.positions[idx + 2];
      assert.ok(Math.abs(x) <= 0.17 * BRAIN_SCALE, `Brainstem x out of narrow bounds: ${x}`);
      assert.ok(
        y >= -1.16 * BRAIN_SCALE && y <= -0.14 * BRAIN_SCALE,
        `Brainstem y out of vertical bounds: ${y}`
      );
      assert.ok(
        z >= -0.41 * BRAIN_SCALE && z <= -0.09 * BRAIN_SCALE,
        `Brainstem z out of posterior bounds: ${z}`
      );
    }
  });

  // 4. Connectome tracts generation
  runTest('generateConnectomeTractsData produces exact 72,000 floats and deep tracts bow inward without exploding', () => {
    const tracts = generateConnectomeTractsData(BRAIN_SCALE);
    const TRACT_COUNT = 300;
    const SEGMENTS = 40;
    const EXPECTED_SEGMENTS = TRACT_COUNT * SEGMENTS; // 12,000
    const EXPECTED_FLOATS = EXPECTED_SEGMENTS * 2 * 3; // 72,000

    assert.equal(tracts.segmentCount, EXPECTED_SEGMENTS);
    assert.equal(tracts.positions.length, EXPECTED_FLOATS);
    assert.equal(tracts.colors.length, EXPECTED_FLOATS);

    for (let i = 0; i < EXPECTED_FLOATS; i++) {
      assert.ok(Number.isFinite(tracts.positions[i]), `Tract position NaN/Inf at ${i}`);
      const c = tracts.colors[i];
      assert.ok(Number.isFinite(c) && c >= 0 && c <= 1, `Tract color out of [0,1] at ${i}: ${c}`);
    }

    const floatsPerTract = SEGMENTS * 2 * 3;
    let surfaceMidRadiusSum = 0;
    let deepMidRadiusSum = 0;
    let deepEndpointRadiusSum = 0;

    for (let t = 0; t < TRACT_COUNT; t++) {
      const base = t * floatsPerTract;

      // Verify polyline continuity across consecutive segments
      for (let k = 0; k < SEGMENTS - 1; k++) {
        const segEnd = base + k * 6 + 3;
        const nextStart = base + (k + 1) * 6;
        approxEqual(tracts.positions[segEnd], tracts.positions[nextStart], 1e-4, `tract ${t} seg ${k} x`);
        approxEqual(tracts.positions[segEnd + 1], tracts.positions[nextStart + 1], 1e-4, `tract ${t} seg ${k} y`);
        approxEqual(tracts.positions[segEnd + 2], tracts.positions[nextStart + 2], 1e-4, `tract ${t} seg ${k} z`);
      }

      // Check containment bounds across all vertices of deep tracts (t >= 165)
      if (t >= 165) {
        for (let k = 0; k < SEGMENTS; k++) {
          for (let v = 0; v < 2; v++) {
            const idx = base + k * 6 + v * 3;
            const x = tracts.positions[idx];
            const y = tracts.positions[idx + 1];
            const z = tracts.positions[idx + 2];
            assert.ok(
              Math.abs(x) <= 1.25 * BRAIN_SCALE &&
                y >= -1.25 * BRAIN_SCALE &&
                y <= 1.35 * BRAIN_SCALE &&
                Math.abs(z) <= 1.55 * BRAIN_SCALE,
              `Deep tract ${t} vertex exploded outward: (${x}, ${y}, ${z})`
            );
          }
        }
      }

      // Compare midpoint radius relative to cortical center (0, 0.16 * scale, 0)
      const cy = 0.16 * BRAIN_SCALE;
      const midIdx = base + (SEGMENTS / 2) * 6;
      const midR = Math.hypot(
        tracts.positions[midIdx],
        tracts.positions[midIdx + 1] - cy,
        tracts.positions[midIdx + 2]
      );

      if (t < 165) {
        surfaceMidRadiusSum += midR;
      } else {
        deepMidRadiusSum += midR;
        const startR = Math.hypot(
          tracts.positions[base],
          tracts.positions[base + 1] - cy,
          tracts.positions[base + 2]
        );
        const endIdx = base + (SEGMENTS - 1) * 6 + 3;
        const endR = Math.hypot(
          tracts.positions[endIdx],
          tracts.positions[endIdx + 1] - cy,
          tracts.positions[endIdx + 2]
        );
        deepEndpointRadiusSum += (startR + endR) * 0.5;
      }
    }

    const avgSurfaceMidR = surfaceMidRadiusSum / 165;
    const avgDeepMidR = deepMidRadiusSum / (TRACT_COUNT - 165);
    const avgDeepEndR = deepEndpointRadiusSum / (TRACT_COUNT - 165);

    assert.ok(
      avgDeepMidR < avgDeepEndR,
      `Deep tracts should bow inward on average (midR=${avgDeepMidR.toFixed(2)} < endR=${avgDeepEndR.toFixed(2)})`
    );
    assert.ok(
      avgDeepMidR < avgSurfaceMidR,
      `Deep tracts should travel deeper inside brain than surface tracts (deepMidR=${avgDeepMidR.toFixed(2)} < surfaceMidR=${avgSurfaceMidR.toFixed(2)})`
    );
  });

  // 5. buildNeuralAtlasGroup in Node (SSR safety, raycast no-op, mode opacity, dispose)
  runTest('buildNeuralAtlasGroup(THREE) is SSR-safe in Node, disables raycast, updates mode opacity, and disposes cleanly', () => {
    assert.equal(typeof document, 'undefined', 'Test should run in Node without DOM document');

    const atlas = buildNeuralAtlasGroup(THREE);
    assert.ok(atlas.group instanceof THREE.Group, 'Expected THREE.Group');

    const pointsObj = atlas.group.children.find((c): c is THREE.Points => c instanceof THREE.Points);
    const linesObj = atlas.group.children.find((c): c is THREE.LineSegments => c instanceof THREE.LineSegments);

    assert.ok(pointsObj, 'Expected a THREE.Points child for cortex shell');
    assert.ok(linesObj, 'Expected a THREE.LineSegments child for connectome tracts');

    assert.equal(pointsObj.geometry.getAttribute('position').count, 37_700);
    assert.equal(linesObj.geometry.getAttribute('position').count, 24_000);

    // Raycast must be a no-op on both Points and LineSegments so graph nodes remain interactive
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 500), new THREE.Vector3(0, 0, -1));
    const hits: THREE.Intersection[] = [];
    pointsObj.raycast(raycaster, hits);
    linesObj.raycast(raycaster, hits);
    assert.equal(hits.length, 0, 'Atlas Points and LineSegments raycast must produce zero intersections');

    // Mode opacity toggles
    approxEqual(atlas.cortexMaterial.opacity, 0.34, 1e-6, 'initial orbit opacity');
    atlas.setMode('inside');
    approxEqual(atlas.cortexMaterial.opacity, 0.42, 1e-6, 'inside opacity');
    atlas.setMode('orbit');
    approxEqual(atlas.cortexMaterial.opacity, 0.34, 1e-6, 'restored orbit opacity');

    // Clean dispose in Node without CanvasTexture
    assert.doesNotThrow(() => atlas.dispose());
  });

  // 6. Right-handed camera math & containment contracts
  runTest('Right-handed camera vectors, ellipsoid clamp, and angle readout guards match spec', () => {
    // Default poses sanity
    assert.ok(DEFAULT_ORBIT_CAMERA.position.x > 0 && DEFAULT_ORBIT_CAMERA.position.z > 0);
    assert.deepEqual(DEFAULT_ORBIT_CAMERA.target, { x: 0, y: 0, z: 0 });
    assert.ok(Math.abs(DEFAULT_INSIDE_POSE.pitch) <= MAX_PITCH);

    // Forward vector
    const f0 = computeForwardVector(0, 0);
    approxEqual(f0.x, 0, 1e-6, 'f0.x');
    approxEqual(f0.y, 0, 1e-6, 'f0.y');
    approxEqual(f0.z, 1, 1e-6, 'f0.z');

    const f90 = computeForwardVector(Math.PI / 2, 0);
    approxEqual(f90.x, 1, 1e-6, 'f90.x');
    approxEqual(f90.y, 0, 1e-6, 'f90.y');
    approxEqual(f90.z, 0, 1e-6, 'f90.z');

    const f180 = computeForwardVector(Math.PI, 0);
    approxEqual(f180.x, 0, 1e-6, 'f180.x');
    approxEqual(f180.y, 0, 1e-6, 'f180.y');
    approxEqual(f180.z, -1, 1e-6, 'f180.z');

    // Right vector (right-handed screen right = normalize(forward_xz x up))
    const r0 = computeRightVector(0);
    approxEqual(r0.x, -1, 1e-6, 'r0.x');
    approxEqual(r0.y, 0, 1e-6, 'r0.y');
    approxEqual(r0.z, 0, 1e-6, 'r0.z');

    const r90 = computeRightVector(Math.PI / 2);
    approxEqual(r90.x, 0, 1e-6, 'r90.x');
    approxEqual(r90.y, 0, 1e-6, 'r90.y');
    approxEqual(r90.z, 1, 1e-6, 'r90.z');

    for (const yaw of [-2.4, -0.5, 0, 0.73, Math.PI, 5.1]) {
      const f = computeForwardVector(yaw, 0);
      const r = computeRightVector(yaw);
      const dot = f.x * r.x + f.y * r.y + f.z * r.z;
      approxEqual(dot, 0, 1e-6, `forward/right orthogonality at yaw=${yaw}`);
      approxEqual(Math.hypot(r.x, r.y, r.z), 1, 1e-6, `right unit length at yaw=${yaw}`);
      // Cross product forward x up = (-f.z, 0, f.x) == r
      approxEqual(-f.z, r.x, 1e-6, `right-handed cross x at yaw=${yaw}`);
      approxEqual(f.x, r.z, 1e-6, `right-handed cross z at yaw=${yaw}`);
    }

    // Ellipsoid clampInsideBrain
    const inside = clampInsideBrain({ x: 10, y: -15, z: 25 });
    assert.deepEqual(inside, { x: 10, y: -15, z: 25 });

    const outside = clampInsideBrain({ x: 500, y: -400, z: 600 });
    const normEllipsoid = Math.hypot(
      outside.x / INSIDE_BOUNDS.bx,
      outside.y / INSIDE_BOUNDS.by,
      outside.z / INSIDE_BOUNDS.bz
    );
    assert.ok(normEllipsoid <= 1 + 1e-5, `Clamped position exceeded ellipsoid: ${normEllipsoid}`);
    assert.ok(outside.x > 0 && outside.y < 0 && outside.z > 0, 'Clamping must preserve octant direction');

    // computeAnglesFromYawPitch: yawDeg in [0, 359] and no -0
    const wrapNear360 = computeAnglesFromYawPitch(2 * Math.PI - 1e-5, -1e-6);
    assert.equal(wrapNear360.yawDeg, 0, '359.999° must round and wrap to 0°');
    assert.ok(!Object.is(wrapNear360.yawDeg, -0), 'yawDeg must not be -0');
    assert.ok(!Object.is(wrapNear360.pitchDeg, -0), 'pitchDeg must not be -0');

    const negYaw = computeAnglesFromYawPitch(-Math.PI / 2, 0.5);
    assert.equal(negYaw.yawDeg, 270);
    assert.equal(negYaw.pitchDeg, Math.round((0.5 * 180) / Math.PI));

    for (let deg = -720; deg <= 720; deg += 17) {
      const a = computeAnglesFromYawPitch((deg * Math.PI) / 180, 0);
      assert.ok(
        Number.isInteger(a.yawDeg) && a.yawDeg >= 0 && a.yawDeg <= 359,
        `yawDeg out of [0,359] for ${deg}: ${a.yawDeg}`
      );
    }

    const overPitch = computeAnglesFromYawPitch(0, 10);
    assert.equal(overPitch.pitchDeg, 90);
    const underPitch = computeAnglesFromYawPitch(0, -10);
    assert.equal(underPitch.pitchDeg, -90);

    // computeAnglesFromDirection: 0-vector guard + cardinal directions + round-trip
    assert.deepEqual(computeAnglesFromDirection(0, 0, 0), { yawDeg: 0, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(0, 0, 1), { yawDeg: 0, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(1, 0, 0), { yawDeg: 90, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(0, 0, -1), { yawDeg: 180, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(-1, 0, 0), { yawDeg: 270, pitchDeg: 0 });
    assert.equal(computeAnglesFromDirection(0, 5, 0).pitchDeg, 90);
    assert.equal(computeAnglesFromDirection(0, -5, 0).pitchDeg, -90);

    const sampleYaw = 2.15;
    const samplePitch = -0.35;
    const fwd = computeForwardVector(sampleYaw, samplePitch);
    assert.deepEqual(
      computeAnglesFromDirection(fwd.x, fwd.y, fwd.z),
      computeAnglesFromYawPitch(sampleYaw, samplePitch)
    );

    // Extreme poles ±MAX_PITCH and yawDeg boundary rounding
    const fwdMaxPitch = computeForwardVector(0.75, MAX_PITCH);
    const fwdMinPitch = computeForwardVector(0.75, -MAX_PITCH);
    assert.equal(
      computeAnglesFromDirection(fwdMaxPitch.x, fwdMaxPitch.y, fwdMaxPitch.z).pitchDeg,
      Math.round((MAX_PITCH * 180) / Math.PI)
    );
    assert.equal(
      computeAnglesFromDirection(fwdMinPitch.x, fwdMinPitch.y, fwdMinPitch.z).pitchDeg,
      Math.round((-MAX_PITCH * 180) / Math.PI)
    );
    assert.equal(computeAnglesFromYawPitch((359.99 * Math.PI) / 180, 0).yawDeg, 0);
    assert.equal(computeAnglesFromYawPitch((-0.01 * Math.PI) / 180, 0).yawDeg, 0);
    assert.equal(computeAnglesFromYawPitch((359.49 * Math.PI) / 180, 0).yawDeg, 359);
    assert.equal(computeAnglesFromYawPitch((-0.51 * Math.PI) / 180, 0).yawDeg, 359);
  });

  // 7. Regression: non-finite (NaN / ±Infinity) guards in camera math & brain containment
  runTest('Regression: clampInsideBrain, camera vectors, and angle helpers stay finite on NaN / ±Infinity inputs', () => {
    for (const badPos of [
      { x: NaN, y: 0, z: 0 },
      { x: Infinity, y: 0, z: 0 },
      { x: -Infinity, y: 10, z: 0 },
      { x: 10, y: Infinity, z: -Infinity },
    ]) {
      const clamped = clampInsideBrain({ ...badPos });
      assert.ok(
        Number.isFinite(clamped.x) && Number.isFinite(clamped.y) && Number.isFinite(clamped.z),
        `clampInsideBrain(${JSON.stringify(badPos)}) produced non-finite output: ${JSON.stringify(clamped)}`
      );
      const norm = Math.hypot(
        clamped.x / INSIDE_BOUNDS.bx,
        clamped.y / INSIDE_BOUNDS.by,
        clamped.z / INSIDE_BOUNDS.bz
      );
      assert.ok(norm <= 1 + 1e-5, `clampInsideBrain exceeded bounds: ${norm}`);
    }

    for (const badScalar of [NaN, Infinity, -Infinity]) {
      const fwd = computeForwardVector(badScalar, 0);
      assert.ok(
        Number.isFinite(fwd.x) && Number.isFinite(fwd.y) && Number.isFinite(fwd.z),
        `computeForwardVector(${badScalar}, 0) produced non-finite vector: ${JSON.stringify(fwd)}`
      );
      const fwdPitch = computeForwardVector(0, badScalar);
      assert.ok(
        Number.isFinite(fwdPitch.x) && Number.isFinite(fwdPitch.y) && Number.isFinite(fwdPitch.z),
        `computeForwardVector(0, ${badScalar}) produced non-finite vector: ${JSON.stringify(fwdPitch)}`
      );
      const right = computeRightVector(badScalar);
      assert.ok(
        Number.isFinite(right.x) && Number.isFinite(right.y) && Number.isFinite(right.z),
        `computeRightVector(${badScalar}) produced non-finite vector: ${JSON.stringify(right)}`
      );
    }

    assert.deepEqual(computeAnglesFromDirection(NaN, 1, 0), { yawDeg: 0, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(Infinity, 0, 0), { yawDeg: 0, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(Infinity, Infinity, 0), { yawDeg: 0, pitchDeg: 0 });
    assert.deepEqual(computeAnglesFromDirection(0, -Infinity, 0), { yawDeg: 0, pitchDeg: 0 });
  });

  // 8. Anatomical Brain Lobes: centers, labelAnchors, inscribed ellipsoids, and shell containment
  runTest('All 6 anatomical lobes (centers, labelAnchors, inscribed radii) lie strictly inside brain shell', () => {
    const expectedIds: BrainLobeId[] = [
      'frontal',
      'temporal',
      'parietal',
      'occipital',
      'limbic',
      'cerebellum',
    ];
    assert.equal(BRAIN_LOBE_LIST.length, 6);
    assert.deepEqual(
      BRAIN_LOBE_LIST.map((l) => l.id),
      expectedIds
    );

    const coveredDomains = new Set<string>();
    for (const lobe of BRAIN_LOBE_LIST) {
      assert.equal(BRAIN_LOBES[lobe.id], lobe);
      for (const dom of lobe.domains) coveredDomains.add(dom);

      assert.ok(
        isInsideBrainShell(lobe.center, lobe.id, 0.84),
        `Lobe ${lobe.id} center must be inside its shell`
      );
      assert.ok(
        isInsideBrainShell(lobe.center),
        `Lobe ${lobe.id} center must be inside brain shell even when lobeId is omitted`
      );
      assert.ok(
        isInsideBrainShell(lobe.labelAnchor, lobe.id, 0.84),
        `Lobe ${lobe.id} labelAnchor must be inside its shell`
      );
      assert.ok(
        isInsideBrainShell(lobe.labelAnchor),
        `Lobe ${lobe.id} labelAnchor must be inside brain shell even when lobeId is omitted`
      );

      // Sample points on inscribed lobe ellipsoid surface (axis poles + diagonals)
      const dirs: [number, number, number][] = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
        [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)],
        [-1 / Math.sqrt(3), -1 / Math.sqrt(3), -1 / Math.sqrt(3)],
      ];
      for (const d of dirs) {
        const pt = {
          x: lobe.center.x + d[0] * lobe.radii.rx,
          y: lobe.center.y + d[1] * lobe.radii.ry,
          z: lobe.center.z + d[2] * lobe.radii.rz,
        };
        assert.ok(
          isInsideBrainShell(pt, lobe.id, 0.84),
          `Lobe ${lobe.id} ellipsoid sample ${JSON.stringify(pt)} poked outside brain shell`
        );
      }
    }

    assert.equal(coveredDomains.size, 10, 'All 10 canonical DOMAIN_HUBS must be mapped across lobes');

    // Cortical center & zero-distance guards
    const corticalCenter = { x: 0, y: 0.16 * BRAIN_SCALE, z: 0 };
    assert.ok(isInsideBrainShell(corticalCenter), 'Cortical center must be inside shell');
    assert.ok(isInsideBrainShell(corticalCenter, 'frontal'), 'Cortical center must be inside frontal cortex');
    assert.ok(isInsideBrainShell({ x: 0, y: 0, z: 0 }), 'Origin must be inside shell');

    // Non-finite and far-outside guards
    for (const bad of [
      { x: NaN, y: 0, z: 0 },
      { x: 0, y: Infinity, z: 0 },
      { x: 0, y: 0, z: -Infinity },
      { x: 1000, y: 0, z: 0 },
      { x: 0, y: -1000, z: -1000 },
    ]) {
      assert.equal(
        isInsideBrainShell(bad),
        false,
        `isInsideBrainShell(${JSON.stringify(bad)}) must be false`
      );
      assert.equal(
        isInsideBrainShell(bad, 'cerebellum'),
        false,
        `isInsideBrainShell(${JSON.stringify(bad)}, 'cerebellum') must be false`
      );
    }

    // getBrainShellPoint sanity + degenerate input guards
    const ant = getBrainShellPoint([0, 0, 2]);
    const antRef = brainPoint([0, 0, 1]);
    approxEqual(ant.x, antRef[0] * BRAIN_SCALE, 1e-5);
    approxEqual(ant.y, antRef[1] * BRAIN_SCALE, 1e-5);
    approxEqual(ant.z, antRef[2] * BRAIN_SCALE, 1e-5);
    const zeroDirShell = getBrainShellPoint([0, 0, 0]);
    assert.ok(
      Number.isFinite(zeroDirShell.x) &&
        Number.isFinite(zeroDirShell.y) &&
        Number.isFinite(zeroDirShell.z),
      'getBrainShellPoint([0,0,0]) must stay finite'
    );
    const nanDirShell = getBrainShellPoint([NaN, 1, 0]);
    assert.ok(
      Number.isFinite(nanDirShell.x) &&
        Number.isFinite(nanDirShell.y) &&
        Number.isFinite(nanDirShell.z),
      'getBrainShellPoint([NaN,1,0]) must stay finite'
    );
  });

  // 9. Lobe clamping & shell clamping invariants across extreme and non-finite inputs
  runTest('clampPointToBrainShell & clampNodeToBrainLobe keep all lobes/roles finite and inside brain shell', () => {
    const extremeInputs = [
      { x: 1000, y: 1000, z: 1000 },
      { x: -1000, y: -1000, z: -1000 },
      { x: 1000, y: -1000, z: 1000 },
      { x: -1000, y: 1000, z: -1000 },
      { x: NaN, y: 10, z: -20 },
      { x: 0, y: Infinity, z: -Infinity },
      { x: 0, y: 0.16 * BRAIN_SCALE, z: 0 }, // exact cortical center (dist = 0)
      { x: 0, y: -0.65 * BRAIN_SCALE, z: -0.67 * BRAIN_SCALE }, // exact cerebellum center
    ];

    for (const lobe of BRAIN_LOBE_LIST) {
      // User node always anchors at origin
      for (const raw of extremeInputs) {
        const userPos = clampNodeToBrainLobe({ ...raw }, lobe.id, 'user');
        assert.deepEqual(userPos, { x: 0, y: 0, z: 0 });
      }

      for (const role of ['hub', 'category', 'leaf'] as const) {
        const roleScale = role === 'hub' ? 0.55 : role === 'category' ? 0.85 : 1.0;
        for (const raw of extremeInputs) {
          const pos = clampNodeToBrainLobe({ ...raw }, lobe.id, role);
          assert.ok(
            Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z),
            `Non-finite result for ${lobe.id}/${role} from ${JSON.stringify(raw)}`
          );
          assert.ok(
            isInsideBrainShell(pos, lobe.id, 0.84),
            `Clamped ${lobe.id}/${role} outside 0.84 shell: ${JSON.stringify(pos)}`
          );
          assert.ok(
            isInsideBrainShell(pos, lobe.id),
            `Clamped ${lobe.id}/${role} outside default shell: ${JSON.stringify(pos)}`
          );
          assert.ok(
            isInsideBrainShell(pos),
            `Clamped ${lobe.id}/${role} outside brain when lobeId omitted: ${JSON.stringify(pos)}`
          );

          const lobeNorm = Math.hypot(
            (pos.x - lobe.center.x) / (lobe.radii.rx * roleScale),
            (pos.y - lobe.center.y) / (lobe.radii.ry * roleScale),
            (pos.z - lobe.center.z) / (lobe.radii.rz * roleScale)
          );
          assert.ok(
            lobeNorm <= 1 + 1e-4,
            `Clamped ${lobe.id}/${role} exceeded role-scaled lobe radii (norm=${lobeNorm})`
          );
        }
      }

      // Direct clampPointToBrainShell checks
      for (const raw of extremeInputs) {
        const shellClamped = clampPointToBrainShell({ ...raw }, lobe.id, 0.84);
        assert.ok(
          Number.isFinite(shellClamped.x) &&
            Number.isFinite(shellClamped.y) &&
            Number.isFinite(shellClamped.z)
        );
        assert.ok(
          isInsideBrainShell(shellClamped, lobe.id, 0.84),
          `clampPointToBrainShell failed 0.84 check for ${lobe.id}: ${JSON.stringify(shellClamped)}`
        );
      }
    }

    // Omitting lobeId preserves valid cerebellum center
    const cereCenter = { ...BRAIN_LOBES.cerebellum.center };
    const untouched = clampPointToBrainShell({ ...cereCenter });
    approxEqual(untouched.x, cereCenter.x, 1e-6);
    approxEqual(untouched.y, cereCenter.y, 1e-6);
    approxEqual(untouched.z, cereCenter.z, 1e-6);
  });

  // 10. Canonical domain hub and entity type -> BrainLobeId mapping
  runTest('mapEntityToBrainLobe maps all 10 DOMAIN_HUBS and all entity types deterministically', () => {
    const expectedDomains: Record<string, BrainLobeId> = {
      'Career & Professional': 'frontal',
      'Finance & Wealth': 'frontal',
      'International Relocation': 'frontal',
      'Mind & Philosophy': 'frontal',
      'Media & Entertainment': 'temporal',
      'Travel & Places': 'parietal',
      Photography: 'occipital',
      'Dating & Relationships': 'limbic',
      'Food Preferences': 'limbic',
      'Health & Fitness': 'cerebellum',
    };

    for (const [domain, expectedLobe] of Object.entries(expectedDomains)) {
      assert.equal(
        mapEntityToBrainLobe({ name: domain, isDomainHub: true }),
        expectedLobe,
        `Domain hub "${domain}" must map to ${expectedLobe}`
      );
      assert.equal(
        mapEntityToBrainLobe({ name: 'Some Leaf', type: 'other', domainName: domain }),
        expectedLobe,
        `Leaf under domainName "${domain}" must inherit ${expectedLobe}`
      );
    }

    const expectedTypes: Record<string, BrainLobeId> = {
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

    for (const [type, expectedLobe] of Object.entries(expectedTypes)) {
      assert.equal(
        mapEntityToBrainLobe({ name: `Test ${type}`, type }),
        expectedLobe,
        `Entity type "${type}" fallback must map to ${expectedLobe}`
      );
    }

    assert.equal(mapEntityToBrainLobe({ name: 'Me', isUser: true }), 'limbic');
  });

  console.log('\n🎉 ALL NEURAL-ATLAS BLACK-BOX TESTS PASSED!');
}

main();
