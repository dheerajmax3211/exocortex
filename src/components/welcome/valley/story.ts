/**
 * The welcome walk as data: what the valley, the light and the camera do at every point of the scroll.
 * No three.js and no DOM in here, so it can be tested on its own.
 */

export type Vec3 = [number, number, number]
type Keys = Array<[number, number]>

export type ChapterId = 'open' | 'forget' | 'say' | 'connect' | 'ask' | 'years' | 'brain'

export interface Chapter {
  id: ChapterId
  /** Name used by the chapter buttons. */
  label: string
  from: number
  to: number
  /** Where the chapter buttons land, and the still frame shown when motion is reduced. */
  rest: number
  /** When the words arrive, if later than the chapter itself. */
  words?: number
}

export const CHAPTERS: Chapter[] = [
  { id: 'open', label: 'A morning', from: 0, to: 0.085, rest: 0 },
  { id: 'forget', label: 'It fades', from: 0.085, to: 0.24, rest: 0.165 },
  { id: 'say', label: 'Say it once', from: 0.24, to: 0.435, rest: 0.41 },
  { id: 'connect', label: 'It joins up', from: 0.435, to: 0.575, rest: 0.53 },
  { id: 'ask', label: 'Ask', from: 0.575, to: 0.715, rest: 0.65 },
  { id: 'years', label: 'Years pass', from: 0.715, to: 0.83, rest: 0.785 },
  { id: 'brain', label: 'All of it', from: 0.83, to: 1, rest: 1, words: 0.925 },
]

/** One sentence. Each part brings back the piece of the valley it names. */
export const SENTENCE = [
  { text: 'It was raining in Coorg.', at: 0.258 },
  { text: 'Ravi and I sat on Grandma’s verandah', at: 0.3 },
  { text: 'drinking coffee', at: 0.342 },
  { text: 'until the sun came out.', at: 0.368 },
]

export interface Memory {
  name: string
  date: string
  text: string
  /** Position in the valley. Height is taken from the ground, plus `lift`. */
  x: number
  z: number
  lift: number
}

export const MEMORIES: Memory[] = [
  { name: 'Grandma’s verandah', date: '14 July 2009', text: 'It was raining in Coorg. Ravi and I sat on Grandma’s verandah drinking coffee until the sun came out.', x: 0.4, z: 4.6, lift: 2.6 },
  { name: 'Learning to swim', date: '18 April 1998', text: 'Grandma held my chin up in the lake until I could float. Ravi laughed the whole time.', x: -27, z: 15, lift: 2.4 },
  { name: 'The blue scooter', date: '9 March 2004', text: 'Dad let me ride the blue scooter to the gate and back. He ran beside me the whole way.', x: 24, z: 20, lift: 1.6 },
  { name: 'The job call', date: '2 June 2016', text: 'Got the job. Called Dad first. He went quiet, then asked if I had eaten.', x: -20, z: -66, lift: 3 },
  { name: 'Meera’s wedding', date: '21 December 2019', text: 'Meera’s wedding. Ravi danced so badly the band slowed down for him.', x: 34, z: -30, lift: 3 },
  { name: 'The spare key', date: '8 August 2023', text: 'Left the spare key with Ravi, in the blue tin above his fridge.', x: -13, z: -18, lift: 2.5 },
]

/** Memories that share a person. */
export const LINKS: Array<[number, number]> = [[0, 1], [0, 4], [0, 5], [1, 4], [2, 3], [4, 5], [1, 5]]

export const QUESTIONS = [
  { q: 'Who was with me in Coorg?', a: 'Ravi and your grandma.', memory: 0 },
  { q: 'When did I learn to swim?', a: 'In April 1998. Grandma taught you.', memory: 1 },
  { q: 'Where is the spare key?', a: 'With Ravi, in the blue tin above his fridge.', memory: 5 },
]

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Eased steps between keys. */
function steps(keys: Keys, p: number): number {
  if (p <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i][0]) return mix(keys[i - 1][1], keys[i][1], smooth(keys[i - 1][0], keys[i][0], p))
  }
  return keys[keys.length - 1][1]
}

