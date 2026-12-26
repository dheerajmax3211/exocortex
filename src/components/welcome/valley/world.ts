/**
 * Paints the valley. Everything visible is a brush stroke: a small quad with a place in the valley
 * and a second place on the surface of a brain, so one can turn into the other.
 */
import { clamp01, mix, smooth, type Vec3 } from './story'

export const GROUP = { land: 0, trees: 1, house: 2, people: 3, water: 4 } as const

export interface Strokes {
  count: number
  pos: Float32Array
  /** Length is brightness on the brain: folds are darker than ridges. */
  brainNormal: Float32Array
  normal: Float32Array
  color: Float32Array
  brain: Float32Array
  /** random, random, angle, group */
  rand: Float32Array
  size: Float32Array
}

export interface Solid {
  pos: Float32Array
  normal: Float32Array
  color: Float32Array
  group: Float32Array
}

export function mulberry(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ---------- noise ---------- */

const hash3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1640531527)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise(x: number, y: number, z = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const s = (t: number) => t * t * (3 - 2 * t)
  const u = s(x - xi), v = s(y - yi), w = s(z - zi)
  const plane = (k: number) =>
    mix(mix(hash3(xi, yi, k), hash3(xi + 1, yi, k), u), mix(hash3(xi, yi + 1, k), hash3(xi + 1, yi + 1, k), u), v)
  return mix(plane(zi), plane(zi + 1), w)
}

export const fbm = (x: number, y: number, z = 0) =>
  noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.16

/* ---------- ground ---------- */

export const LAKE = { x: -30, z: 13, rx: 21, rz: 13 }
const lakeDistance = (x: number, z: number) =>
  Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) + (noise(x * 0.12, z * 0.12) - 0.5) * 0.25

/** Bends away from the house to the gate, and off toward the visitor. */
const pathX = (z: number) => 3 + Math.sin((z - 6) * 0.075) * 9 * smooth(6, 30, z)

export function groundHeight(x: number, z: number): number {
  const back = smooth(8, 150, -z)
  const ridge = 1 - Math.abs(noise(x * 0.016 + 9, z * 0.013 + 4) * 2 - 1)
  let h = 1.6 + (fbm(x * 0.035, z * 0.035) - 0.5) * 6
  h += back * (7 + ridge * 34)
  h += smooth(26, 110, Math.abs(x)) * (7 + 20 * fbm(x * 0.022 + 40, z * 0.022)) * smooth(70, 0, z)
  h = mix(h, 2, smooth(17, 8, Math.hypot(x * 0.8, z - 1)))
  h = mix(h, 1.1, smooth(9, 2, Math.abs(x - pathX(z))) * smooth(4, 14, z) * 0.85)
  return mix(h, -1.6, smooth(1.2, 0.82, lakeDistance(x, z)))
}

export function groundNormal(x: number, z: number, e = 0.6): Vec3 {
  const dx = groundHeight(x - e, z) - groundHeight(x + e, z)
  const dz = groundHeight(x, z - e) - groundHeight(x, z + e)
  const l = Math.hypot(dx, 2 * e, dz)
  return [dx / l, (2 * e) / l, dz / l]
}

const rgb = (h: string): Vec3 => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

const C = {
  meadow: rgb('#8fbf4d'), moss: rgb('#3d8f5c'), teal: rgb('#1f7a74'), far: rgb('#4a86ab'), violet: rgb('#7f79bd'),
  straw: rgb('#e2c65a'), earth: rgb('#d98a5b'), earthLight: rgb('#f3b98a'),
  coffee: rgb('#1e6b4b'), coffeeLight: rgb('#4fa662'),
  marigold: rgb('#ffb01f'), pink: rgb('#f0568f'), white: rgb('#fff3df'), lilac: rgb('#a58cf0'),
  flame: rgb('#f2442c'), flameLight: rgb('#ff8a2b'), flameDeep: rgb('#b81f3f'), leaf: rgb('#4d9a4a'), bark: rgb('#6b4a4f'), barkLight: rgb('#a57a68'),
  oak: rgb('#2f7f63'), oakLight: rgb('#86b85c'), palm: rgb('#3f9a55'),
  lake: rgb('#3b9fc0'), lakeDeep: rgb('#1d6a9e'), glint: rgb('#fbe3b4'), reed: rgb('#5aa06a'),
  wall: rgb('#fdeed6'), wallShade: rgb('#c9b8dc'), roof: rgb('#d8502f'), roofDark: rgb('#9c2f3f'), roofLight: rgb('#ff8a57'),
  wood: rgb('#7a3f3a'), door: rgb('#138a8f'), window: rgb('#ffc34a'), floor: rgb('#c2574a'),
}

