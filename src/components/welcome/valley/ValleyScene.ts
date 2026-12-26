import * as THREE from 'three'
import { LINKS, MEMORIES, clamp01, mix, sampleLight, sampleStory, smooth, type Vec3 } from './story'
import { brainPoint, groundHeight, mulberry } from './world'
import type { WorldReply, WorldRequest } from './world.worker'
import * as glsl from './shaders'

export interface FrameInfo {
  /** Eased position on the walk, 0 to 1. */
  progress: number
  /** Screen position of each named memory, in CSS pixels. */
  labels: Array<{ x: number; y: number; visible: boolean }>
}

export interface ValleyOptions {
  canvas: HTMLCanvasElement
  small: boolean
  /** Reduced motion: no wind, no drifting, no easing between places. */
  still: boolean
  onReady: () => void
  onFrame: (info: FrameInfo) => void
  onFail: () => void
}

const BRAIN_CENTER = new THREE.Vector3(0, 23, 0)
const memoryPoint = (i: number): Vec3 => {
  const m = MEMORIES[i]
  return [m.x, Math.max(0, groundHeight(m.x, m.z)) + m.lift, m.z]
}

export class ValleyScene {
  /** Where the visitor has scrolled to, 0 to 1. */
  target = 0
  /** How far the page has moved on past the walk, in screens. */
  after = 0
  /** Memory being asked about or pointed at. -1 for none. */
  hot = -1
  covered = false

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(42, 1, 0.3, 700)
  private uniforms: Record<string, THREE.IUniform>
  private strokes?: THREE.InstancedBufferGeometry
  private worker: Worker
  private disposables: Array<{ dispose: () => void }> = []
  private frame = 0
  private last = 0
  private time = 0
  private current = -1
  private intro = 0
  private ready = false
  private pulse = 0
  private pointer = new THREE.Vector2(0, 0)
  private pointerSeen = 0
  private pointerGoal = new THREE.Vector3(0, -99, 0)
  private pan = new THREE.Vector2()
  private spin = 0
  private spinSpeed = 0
  private tilt = 0
  private dragging = false
  private askLook = new THREE.Vector3(...memoryPoint(0))
  private askWeight = 0
  private slow = 0
  private counted = 0
  private ratio: number
  private memoryPoints = MEMORIES.map((_, i) => new THREE.Vector3(...memoryPoint(i)))
  private labels = MEMORIES.map(() => ({ x: 0, y: 0, visible: false }))
  private width = 1
  private height = 1
  private disposed = false