/** Cubic through every key. The camera never stops dead at one the way eased steps would. */
export function spline(keys: Keys, p: number): number {
  const n = keys.length
  if (p <= keys[0][0]) return keys[0][1]
  if (p >= keys[n - 1][0]) return keys[n - 1][1]
  let i = 1
  while (p > keys[i][0]) i++
  const slope = (k: number) =>
    k === 0 || k === n - 1 ? 0 : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0])
  const [x0, y0] = keys[i - 1]
  const [x1, y1] = keys[i]
  const h = x1 - x0
  const t = (p - x0) / h
  const t2 = t * t
  const t3 = t2 * t
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * slope(i - 1) +
    (3 * t2 - 2 * t3) * y1 +
    (t3 - t2) * h * slope(i)
  )
}

const FADE = 0.016
export function chapterOpacity(index: number, p: number): number {
  const c = CHAPTERS[index]
  const rise = index === 0 ? 1 : smooth(c.words ?? c.from, (c.words ?? c.from) + FADE, p)
  const fall = index === CHAPTERS.length - 1 ? 1 : 1 - smooth(c.to - FADE, c.to, p)
  return Math.min(rise, fall)
}

export function chapterAt(p: number): number {
  const i = CHAPTERS.findIndex((c) => p < c.to)
  return i === -1 ? CHAPTERS.length - 1 : i
}

/** Camera: scroll, position, what it looks at, field of view. */
const CAMERA: Array<{ p: number; pos: Vec3; look: Vec3; fov: number }> = [
  { p: 0, pos: [-4, 7.2, 43], look: [1, 9.2, -10], fov: 42 },
  { p: 0.085, pos: [-3, 6.6, 37], look: [1, 8.4, -10], fov: 42 },
  { p: 0.165, pos: [0, 5.8, 31], look: [1, 7, -10], fov: 42 },
  { p: 0.24, pos: [2, 5.4, 26], look: [1, 6, -8], fov: 42 },
  { p: 0.33, pos: [-1, 5.2, 24], look: [1, 5.6, -4], fov: 40 },
  { p: 0.41, pos: [-6, 5.4, 22], look: [1, 5.2, 0], fov: 40 },
  { p: 0.5, pos: [-20, 21, 58], look: [-1, 7, -14], fov: 42 },
  { p: 0.56, pos: [-12, 23, 60], look: [-1, 7, -14], fov: 42 },
  { p: 0.625, pos: [5.4, 4.7, 15.5], look: [0.6, 4, 3], fov: 38 },
  { p: 0.69, pos: [4, 4.6, 14.5], look: [0.6, 4, 3], fov: 38 },
  { p: 0.745, pos: [-7, 5.4, 27], look: [2, 7.5, -8], fov: 44 },
  { p: 0.815, pos: [-12, 6, 31], look: [2, 8.5, -8], fov: 44 },
  { p: 0.9, pos: [-3, 19, 58], look: [0, 22, 0], fov: 42 },
  { p: 1, pos: [0, 23, 52], look: [0, 22.4, 0], fov: 42 },
]

const channel = (get: (k: (typeof CAMERA)[number]) => number): Keys => CAMERA.map((k) => [k.p, get(k)])
const CAM_KEYS = {
  pos: [0, 1, 2].map((a) => channel((k) => k.pos[a])),
  look: [0, 1, 2].map((a) => channel((k) => k.look[a])),
  fov: channel((k) => k.fov),
}

const SHIFT_WIDE_X: Keys = [[0, 0.14], [0.1, 0.14], [0.165, 0.12], [0.26, 0.17], [0.42, 0.19], [0.5, 0.12], [0.58, 0.12], [0.63, 0.19], [0.7, 0.19], [0.75, 0.1], [0.83, 0.1], [0.92, 0.17], [1, 0.19]]
const SHIFT_TALL_Y: Keys = [[0, 0.1], [0.165, 0.12], [0.24, -0.12], [0.42, -0.16], [0.5, -0.06], [0.57, -0.06], [0.63, -0.19], [0.7, -0.19], [0.76, 0.04], [0.83, 0.04], [0.92, -0.17], [1, -0.2]]