function groundColor(x: number, z: number, r: number): Vec3 {
  const h = groundHeight(x, z)
  const patch = fbm(x * 0.06 + 3, z * 0.06)
  let c = mix3(C.moss, C.meadow, smooth(0.36, 0.62, patch + (r - 0.5) * 0.25))
  if (r > 0.93) c = C.straw
  const far = smooth(35, 150, -z + Math.abs(x) * 0.35)
  c = mix3(c, mix3(C.teal, C.far, smooth(0.3, 0.75, patch + h * 0.004)), smooth(0, 0.55, far))
  c = mix3(c, C.violet, smooth(0.55, 1, far) * 0.75)
  const path = smooth(2.1, 1.1, Math.abs(x - pathX(z)) + (r - 0.5) * 0.8) * smooth(5, 8, z)
  c = mix3(c, r > 0.5 ? C.earthLight : C.earth, path)
  return mix3(c, C.reed, smooth(1.35, 1.15, lakeDistance(x, z)) * 0.5)
}

/* ---------- the brain ---------- */

export interface BrainPoint { p: Vec3; n: Vec3; shade: number }

export function brainPoint(rnd: () => number): BrainPoint {
  const pick = rnd()
  const y0 = rnd() * 2 - 1
  const a = rnd() * Math.PI * 2
  const s = Math.sqrt(1 - y0 * y0)
  const d: Vec3 = [Math.cos(a) * s, y0, Math.sin(a) * s]

  if (pick < 0.075) {
    // Cerebellum: tucked under the back, with fine level ridges.
    const band = Math.abs(Math.sin(d[1] * 17 + d[0] * 1.5))
    return {
      p: [d[0] * 0.47 * (0.97 + band * 0.05), -0.5 + d[1] * 0.25, -0.62 + d[2] * 0.33],
      n: d, shade: 0.42 + band * 0.7,
    }
  }
  if (pick < 0.095) {
    const t = rnd()
    const w = mix(0.17, 0.09, t)
    return { p: [Math.cos(a) * w, mix(-0.42, -1.02, t), -0.24 - t * 0.2 + Math.sin(a) * w], n: [Math.cos(a), 0, Math.sin(a)], shade: 0.75 }
  }

  const warp = fbm(d[0] * 2.4 + 5, d[1] * 2.4, d[2] * 2.4) * 5.2
  const side = d[0] < 0 ? 11 : 0
  // Long winding folds: the zero lines of a warped wave become the grooves.
  const wave = Math.sin(d[1] * 12 + warp * 2.6 + side) * 0.62 + Math.sin(d[2] * 14 - warp * 2.2 + side) * 0.62 * (1 - smooth(0.55, 0.9, Math.abs(d[2])) * 0.6) + Math.sin(d[0] * 15 + warp * 2) * 0.5 * smooth(0.5, 0.85, Math.abs(d[2]))
  const fold = smooth(0, 0.5, Math.abs(wave))
  let r = 0.945 + fold * 0.075
  const top = smooth(-0.35, 0.25, d[1])
  const fissure = Math.exp(-((d[0] / 0.07) ** 2)) * top
  r -= fissure * 0.24
  const sylvian = Math.exp(-(((d[1] + 0.2 - d[2] * 0.22) / 0.06) ** 2)) * smooth(0.45, 0.75, Math.abs(d[0])) * smooth(-0.5, -0.1, d[2])
  r -= sylvian * 0.09
  const p: Vec3 = [d[0] * 0.74 * r, d[1] * 0.74 * r, d[2] * 1.02 * r]
  if (p[1] < -0.3) p[1] = -0.3 + (p[1] + 0.3) * 0.5
  p[1] += 0.05 * Math.cos(p[2] * 2.2)
  p[0] *= 1 - 0.16 * smooth(0.2, 1, d[2])
  const n: Vec3 = [d[0] / 0.74, d[1] / 0.74, d[2] / 1.02]
  const l = Math.hypot(...n)
  return { p, n: [n[0] / l, n[1] / l, n[2] / l], shade: (0.3 + fold * 0.82) * (1 - fissure * 0.65) * (1 - sylvian * 0.6) }
}