  constructor(private options: ValleyOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: false, powerPreference: 'high-performance' })
    this.ratio = Math.min(window.devicePixelRatio || 1, options.small ? 1.5 : 1.75)
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setClearColor(0xffd0a6, 1)

    const v3 = () => ({ value: new THREE.Vector3() })
    const f = (value = 0) => ({ value })
    this.uniforms = {
      uSunDir: v3(), uSun: v3(), uAmbient: v3(), uShadow: v3(), uFog: v3(), uZenith: v3(), uMiddle: v3(), uHorizon: v3(), uCloud: v3(),
      uFogDensity: f(), uNight: f(), uTime: f(), uMorph: f(), uPresence: { value: [1, 1, 1, 1, 1] },
      uPointer: { value: new THREE.Vector3(0, -99, 0) }, uPointerPower: f(), uPointerRadius: f(2.4),
      uMist: { value: new THREE.Vector3(0.87, 0.89, 0.885) }, uBrainCenter: { value: BRAIN_CENTER }, uBrainScale: f(13.5),
      uBrainTurn: { value: new THREE.Matrix3() }, uBrainStroke: f(options.small ? 0.95 : 0.74), uIntro: f(), uSkyIn: f(), uPulse: f(),
      uLights: f(), uLinks: f(), uHot: f(-1), uCalm: f(1), uSteam: f(), uHaze: f(), uHazeColor: v3(), uRain: f(),
    }

    options.canvas.addEventListener('webglcontextlost', this.lost)
    this.addSkyBack()
    this.addGlow()
    this.addHaze()
    this.addRain()

    this.worker = new Worker(new URL('./world.worker.ts', import.meta.url))
    this.worker.onmessage = (e: MessageEvent<WorldReply>) => {
      if (this.disposed) return
      this.addWorld(e.data)
      this.ready = true
      this.worker.terminate()
      this.options.onReady()
    }
    this.worker.onerror = () => this.options.onFail()
    const request: WorldRequest = options.small ? { strokes: 95000, sky: 7000 } : { strokes: 190000, sky: 13000 }
    this.worker.postMessage(request)
    this.resize()
    this.frame = requestAnimationFrame(this.tick)
  }

  private lost = (e: Event) => { e.preventDefault(); this.options.onFail() }

  private material(vertexShader: string, fragmentShader: string, extra: Partial<THREE.ShaderMaterialParameters> = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, side: THREE.DoubleSide, ...extra })
    this.disposables.push(m)
    return m
  }

  private quads(count: number, attributes: Record<string, [Float32Array, number]>, material: THREE.Material, order: number) {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    for (const [name, [array, size]] of Object.entries(attributes)) g.setAttribute(name, new THREE.InstancedBufferAttribute(array, size))
    g.instanceCount = count
    const mesh = new THREE.Mesh(g, material)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    this.scene.add(mesh)
    this.disposables.push(g)
    return g
  }

  private addSkyBack() {
    const g = new THREE.SphereGeometry(10, 24, 16)
    const mesh = new THREE.Mesh(g, this.material(glsl.skyBackVertex, glsl.skyBackFragment, { depthWrite: false, depthFunc: THREE.LessEqualDepth }))
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    this.scene.add(mesh)
    this.disposables.push(g)
  }

  private addWorld({ strokes: s, solid, sky }: WorldReply) {
    this.strokes = this.quads(s.count, {
      iPos: [s.pos, 3], iNormal: [s.normal, 3], iColor: [s.color, 3], iBrain: [s.brain, 3], iBrainNormal: [s.brainNormal, 3], iRand: [s.rand, 4], iSize: [s.size, 2],
    }, this.material(glsl.strokeVertex, glsl.strokeFragment), 1)

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(solid.pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(solid.normal, 3))
    g.setAttribute('iColor', new THREE.BufferAttribute(solid.color, 3))
    g.setAttribute('iGroup', new THREE.BufferAttribute(solid.group, 1))
    const mesh = new THREE.Mesh(g, this.material(glsl.solidVertex, glsl.solidFragment))
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    this.scene.add(mesh)
    this.disposables.push(g)

    this.quads(sky.dir.length / 3, { iDir: [sky.dir, 3], iRand: [sky.rand, 3] },
      this.material(glsl.skyStrokeVertex, glsl.strokeFragment, { depthWrite: false }), 4)
  }

  private addGlow() {
    const rnd = mulberry(5)
    const pos: number[] = [], brain: number[] = [], color: number[] = [], info: number[] = []
    const add = (p: Vec3, b: Vec3, c: Vec3, size: number, order: number, kind: number, memory = -9) => {
      pos.push(...p); brain.push(...b); color.push(...c); info.push(size, order, kind, memory)
    }
    const surface = (): Vec3 => { const b = brainPoint(rnd); return [b.p[0] * 1.03, b.p[1] * 1.03, b.p[2] * 1.03] }
    // The six named memories sit on the outside of the brain, well apart.
    const spots: Vec3[] = [[-0.72, 0.24, 0.35], [-0.7, -0.02, -0.5], [-0.5, 0.62, 0.05], [-0.42, 0.42, 0.82], [-0.45, 0.56, -0.55], [-0.66, -0.12, 0.42]]
    MEMORIES.forEach((_, i) => add(memoryPoint(i), spots[i], [1, 0.76, 0.34], 4.6, i * 0.12, 0, i))
    for (let i = 0; i < 90; i++) {
      const x = (rnd() * 2 - 1) * 62, z = 24 - rnd() * 100
      const y = Math.max(0, groundHeight(x, z)) + 1.4 + rnd() * 1.6
      add([x, y, z], surface(), rnd() > 0.35 ? [0.95, 0.62, 0.26] : [0.9, 0.45, 0.62], 1.1 + rnd() * 1.1, 0.3 + rnd() * 0.7, 0)
    }
    LINKS.forEach(([a, b]) => {
      const A = memoryPoint(a), B = memoryPoint(b), rise = 4 + Math.hypot(A[0] - B[0], A[2] - B[2]) * 0.16
      const steps = 150
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const p = [0, 1, 2].map((k) => mix(A[k], B[k], t)) as Vec3
        p[1] += Math.sin(t * Math.PI) * rise
        const q = [0, 1, 2].map((k) => mix(spots[a][k], spots[b][k], t)) as Vec3
        const swell = 1 + Math.sin(t * Math.PI) * 0.22
        add(p, [q[0] * swell, q[1] * swell, q[2] * swell], [1, 0.72, 0.4], 0.62, t, 1)
      }
    })
    for (let i = 0; i < 70; i++) {
      const x = (rnd() * 2 - 1) * 26, z = 4 + rnd() * 34
      add([x, Math.max(0, groundHeight(x, z)) + 0.6 + rnd() * 3, z], [0, 0, 0], [0.85, 0.95, 0.4], 0.34, rnd(), 2)
    }
    this.quads(info.length / 4, {
      iPos: [new Float32Array(pos), 3], iBrain: [new Float32Array(brain), 3], iColor: [new Float32Array(color), 3], iInfo: [new Float32Array(info), 4],
    }, this.material(glsl.glowVertex, glsl.glowFragment, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor }), 8)
  }

  private addHaze() {
    const rnd = mulberry(12)
    const pos: number[] = [], info: number[] = []
    for (let i = 0; i < 30; i++) {
      const z = -18 - rnd() * 120, x = (rnd() * 2 - 1) * 100
      pos.push(x, groundHeight(x, z) + 2, z)
      info.push(50 + rnd() * 50, 6 + rnd() * 7, 0, rnd())
    }
    for (const x of [-0.85, -0.15, 1.2]) for (let i = 0; i < 6; i++) {
      pos.push(x, 3.5, 4.55)
      info.push(0.34, 0.6, 1, i / 6 + rnd() * 0.05)
    }
    this.quads(info.length / 4, { iPos: [new Float32Array(pos), 3], iInfo: [new Float32Array(info), 4] },
      this.material(glsl.hazeVertex, glsl.hazeFragment, { transparent: true, depthWrite: false }), 6)
  }

  private addRain() {
    const rnd = mulberry(3)
    const count = this.options.small ? 900 : 1800
    const info = new Float32Array(count * 4).map(() => rnd())
    this.quads(count, { iInfo: [info, 4] }, this.material(glsl.rainVertex, glsl.rainFragment, { transparent: true, depthWrite: false }), 9)
  }

  resize() {
    const { clientWidth, clientHeight } = this.options.canvas
    this.width = Math.max(1, clientWidth)
    this.height = Math.max(1, clientHeight)
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(this.width, this.height, false)
  }

  /** The visitor's hand, in screen pixels. Strokes are brushed aside where it passes. */
  move(x: number, y: number) {
    const nx = (x / this.width) * 2 - 1, ny = 1 - (y / this.height) * 2
    if (this.dragging) {
      this.spinSpeed = (nx - this.pointer.x) * 1.7
      this.spin += this.spinSpeed
      this.tilt = Math.max(-0.5, Math.min(0.5, this.tilt - (ny - this.pointer.y) * 0.7))
    }
    this.pointer.set(nx, ny)
    this.pointerSeen = 1
  }
  grab(on: boolean) { this.dragging = on }
  leave() { this.pointerSeen = 0; this.dragging = false }
  /** Turn the brain from the keyboard. */
  nudge(dx: number) { this.spinSpeed += dx }
  /** A new memory going in. */
  spark() { this.pulse = 1 }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick)
    const raw = this.last ? (now - this.last) / 1000 : 0.016
    this.last = now
    if (this.covered || document.hidden) return
    const dt = Math.min(raw, 0.05)
    this.adapt(raw)
    this.draw(dt)
  }

  /** On a slow device: first fewer pixels, then fewer strokes. */
  private adapt(raw: number) {
    if (!this.ready || this.intro < 1 || raw > 0.25) return
    this.counted++
    if (raw > 0.024) this.slow++
    if (this.counted < 90) return
    if (this.slow > 50) {
      if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.375); this.resize() }
      else if (this.strokes && this.strokes.instanceCount > 60000) this.strokes.instanceCount = Math.floor(this.strokes.instanceCount * 0.75)
    }
    this.counted = this.slow = 0
  }

  private draw(dt: number) {
    const { still } = this.options
    const u = this.uniforms
    const follow = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate))
    if (this.current < 0) this.current = this.target
    this.current += (this.target - this.current) * follow(4.2)
    if (Math.abs(this.target - this.current) < 1e-5) this.current = this.target
    if (!still) this.time += dt
    if (this.ready) this.intro = still ? 1 : Math.min(1, this.intro + dt / 2.6)

    const p = this.current
    const story = sampleStory(p)
    const light = sampleLight(p)
    const tall = this.width / this.height < 0.85

    u.uTime.value = this.time
    u.uIntro.value = this.intro
    u.uSkyIn.value = smooth(0, 0.35, this.intro)
    for (const [name, value] of [['uSunDir', light.sunDir], ['uSun', light.sun], ['uAmbient', light.ambient], ['uShadow', light.shadow], ['uFog', light.fog], ['uZenith', light.zenith], ['uMiddle', light.middle], ['uHorizon', light.horizon], ['uCloud', light.cloud], ['uHazeColor', light.fog]] as const) {
      u[name].value.set(...value)
    }
    u.uFogDensity.value = light.fogDensity
    u.uNight.value = light.night
    u.uMorph.value = story.morph
    u.uPresence.value = [story.land, story.trees, story.house, story.people, story.water]
    u.uRain.value = still ? 0 : story.rain
    u.uSteam.value = story.steam * this.intro
    u.uHaze.value = 0.5 * this.intro * (1 - light.night * 0.6)
    u.uLights.value = story.lights
    u.uLinks.value = story.links
    u.uHot.value = this.hot
    this.pulse = still ? 0 : Math.max(0, this.pulse - dt * 0.45)
    u.uPulse.value = this.pulse

    /* Brain */
    if (!this.dragging) {
      this.spin += this.spinSpeed + (still ? 0 : dt * 0.07 * story.morph)
      this.spinSpeed *= still ? 0 : Math.exp(-dt * 2.6)
    }
    const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12 + this.tilt, 0.95 + this.spin * story.morph, 0, 'XYZ'))
    u.uBrainTurn.value.setFromMatrix4(turn)

    /* Camera */
    this.pan.x += ((still ? 0 : this.pointer.x * this.pointerSeen) - this.pan.x) * follow(2.5)
    this.pan.y += ((still ? 0 : this.pointer.y * this.pointerSeen) - this.pan.y) * follow(2.5)
    const cam = this.camera
    const wander = mix(1, 0.4, story.morph)
    cam.position.set(story.cam[0] + this.pan.x * 1.1 * wander, story.cam[1] + this.pan.y * 0.5 * wander, story.cam[2])
    const aspect = this.width / this.height
    const back = tall ? mix(1.12, 1.5, story.morph) + 0.36 * smooth(0.45, 0.51, p) * (1 - smooth(0.57, 0.61, p)) : 1 + Math.max(0, 1.6 - aspect) * mix(0.42, 0.62, story.morph)
    const look = new THREE.Vector3(...story.look)
    cam.position.sub(look).multiplyScalar(back).add(look)

    // Asking about a memory turns the view to where it lives.
    const asking = smooth(0.59, 0.625, p) * (1 - smooth(0.7, 0.735, p))
    const away = this.hot > 0 ? 1 : 0
    this.askWeight += (away * asking - this.askWeight) * follow(2.2)
    if (this.hot > 0) this.askLook.lerp(this.memoryPoints[this.hot], follow(2.2))
    if (this.askWeight > 0.001) {
      const m = this.askLook
      const w = this.askWeight
      const dir = new THREE.Vector3(m.x < 0 ? 0.55 : -0.55, 0.32, 1).normalize().multiplyScalar(20)
      const seat = m.clone().add(dir)
      seat.y = Math.max(seat.y, groundHeight(seat.x, seat.z) + 3)
      cam.position.lerp(seat, w)
      cam.position.y += Math.sin(w * Math.PI) * 9
      look.lerp(m, w)
    }
    const floor = Math.max(0, groundHeight(cam.position.x, cam.position.z)) + 1.3
    if (story.morph < 0.05) cam.position.y = Math.max(cam.position.y, floor)
    cam.fov = story.fov * (tall ? 1.16 : 1)
    cam.aspect = this.width / this.height
    cam.lookAt(look)
    const [sx, sy] = tall ? story.shiftTall : story.shiftWide
    cam.setViewOffset(this.width, this.height, -sx * this.width, -sy * this.height + this.after * this.height * 0.1, this.width, this.height)
    cam.updateMatrixWorld()

    /* Hand */
    const ray = new THREE.Vector3(this.pointer.x, this.pointer.y, 0.5).unproject(cam).sub(cam.position).normalize()
    if (story.morph > 0.6) {
      const reach = cam.position.distanceTo(BRAIN_CENTER) - 10
      this.pointerGoal.copy(cam.position).addScaledVector(ray, reach)
      u.uPointerRadius.value = 3
    } else {
      // Walk along the line of sight until it meets the ground or the treetops.
      const from = cam.position
      let d = 6
      for (let i = 0; i < 26; i++) {
        const x = from.x + ray.x * d, y = from.y + ray.y * d, z = from.z + ray.z * d
        if (y < groundHeight(x, z) + 1.2 || (Math.hypot(x - 9.6, z + 1.6) < 6 && y < 13)) break
        d *= 1.13
      }
      this.pointerGoal.copy(from).addScaledVector(ray, d)
      u.uPointerRadius.value = 0.5 + d * 0.052
    }
    const hand = u.uPointer.value as THREE.Vector3
    hand.lerp(this.pointerGoal, follow(9))
    const power = still ? 0 : this.pointerSeen * clamp01(this.intro * 2 - 1)
    u.uPointerPower.value += (power - u.uPointerPower.value) * follow(5)

    /* Names */
    this.memoryPoints.forEach((m, i) => {
      const s = m.clone().project(cam)
      this.labels[i] = {
        x: (s.x * 0.5 + 0.5) * this.width,
        y: (0.5 - s.y * 0.5) * this.height,
        // On a tall screen the words sit in the lower part, so names stay above them.
        visible: s.z < 1 && Math.abs(s.x) < 0.94 && s.y < 0.9 && s.y > (tall ? -0.2 : -0.92),
      }
    })

    this.renderer.render(this.scene, cam)
    this.options.onFrame({ progress: p, labels: this.labels })
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.worker.terminate()
    this.options.canvas.removeEventListener('webglcontextlost', this.lost)
    this.disposables.forEach((d) => d.dispose())
    this.renderer.dispose()
  }
}