export interface StoryState {
  cam: Vec3
  look: Vec3
  fov: number
  /** How far the picture is moved off centre, as a share of the screen, to leave room for the words. */
  shiftWide: [number, number]
  shiftTall: [number, number]
  land: number
  trees: number
  house: number
  people: number
  water: number
  rain: number
  steam: number
  lights: number
  links: number
  morph: number
  year: number
}

export const FIRST_YEAR = 2009
export const LAST_YEAR = 2059

export function sampleStory(p: number): StoryState {
  return {
    cam: CAM_KEYS.pos.map((k) => spline(k, p)) as Vec3,
    look: CAM_KEYS.look.map((k) => spline(k, p)) as Vec3,
    fov: spline(CAM_KEYS.fov, p),
    shiftWide: [steps(SHIFT_WIDE_X, p), 0],
    shiftTall: [0, steps(SHIFT_TALL_Y, p)],
    // The house and the people go last and are the last to come back.
    land: steps([[0.095, 1], [0.2, 0], [0.25, 0], [0.305, 1]], p),
    water: steps([[0.095, 1], [0.19, 0], [0.25, 0], [0.31, 1]], p),
    trees: steps([[0.09, 1], [0.19, 0], [0.265, 0], [0.325, 1]], p),
    house: steps([[0.12, 1], [0.225, 0], [0.295, 0], [0.345, 1]], p),
    people: steps([[0.1, 1], [0.19, 0], [0.32, 0], [0.352, 1]], p),
    rain: steps([[0.25, 0], [0.285, 1], [0.362, 1], [0.395, 0]], p),
    steam: steps([[0.07, 1], [0.11, 0], [0.34, 0], [0.36, 1], [0.44, 1], [0.48, 0], [0.59, 0], [0.62, 1], [0.7, 1], [0.73, 0]], p),
    lights: steps([[0.45, 0], [0.525, 1]], p),
    links: steps([[0.48, 0], [0.55, 1], [0.59, 1], [0.62, 0], [0.86, 0], [0.96, 1]], p),
    morph: steps([[0.835, 0], [0.965, 1]], p),
    year: Math.round(mix(FIRST_YEAR, LAST_YEAR, clamp01((p - 0.735) / (0.815 - 0.735)))),
  }
}

/* ---------- light ---------- */

export interface Light {
  zenith: Vec3
  middle: Vec3
  horizon: Vec3
  cloud: Vec3
  sun: Vec3
  ambient: Vec3
  shadow: Vec3
  fog: Vec3
  sunDir: Vec3
  fogDensity: number
  /** 0 is day, 1 is night. Brings out stars, windows and fireflies. */
  night: number
  /** 0 is dark lettering, 1 is light lettering. */
  ink: number
}

const hex = (h: string): Vec3 => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3