/* ---------- painting ---------- */

export const HOUSE_Y = 2

interface Tree { x: number; z: number; kind: 'oak' | 'palm' | 'round'; h: number }

export function buildWorld(budget: number): { strokes: Strokes; solid: Solid } {
  const rnd = mulberry(20090714)
  const cap = Math.ceil(budget * 1.15)
  const out: number[][] = []
  const put = (p: Vec3, n: Vec3, c: Vec3, w: number, h: number, angle: number, group: number) => {
    if (out.length < cap) out.push([...p, ...n, ...c, w, h, angle, group])
  }
  const solid: { pos: number[]; normal: number[]; color: number[]; group: number[] } = { pos: [], normal: [], color: [], group: [] }
  const tri = (a: Vec3, b: Vec3, c: Vec3, na: Vec3, nb: Vec3, nc: Vec3, col: [Vec3, Vec3, Vec3], group: number) => {
    solid.pos.push(...a, ...b, ...c)
    solid.normal.push(...na, ...nb, ...nc)
    solid.color.push(...col[0], ...col[1], ...col[2])
    solid.group.push(group, group, group)
  }
  const k = budget / 190000
  const n = (count: number) => Math.round(count * k)
  // Fewer strokes on small devices, so each is a little bigger.
  const grow = Math.pow(1 / k, 0.42)

  // Under-painting for the ground, so no sky shows between strokes.
  const half = 190
  const N = 110
  const gx = (i: number) => { const t = (i / N) * 2 - 1; return Math.sign(t) * Math.pow(Math.abs(t), 1.7) * half }
  const gz = (j: number) => { const t = j / N; return 74 - Math.pow(t, 1.35) * 270 }
  const vert = (i: number, j: number) => {
    const x = gx(i), z = gz(j)
    return { p: [x, groundHeight(x, z) - 0.12, z] as Vec3, n: groundNormal(x, z, 1.2), c: mix3(groundColor(x, z, 0.3), C.teal, 0.25) }
  }
  const grid = Array.from({ length: N + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => vert(i, j)))
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const [a, b, c, d] = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
    tri(a.p, b.p, c.p, a.n, b.n, c.n, [a.c, b.c, c.c], GROUP.land)
    tri(a.p, c.p, d.p, a.n, c.n, d.n, [a.c, c.c, d.c], GROUP.land)
  }
  const quad = (o: Vec3, u: Vec3, v: Vec3, normal: Vec3, c: Vec3, group: number) => {
    const at = (s: number, t: number): Vec3 => [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t]
    tri(at(0, 0), at(1, 0), at(1, 1), normal, normal, normal, [c, c, c], group)
    tri(at(0, 0), at(1, 1), at(0, 1), normal, normal, normal, [c, c, c], group)
  }
  const blob = (x: number, y: number, z: number, rx: number, ry: number, c: Vec3, group: number) => {
    const at = (i: number, j: number): Vec3 => {
      const t = (i / 7) * Math.PI * 2, f = (j / 4) * Math.PI
      return [Math.cos(t) * Math.sin(f), Math.cos(f), Math.sin(t) * Math.sin(f)]
    }
    const w = (d: Vec3): Vec3 => [x + d[0] * rx, y + d[1] * ry, z + d[2] * rx]
    for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) {
      const [a, b, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      tri(w(a), w(b), w(d), a, b, d, [c, c, c], group)
      tri(w(a), w(d), w(e), a, d, e, [c, c, c], group)
    }
  }

  /* House */
  const Y = HOUSE_Y
  const plank = (o: Vec3, u: Vec3, v: Vec3, normal: Vec3, count: number, w: number, h: number, angle: number, color: (s: number, t: number, r: number) => Vec3 | null, under?: Vec3) => {
    if (under) quad([o[0] - normal[0] * 0.06, o[1] - normal[1] * 0.06, o[2] - normal[2] * 0.06], u, v, normal, under, GROUP.house)
    for (let i = 0; i < n(count); i++) {
      const s = rnd(), t = rnd()
      const c = color(s, t, rnd())
      if (!c) continue
      put([o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t], normal, c, w * grow * (0.7 + rnd() * 0.6), h * grow * (0.7 + rnd() * 0.6), angle + (rnd() - 0.5) * 0.35, GROUP.house)
    }
  }
  const front = (s: number, t: number, r: number): Vec3 => {
    const x = s * 10
    if (Math.abs(x - 5) < 0.62 && t < 0.74) return r > 0.85 ? C.window : C.door
    for (const wx of [1.9, 8.1]) {
      if (Math.abs(x - wx) < 0.72 && t > 0.3 && t < 0.76) return Math.abs(x - wx) < 0.06 || Math.abs(t - 0.53) < 0.02 ? C.wood : C.window
      if (Math.abs(x - wx) < 1.05 && t > 0.28 && t < 0.79) return C.door
    }
    return r > 0.86 ? C.wallShade : C.wall
  }
  plank([-5, Y, 1.6], [10, 0, 0], [0, 3.4, 0], [0, 0, 1], 5200, 0.3, 0.1, 0, front, C.wall)
  plank([-5, Y, -4.4], [0, 0, 6], [0, 3.4, 0], [-1, 0, 0], 1500, 0.4, 0.14, 0, (_, __, r) => (r > 0.6 ? C.wallShade : C.wall), C.wallShade)
  plank([5, Y, -4.4], [0, 0, 6], [0, 3.4, 0], [1, 0, 0], 1500, 0.4, 0.14, 0, (_, __, r) => (r > 0.6 ? C.wallShade : C.wall), C.wallShade)
  // Gable ends
  for (const side of [-1, 1]) {
    tri([5 * side, Y + 3.4, -4.4], [5 * side, Y + 3.4, 1.6], [5 * side, Y + 6.1, -1.4], [side, 0, 0], [side, 0, 0], [side, 0, 0], [C.wallShade, C.wallShade, C.wallShade], GROUP.house)
    for (let i = 0; i < n(700); i++) {
      const t = rnd(), s = (rnd() * 2 - 1) * (1 - t)
      put([5.03 * side, Y + 3.4 + t * 2.7, -1.4 + s * 3], [side, 0, 0], rnd() > 0.6 ? C.wallShade : C.wall, 0.4 * grow, 0.14 * grow, 0, GROUP.house)
    }
  }
  const tiles = (_: number, t: number, r: number): Vec3 => {
    const row = (t * 15) % 1
    return row < 0.24 ? C.roofDark : r > 0.78 ? C.roofLight : C.roof
  }
  plank([-5.9, Y + 2.55, 3.05], [11.8, 0, 0], [0, 3.75, -4.45], [0, 0.76, 0.65], 6800, 0.36, 0.13, 0, tiles, C.roofDark)
  plank([-5.9, Y + 2.55, -5.9], [11.8, 0, 0], [0, 3.75, 4.45], [0, 0.76, -0.65], 1500, 0.5, 0.18, 0, tiles, C.roofDark)
  // Verandah: roof, floor, posts, steps
  plank([-5.7, Y + 2.35, 6.3], [11.4, 0, 0], [0, 0.75, -3.4], [0, 0.95, 0.3], 3600, 0.34, 0.12, 0, tiles, C.roofDark)
  plank([-5.4, Y + 0.32, 5.9], [10.8, 0, 0], [0, 0, -4.3], [0, 1, 0], 1500, 0.45, 0.12, 0, (_, __, r) => (r > 0.7 ? C.roofLight : C.floor), C.floor)
  plank([-5.4, Y - 0.3, 5.92], [10.8, 0, 0], [0, 0.62, 0], [0, 0, 1], 900, 0.4, 0.13, 0, (_, __, r) => (r > 0.7 ? C.wallShade : C.wall), C.wallShade)
  for (const x of [-5.1, -2.6, 2.6, 5.1]) {
    quad([x - 0.11, Y + 0.3, 5.7], [0.22, 0, 0], [0, 2.2, 0], [0, 0, 1], C.wood, GROUP.house)
    for (let i = 0; i < n(230); i++) put([x + (rnd() - 0.5) * 0.24, Y + 0.3 + rnd() * 2.15, 5.78], [0, 0, 1], rnd() > 0.7 ? C.earth : C.wood, 0.1 * grow, 0.34 * grow, (rnd() - 0.5) * 0.15, GROUP.house)
  }
  for (let st = 0; st < 3; st++) for (let i = 0; i < n(170); i++) {
    put([-0.0 + (rnd() - 0.5) * 2.6, Y + 0.12 - st * 0.2, 6.1 + st * 0.42 + rnd() * 0.3], [0, 0.9, 0.4], rnd() > 0.5 ? C.floor : C.earthLight, 0.34 * grow, 0.1 * grow, 0, GROUP.house)
  }

  /* Three people on the verandah, with coffee */
  const cloud = (c: Vec3, r: Vec3, count: number, colors: Vec3[], w: number, h: number, group: number, angle = 0) => {
    for (let i = 0; i < n(count); i++) {
      const y = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - y * y)
      const d: Vec3 = [Math.cos(t) * s, y, Math.sin(t) * s]
      put([c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], d, colors[Math.floor(rnd() * colors.length)], w * grow * (0.7 + rnd() * 0.6), h * grow, angle + (rnd() - 0.5) * 0.9, group)
    }
    if (r[0] > 0.1) blob(c[0], c[1], c[2], r[0] * 0.86, r[1] * 0.88, colors[0], group)
  }
  const person = (x: number, z: number, scale: number, cloth: Vec3[], hair: Vec3[], skin: Vec3[], face: number) => {
    const y = Y + 0.34
    cloud([x, y + 0.92 * scale, z], [0.3 * scale, 0.46 * scale, 0.24 * scale], 620, cloth, 0.13, 0.06, GROUP.people, 1.2)
    cloud([x + face * 0.1, y + 0.5 * scale, z + 0.3 * scale], [0.31 * scale, 0.17 * scale, 0.42 * scale], 420, cloth, 0.14, 0.06, GROUP.people)
    cloud([x + face * 0.07, y + 0.24 * scale, z + 0.62 * scale], [0.21 * scale, 0.26 * scale, 0.1 * scale], 220, cloth, 0.06, 0.13, GROUP.people)
    cloud([x + face * 0.05, y + 1.56 * scale, z + 0.03], [0.19 * scale, 0.22 * scale, 0.19 * scale], 330, skin, 0.08, 0.05, GROUP.people)
    cloud([x - face * 0.03, y + 1.65 * scale, z - 0.06], [0.22 * scale, 0.21 * scale, 0.2 * scale], 330, hair, 0.1, 0.045, GROUP.people)
    cloud([x + face * 0.27, y + 0.98 * scale, z + 0.3], [0.22 * scale, 0.07, 0.09], 130, skin, 0.09, 0.045, GROUP.people)
    cloud([x + face * 0.5, y + 1.04 * scale, z + 0.36], [0.055, 0.08, 0.055], 60, [C.white, C.glint], 0.06, 0.05, GROUP.people)
  }
  const skin = [rgb('#b9744a'), rgb('#c98258'), rgb('#a9653f')]
  person(-1.35, 4.1, 1, [rgb('#d92f7a'), rgb('#f0568f'), rgb('#b01f6c'), C.marigold], [rgb('#f1ece8'), rgb('#cfc8d6')], skin, 1)
  person(0.35, 3.9, 1.04, [rgb('#2a6fd0'), rgb('#4b93ea'), rgb('#1f52a8')], [rgb('#2a1c2e'), rgb('#43304a')], skin, -1)
  person(1.7, 4.1, 0.94, [rgb('#ffc02e'), rgb('#ffd662'), rgb('#ee9a1c')], [rgb('#2a1c2e'), rgb('#503a4c')], skin, -1)
  quad([-2.5, Y + 0.72, 3.55], [5.2, 0, 0], [0, 0, 0.8], [0, 1, 0], C.wood, GROUP.house)
  for (let i = 0; i < n(420); i++) put([-2.5 + rnd() * 5.2, Y + 0.68 + rnd() * 0.12, 3.6 + rnd() * 0.8], [0, 1, 0.3], rnd() > 0.5 ? C.wood : C.barkLight, 0.36 * grow, 0.07 * grow, 0, GROUP.house)

  /* The flame tree beside the house */
  const TX = 9.6, TZ = -1.6
  const limb = (a: Vec3, b: Vec3, ra: number, rb: number, count: number) => {
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0])
    for (let i = 0; i < n(count); i++) {
      const t = rnd(), w = rnd() * Math.PI * 2, r = mix(ra, rb, t)
      const d: Vec3 = [Math.cos(w), 0, Math.sin(w)]
      put([mix(a[0], b[0], t) + d[0] * r, mix(a[1], b[1], t), mix(a[2], b[2], t) + d[2] * r], d, rnd() > 0.6 ? C.barkLight : C.bark, 0.55 * grow, 0.13 * grow, dir + (rnd() - 0.5) * 0.3, GROUP.trees)
    }
    for (let t = 0; t <= 1; t += 0.2) blob(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(ra, rb, t) * 0.9, ra > 0.5 ? 1 : 0.3, C.bark, GROUP.trees)
  }
  const ty = groundHeight(TX, TZ)
  limb([TX, ty - 0.3, TZ], [TX - 0.3, ty + 4.2, TZ], 0.72, 0.42, 900)
  const canopy: Array<[number, number, number, number]> = [
    [-3.6, 6.4, 0.6, 2.2], [-1.4, 7.8, -0.6, 2.6], [1.4, 8.2, 0.4, 2.7], [4, 7, 0, 2.3], [5.9, 5.8, 0.8, 1.7], [-5.4, 5.5, 1, 1.5], [0.2, 6.6, 2.2, 2.1], [2.8, 6.4, 2, 1.9], [0, 9.4, 0, 1.8], [-2.6, 6.2, -2.2, 1.9], [3, 6.8, -2.4, 2],
  ]
  for (const [x, y, z, r] of canopy) {
    limb([TX - 0.2, ty + 3.6, TZ], [TX + x * 0.8, ty + y - r * 0.4, TZ + z * 0.8], 0.26, 0.09, 130)
    blob(TX + x, ty + y, TZ + z, r * 0.84, r * 0.58, C.flameDeep, GROUP.trees)
    for (let i = 0; i < n(1050); i++) {
      const v = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - v * v), rr = r * (0.82 + rnd() * 0.3)
      const d: Vec3 = [Math.cos(t) * s, v, Math.sin(t) * s]
      const q = rnd() + v * 0.28
      put([TX + x + d[0] * rr, ty + y + d[1] * rr * 0.7, TZ + z + d[2] * rr], d, q > 0.86 ? C.flameLight : q > 0.2 ? C.flame : q > 0.04 ? C.leaf : C.flameDeep, 0.4 * grow * (0.6 + rnd() * 0.8), 0.2 * grow, rnd() * Math.PI, GROUP.trees)
    }
  }
  for (let i = 0; i < n(700); i++) {
    const r = 6.6 * Math.sqrt(rnd()), t = rnd() * 6.28, x = TX + Math.cos(t) * r, z = TZ + 1 + Math.sin(t) * r
    if (Math.abs(x) < 5.8 && z < 6.4) continue
    put([x, groundHeight(x, z) + 0.08, z], [0, 1, 0], rnd() > 0.4 ? C.flame : C.flameLight, 0.24 * grow, 0.11 * grow, (rnd() - 0.5) * 0.8, GROUP.trees)
  }

  /* Other trees */
  const trees: Tree[] = []
  for (let tries = 0; trees.length < 120 && tries < 4000; tries++) {
    const x = (rnd() * 2 - 1) * 95, z = 26 - Math.pow(rnd(), 0.8) * 135
    if (Math.hypot(x - 2, z) < 17 || lakeDistance(x, z) < 1.22 || Math.abs(x - pathX(z)) < 4) continue
    if (z > 8 && Math.abs(x) < 17) continue
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.6)) continue
    const near = lakeDistance(x, z) < 1.9
    trees.push({ x, z, kind: near && rnd() > 0.35 ? 'palm' : rnd() > 0.42 ? 'oak' : 'round', h: 6 + rnd() * 5 })
  }
  for (const t of trees) {
    const y = groundHeight(t.x, t.z)
    const lod = mix(1, 0.42, smooth(10, 90, -t.z)), big = mix(1, 1.55, smooth(10, 90, -t.z)) * grow
    if (t.kind === 'palm') {
      const lean = (rnd() - 0.5) * 2.4
      const hx = (q: number) => t.x + lean * q * q
      for (let i = 0; i < n(90 * lod); i++) { const q = rnd(); put([hx(q) + (rnd() - 0.5) * 0.22, y + q * t.h, t.z], [0, 0.3, 1], rnd() > 0.5 ? C.barkLight : C.bark, 0.16 * big, 0.5 * big, 0, GROUP.trees) }
      for (let f = 0; f < 11; f++) {
        const a = (f / 11) * 6.28 + rnd() * 0.4, len = 2.5 + rnd()
        for (let i = 0; i < n(26 * lod); i++) {
          const q = rnd()
          put([hx(1) + Math.cos(a) * len * q, y + t.h + Math.sin(q * 2.4) * 0.8 - q * q * 1.6, t.z + Math.sin(a) * len * q], [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], rnd() > 0.7 ? C.oakLight : C.palm, 0.62 * big, 0.12 * big, Math.cos(a) > 0 ? -0.5 : 0.5, GROUP.trees)
        }
      }
      continue
    }
    const tall = t.kind === 'oak'
    const rx = tall ? 1.35 : 2.4, ry = tall ? t.h * 0.42 : 1.9, cy = y + (tall ? t.h * 0.66 : 3.3)
    blob(t.x, cy, t.z, rx * 0.8, ry * 0.86, mix3(C.oak, C.teal, 0.55), GROUP.trees)
    for (let i = 0; i < n(26 * lod); i++) put([t.x + (rnd() - 0.5) * 0.24, y + rnd() * (cy - y), t.z], [0, 0, 1], rnd() > 0.6 ? C.barkLight : C.bark, 0.14 * big, 0.6 * big, 0, GROUP.trees)
    for (let i = 0; i < n((tall ? 210 : 260) * lod); i++) {
      const v = rnd() * 2 - 1, a = rnd() * 6.28, s = Math.sqrt(1 - v * v), rr = 0.84 + rnd() * 0.32
      const d: Vec3 = [Math.cos(a) * s, v, Math.sin(a) * s]
      const q = rnd() + v * 0.35
      put([t.x + d[0] * rx * rr, cy + d[1] * ry * rr, t.z + d[2] * rx * rr], d, q > 0.78 ? C.oakLight : q > 0.12 ? C.oak : C.teal, 0.56 * big * (0.6 + rnd() * 0.8), 0.24 * big, tall ? 1.25 + (rnd() - 0.5) * 0.9 : rnd() * 3.14, GROUP.trees)
    }
  }

  /* Coffee in rows along the slopes */
  for (let row = 0; row < 15; row++) for (let i = -30; i <= 30; i++) {
    const x = i * 2.9 + (row % 2) * 1.4 + (rnd() - 0.5) * 0.5
    const z = -13 - row * 3.6 - Math.sin(x * 0.07 + 1) * 4
    if (Math.abs(x) > 80 || noise(x * 0.04 + 20, z * 0.04) < 0.36 || lakeDistance(x, z) < 1.3) continue
    const y = groundHeight(x, z), r = 1.05 + rnd() * 0.3
    for (let j = 0; j < n(mix(46, 24, row / 15)); j++) {
      const v = rnd(), a = rnd() * 6.28, s = Math.sqrt(1 - v * v)
      const d: Vec3 = [Math.cos(a) * s, v, Math.sin(a) * s]
      put([x + d[0] * r, y + d[1] * r * 0.95, z + d[2] * r], d, rnd() + v * 0.4 > 0.95 ? C.coffeeLight : rnd() > 0.985 ? C.flame : C.coffee, 0.5 * grow, 0.24 * grow, rnd() * 3.14, GROUP.trees)
    }
  }

  /* Lake */
  for (let i = 0; i < n(9000); i++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 1.15
    const x = LAKE.x + Math.cos(a) * r * LAKE.rx, z = LAKE.z + Math.sin(a) * r * LAKE.rz
    if (groundHeight(x, z) > 0.12) continue
    const q = rnd() + (noise(x * 0.1, z * 0.6) - 0.5) * 0.7
    put([x, 0.1 + rnd() * 0.05, z], [0, 1, 0], q > 0.9 ? C.glint : q > 0.36 ? C.lake : C.lakeDeep, 1.3 * grow * (0.5 + rnd()), 0.17 * grow, 0, GROUP.water)
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283, b = ((i + 1) / 26) * 6.283, up: Vec3 = [0, 1, 0]
    tri([LAKE.x, 0.05, LAKE.z], [LAKE.x + Math.cos(b) * 25, 0.05, LAKE.z + Math.sin(b) * 16], [LAKE.x + Math.cos(a) * 25, 0.05, LAKE.z + Math.sin(a) * 16], up, up, up, [C.lakeDeep, C.lake, C.lake], GROUP.water)
  }

  /* Flowers and long grass by the path */
  for (let i = 0; i < n(17000); i++) {
    const z = 7 + Math.pow(rnd(), 0.75) * 46, x = (rnd() * 2 - 1) * (16 + z * 0.55)
    if (Math.abs(x - pathX(z)) < 1.8 || lakeDistance(x, z) < 1.16) continue
    const h = groundHeight(x, z)
    const bed = noise(x * 0.16 + 2, z * 0.16)
    if (bed > 0.52 && rnd() > 0.42) {
      const f = noise(x * 0.09 + 50, z * 0.09)
      const c = f > 0.62 ? C.marigold : f > 0.48 ? C.pink : f > 0.36 ? C.lilac : C.white
      put([x, h + 0.25 + rnd() * 0.5, z], [0, 0.9, 0.4], c, 0.27 * grow, 0.2 * grow, rnd() * 3.14, GROUP.land)
    } else {
      put([x, h + 0.25, z], [0, 0.95, 0.3], rnd() > 0.6 ? C.meadow : rnd() > 0.86 ? C.straw : C.moss, 0.12 * grow, 0.75 * grow * (0.6 + rnd() * 0.6), (rnd() - 0.5) * 0.7, GROUP.land)
    }
  }

  /* Ground, with whatever is left: small strokes near, broad ones far away */
  while (out.length < budget) {
    const near = rnd() < 0.42
    const r = near ? 58 * Math.sqrt(rnd()) : 40 + 160 * Math.pow(rnd(), 0.72)
    const a = rnd() * 6.283
    const x = Math.cos(a) * r, z = near ? 14 + Math.sin(a) * r * 0.75 : -Math.abs(Math.sin(a)) * r + 26 * rnd()
    const h = groundHeight(x, z)
    if (h < -0.1 || (Math.abs(x) < 5.4 && z > -4.6 && z < 6)) continue
    const far = near ? 0 : smooth(35, 185, -z + Math.abs(x) * 0.3)
    const nn = groundNormal(x, z)
    const w = mix(0.75, 4.2, far) * grow * (0.6 + rnd() * 0.8)
    put([x, h + 0.02, z], nn, groundColor(x, z, rnd()), w, w * mix(0.3, 0.24, far), Math.atan2(-nn[0], nn[1]) * 0.9 + (rnd() - 0.5) * 0.7, GROUP.land)
  }

  // Shuffled, so a slower device can draw fewer of them and thin the picture evenly.
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = out[i]; out[i] = out[j]; out[j] = t }

  const count = out.length
  const s: Strokes = {
    count, pos: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3),
    brain: new Float32Array(count * 3), brainNormal: new Float32Array(count * 3), rand: new Float32Array(count * 4), size: new Float32Array(count * 2),
  }
  out.forEach((o, i) => {
    s.pos.set([o[0], o[1], o[2]], i * 3)
    s.normal.set([o[3], o[4], o[5]], i * 3)
    s.color.set([o[6], o[7], o[8]], i * 3)
    s.size.set([o[9], o[10]], i * 2)
    s.rand.set([rnd(), rnd(), o[11], o[12]], i * 4)
    const b = brainPoint(rnd)
    s.brain.set(b.p, i * 3)
    s.brainNormal.set([b.n[0] * b.shade, b.n[1] * b.shade, b.n[2] * b.shade], i * 3)
  })
  return {
    strokes: s,
    solid: { pos: new Float32Array(solid.pos), normal: new Float32Array(solid.normal), color: new Float32Array(solid.color), group: new Float32Array(solid.group) },
  }
}

/** Sky strokes: direction, two randoms, and how cloudy that part of the sky is. */
export function buildSky(count: number) {
  const rnd = mulberry(77)
  const dir = new Float32Array(count * 3)
  const rand = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    // A third lie below the horizon. They are only seen once the ground has gone.
    const e = rnd() < 0.33 ? -rnd() * 0.8 : Math.min(0.995, Math.pow(rnd(), 1.25) * 1.05), a = rnd() * 6.283, s = Math.sqrt(1 - e * e)
    const d: Vec3 = [Math.cos(a) * s, e, Math.sin(a) * s]
    dir.set(d, i * 3)
    const band = fbm(d[0] * 2.6 + 4, d[1] * 9, d[2] * 2.6)
    rand.set([rnd(), rnd(), clamp01(smooth(0.47, 0.68, band))], i * 3)
  }
  return { dir, rand }
}