export const LIGHTS = {
  dawn: { zenith: hex('#5fa3c9'), middle: hex('#ffc9b0'), horizon: hex('#ffe08a'), cloud: hex('#ff9c8f'), sun: hex('#ffd98a'), ambient: hex('#8f93b8'), shadow: hex('#2c3f86'), fog: hex('#ffd0a6'), sunDir: [0.2, 0.36, -1], fogDensity: 0.0046, night: 0, ink: 0 },
  mist: { zenith: hex('#c3cdd3'), middle: hex('#d8dedf'), horizon: hex('#e6e8e6'), cloud: hex('#ced6d9'), sun: hex('#d9dcda'), ambient: hex('#b9c0c4'), shadow: hex('#a4aeb6'), fog: hex('#dfe3e2'), sunDir: [0.2, 0.36, -1], fogDensity: 0.022, night: 0, ink: 0 },
  monsoon: { zenith: hex('#6f9fa6'), middle: hex('#a9cbc4'), horizon: hex('#d6e6cf'), cloud: hex('#86aeb4'), sun: hex('#a8c2b0'), ambient: hex('#93adab'), shadow: hex('#1f5a62'), fog: hex('#bcd8cd'), sunDir: [0.24, 0.42, -1], fogDensity: 0.011, night: 0, ink: 0 },
  gold: { zenith: hex('#3f9fc4'), middle: hex('#a5dbd0'), horizon: hex('#ffe58c'), cloud: hex('#fff4cf'), sun: hex('#ffe08c'), ambient: hex('#8c97a4'), shadow: hex('#1f4f86'), fog: hex('#f6e6ab'), sunDir: [0.3, 0.46, -1], fogDensity: 0.005, night: 0, ink: 0 },
  dusk: { zenith: hex('#2f2f7f'), middle: hex('#b8478a'), horizon: hex('#ff9a55'), cloud: hex('#e8627f'), sun: hex('#ff9d63'), ambient: hex('#6a5a9c'), shadow: hex('#25216b'), fog: hex('#b45a8c'), sunDir: [-0.12, 0.2, -1], fogDensity: 0.0058, night: 0.45, ink: 1 },
  night: { zenith: hex('#0a1550'), middle: hex('#1c3a8c'), horizon: hex('#3f6fb5'), cloud: hex('#2f57ab'), sun: hex('#7d9be0'), ambient: hex('#3a4a92'), shadow: hex('#0d1450'), fog: hex('#27478f'), sunDir: [0.22, 0.44, -1], fogDensity: 0.0062, night: 1, ink: 1 },
  inside: { zenith: hex('#0b1147'), middle: hex('#1b2270'), horizon: hex('#3b3192'), cloud: hex('#2a2f86'), sun: hex('#ffd7a0'), ambient: hex('#8a8bc6'), shadow: hex('#1a1b66'), fog: hex('#1b2270'), sunDir: [-0.7, 0.62, 0.5], fogDensity: 0.0012, night: 0.8, ink: 1 },
} satisfies Record<string, Light>

const LIGHT_TRACK: Array<[number, keyof typeof LIGHTS]> = [
  [0, 'dawn'], [0.1, 'dawn'], [0.2, 'mist'], [0.255, 'mist'], [0.285, 'monsoon'], [0.362, 'monsoon'], [0.4, 'gold'],
  [0.44, 'gold'], [0.51, 'dusk'], [0.585, 'night'], [0.715, 'night'],
  [0.737, 'dusk'], [0.752, 'gold'], [0.768, 'dusk'], [0.785, 'night'], [0.802, 'dusk'], [0.818, 'gold'], [0.838, 'dusk'],
  [0.88, 'inside'], [1, 'inside'],
]

export function sampleLight(p: number): Light {
  let i = 1
  while (i < LIGHT_TRACK.length - 1 && p > LIGHT_TRACK[i][0]) i++
  const [pa, a] = LIGHT_TRACK[i - 1]
  const [pb, b] = LIGHT_TRACK[i]
  const t = smooth(pa, pb, p)
  const A: Light = LIGHTS[a]
  const B: Light = LIGHTS[b]
  const v = (k: 'zenith' | 'middle' | 'horizon' | 'cloud' | 'sun' | 'ambient' | 'shadow' | 'fog' | 'sunDir') =>
    [0, 1, 2].map((j) => mix(A[k][j], B[k][j], t)) as Vec3
  return {
    zenith: v('zenith'), middle: v('middle'), horizon: v('horizon'), cloud: v('cloud'), sun: v('sun'),
    ambient: v('ambient'), shadow: v('shadow'), fog: v('fog'), sunDir: v('sunDir'),
    fogDensity: mix(A.fogDensity, B.fogDensity, t), night: mix(A.night, B.night, t), ink: mix(A.ink, B.ink, t),
  }
}
