import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  blinkAlpha,
  course,
  evalMover,
  sweeperAngle,
  type BlinkDef,
  type BoxDef,
  type MoverDef,
  type SignDef,
  type SweeperDef,
  type VisualBox,
} from '../../shared/course'

interface Belt {
  arrows: Mesh[]
  dir: number
  span: number
}

interface BlinkVisual {
  def: BlinkDef
  mesh: Mesh
}

interface CheckpointVisual {
  id: number
  mat: MeshStandardMaterial
  ring: Mesh
  badge: Sprite
  base: string
}

interface Confetti {
  mesh: Mesh
  v: Vector3
  spin: number
  life: number
}

const CONFETTI_COLORS = ['#ff5d73', '#ffd23f', '#7cffb2', '#79c8ff', '#ffffff', '#d6ff3f']

export class World {
  readonly blockers: Object3D[] = []
  private readonly geos = new Map<string, BufferGeometry>()
  private readonly plastics = new Map<string, MeshStandardMaterial>()
  private readonly neons = new Map<string, MeshStandardMaterial>()
  private readonly neonMats: MeshStandardMaterial[] = []
  private readonly movers: { def: MoverDef; mesh: Mesh }[] = []
  private readonly blinks: BlinkVisual[] = []
  private readonly sweepers: { def: SweeperDef; pivot: Group }[] = []
  private readonly belts: Belt[] = []
  private readonly bouncers: Mesh[] = []
  private readonly checkpoints: CheckpointVisual[] = []
  private readonly clouds: { group: Group; speed: number }[] = []
  private readonly bits: Confetti[] = []
  private readonly waterMat: MeshStandardMaterial
  private readonly lavaMat: MeshStandardMaterial
  private readonly confettiGeo = new BoxGeometry(0.22, 0.22, 0.22)
  private readonly confettiMats: MeshBasicMaterial[]
  private readonly arrowGeo: ShapeGeometry
  private trophy: Group | null = null
  private stud: CanvasTexture

  constructor(
    private readonly scene: Scene,
    anisotropy: number,
  ) {
    this.stud = studTexture(anisotropy)
    this.waterMat = new MeshStandardMaterial({
      color: '#1e78ef',
      map: stripeTexture('#d7ecff', '#8ec8ff', anisotropy),
      roughness: 0.16,
      metalness: 0.06,
      emissive: '#0b3f92',
      emissiveIntensity: 0.4,
    })
    this.lavaMat = new MeshStandardMaterial({
      color: '#ff4524',
      map: stripeTexture('#ffd0a8', '#ff6a3d', anisotropy),
      roughness: 0.32,
      metalness: 0.02,
      emissive: '#ff2c12',
      emissiveIntensity: 0.9,
    })
    this.confettiMats = CONFETTI_COLORS.map((color) => new MeshBasicMaterial({ color }))
    this.arrowGeo = arrowGeometry()
    this.scene.add(skyDome())
    this.buildCourse()
    this.buildClouds()
  }

  setCheckpoint(reached: number): void {
    for (const mark of this.checkpoints) {
      const on = reached > 0 && mark.id <= reached
      mark.mat.color.set(on ? '#c8f8d4' : mark.base)
      mark.mat.emissive.set(on ? '#37d67a' : '#000000')
      mark.mat.emissiveIntensity = on ? 0.62 : 0.05
      const badgeMat = mark.badge.material
      badgeMat.color.set(on ? '#9bf0b4' : '#ffffff')
    }
  }

  celebrate(): void {
    const spot = course.finish
    for (let i = 0; i < 56; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length]
      if (!mat) continue
      const mesh = new Mesh(this.confettiGeo, mat)
      mesh.position.set(spot.x + (Math.random() - 0.5) * 3, spot.y + 1.4 + Math.random(), spot.z + (Math.random() - 0.5) * 3)
      mesh.castShadow = false
      this.scene.add(mesh)
      this.bits.push({
        mesh,
        v: new Vector3((Math.random() - 0.5) * 8, 5 + Math.random() * 7, (Math.random() - 0.5) * 8),
        spin: Math.random() * 6,
        life: 2.2 + Math.random(),
      })
    }
  }

  clearCelebration(): void {
    for (const bit of this.bits) this.scene.remove(bit.mesh)
    this.bits.length = 0
  }

  update(time: number, dt: number): void {
    const pulse = 0.72 + Math.sin(time * 5) * 0.2
    for (const mat of this.neonMats) mat.emissiveIntensity = pulse
    this.lavaMat.emissiveIntensity = 0.75 + Math.sin(time * 3.2) * 0.25
    if (this.waterMat.map) this.waterMat.map.offset.y = time * 0.035
    if (this.lavaMat.map) this.lavaMat.map.offset.x = time * 0.02

    for (const mover of this.movers) {
      const pose = evalMover(mover.def, time)
      mover.mesh.position.set(pose.x, pose.y, pose.z)
    }
    for (const blink of this.blinks) {
      const alpha = blinkAlpha(blink.def, time)
      const mat = blink.mesh.material as MeshStandardMaterial
      blink.mesh.visible = alpha > 0.04
      mat.opacity = alpha
      mat.depthWrite = alpha > 0.85
    }
    for (const sweeper of this.sweepers) {
      sweeper.pivot.rotation.y = -sweeperAngle(sweeper.def, time)
    }
    for (const belt of this.belts) {
      const span = belt.span
      belt.arrows.forEach((arrow, index) => {
        const travel = time * 4.2 * belt.dir + index * (span / belt.arrows.length)
        const wrapped = ((travel % span) + span) % span - span / 2
        arrow.position.z = wrapped
      })
    }
    for (const arrow of this.bouncers) {
      arrow.position.y = arrow.userData.baseY + Math.sin(time * 6 + arrow.userData.phase) * 0.14
    }
    for (const mark of this.checkpoints) {
      mark.badge.position.y = 2.15 + Math.sin(time * 2.2 + mark.id) * 0.1
      mark.ring.rotation.z = time * (mark.mat.emissiveIntensity > 0.2 ? 1.6 : 0.45)
    }
    if (this.trophy) this.trophy.rotation.y = time * 0.8
    for (const cloud of this.clouds) {
      cloud.group.position.x += cloud.speed * dt
      if (cloud.group.position.x > 90) cloud.group.position.x = -90
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const bit = this.bits[i]
      if (!bit) continue
      bit.v.y -= 15 * dt
      bit.mesh.position.addScaledVector(bit.v, dt)
      bit.mesh.rotation.x += bit.spin * dt
      bit.mesh.rotation.y += bit.spin * 0.6 * dt
      bit.life -= dt
      if (bit.life <= 0) {
        this.scene.remove(bit.mesh)
        this.bits.splice(i, 1)
      }
    }
  }

  private buildCourse(): void {
    for (const box of course.boxes) this.addCourseBox(box)
    for (const box of course.decors) this.addDecor(box)
    for (const mover of course.movers) this.addMover(mover)
    for (const blink of course.blinks) this.addBlink(blink)
    for (const sweeper of course.sweepers) this.addSweeper(sweeper)
    for (const sign of course.signs) this.addSign(sign)
  }

  private addCourseBox(box: BoxDef): void {
    const mesh = this.meshFor(box, box.material === 'plastic')
    this.scene.add(mesh)
    if (box.material === 'plastic' && box.role !== 'kill') this.blockers.push(mesh)
    if (box.checkpointId != null) this.dressCheckpoint(mesh, box)
    if (box.conveyorZ) this.dressBelt(mesh, box)
    if (box.bounceVy) this.dressBounce(mesh, box)
    if (box.id === 'podium-stand') this.addTrophy(mesh, box)
  }

  private addDecor(box: VisualBox): void {
    let mesh: Mesh
    if (box.id.startsWith('flower-')) {
      mesh = new Mesh(new SphereGeometry(box.w * 0.48, 14, 10), this.plastic(box.color, 1, 1))
      mesh.position.set(box.x, box.y, box.z)
    } else if (box.id.startsWith('leaf')) {
      mesh = new Mesh(new SphereGeometry(1, 14, 10), this.plastic(box.color, 2, 2))
      mesh.scale.set(box.w / 2, box.h / 2, box.d / 2)
      mesh.position.set(box.x, box.y, box.z)
    } else {
      mesh = this.meshFor(box, true)
    }
    mesh.castShadow = !box.id.startsWith('hill')
    mesh.receiveShadow = true
    this.scene.add(mesh)
    if (!box.id.startsWith('flower') && !box.id.startsWith('stem') && !box.id.startsWith('rock')) this.blockers.push(mesh)
  }

  private addMover(def: MoverDef): void {
    const mesh = this.meshFor(def, true)
    const pose = evalMover(def, 0)
    mesh.position.set(pose.x, pose.y, pose.z)
    this.scene.add(mesh)
    this.blockers.push(mesh)
    this.movers.push({ def, mesh })
  }

  private addBlink(def: BlinkDef): void {
    const mat = this.neon(def.color, true)
    mat.transparent = true
    const mesh = new Mesh(this.geometry(def.w, def.h, def.d, false), mat)
    mesh.position.set(def.x, def.y, def.z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)
    this.blinks.push({ def, mesh })
  }

  private addSweeper(def: SweeperDef): void {
    const pivot = new Group()
    pivot.position.set(def.x, def.y, def.z)
    const arm = new Mesh(new BoxGeometry(def.length, 0.62, 0.62), this.neon(def.color, false))
    arm.position.x = def.length / 2
    arm.castShadow = true
    const hub = new Mesh(new CylinderGeometry(0.42, 0.42, 1.15, 12), this.neon('#f4f7fb', false))
    pivot.add(arm, hub)
    this.scene.add(pivot)
    this.sweepers.push({ def, pivot })
  }

  private addSign(sign: SignDef): void {
    const group = new Group()
    group.position.set(sign.x, sign.y, sign.z)
    group.rotation.y = sign.id.startsWith('sign-') ? Math.PI : sign.ry
    const frame = new Mesh(this.geometry(sign.w + 0.22, sign.h + 0.22, 0.16, true), this.plastic('#1b2433', 1, 1))
    const face = new Mesh(new PlaneGeometry(sign.w, sign.h), new MeshBasicMaterial({ map: signTexture(sign) }))
    face.position.z = 0.09
    const back = new Mesh(new PlaneGeometry(sign.w, sign.h), face.material)
    back.position.z = -0.09
    back.rotation.y = Math.PI
    group.add(frame, face, back)
    this.scene.add(group)
  }

  private dressCheckpoint(mesh: Mesh, box: BoxDef): void {
    const id = box.checkpointId ?? 0
    const source = mesh.material instanceof MeshStandardMaterial ? mesh.material : this.plastic(box.color, box.w, box.d)
    const mat = source.clone()
    mesh.material = mat
    const ring = new Mesh(
      new TorusGeometry(Math.min(box.w, box.d) * 0.28, 0.08, 8, 28),
      new MeshStandardMaterial({ color: '#ffe08a', emissive: '#ffd34a', emissiveIntensity: 0.4, roughness: 0.35 }),
    )
    ring.rotation.x = Math.PI / 2
    ring.position.y = box.h / 2 + 0.08
    mesh.add(ring)
    const badge = new Sprite(new SpriteMaterial({ map: numberTexture(id), transparent: true, depthTest: false }))
    badge.position.y = 2.15
    badge.scale.set(1.45, 1.45, 1)
    badge.renderOrder = 12
    mesh.add(badge)
    this.checkpoints.push({ id, mat, ring, badge, base: box.color })
  }

  private dressBelt(mesh: Mesh, box: BoxDef): void {
    const dir = Math.sign(box.conveyorZ ?? 1) || 1
    const count = Math.max(3, Math.round(box.d / 3))
    const arrows: Mesh[] = []
    const mat = new MeshBasicMaterial({ color: '#ffffff' })
    for (let i = 0; i < count; i++) {
      const arrow = new Mesh(this.arrowGeo, mat)
      arrow.rotation.x = dir > 0 ? Math.PI / 2 : -Math.PI / 2
      arrow.position.y = box.h / 2 + 0.08
      arrow.scale.setScalar(0.85)
      mesh.add(arrow)
      arrows.push(arrow)
    }
    this.belts.push({ arrows, dir, span: box.d * 0.8 })
  }

  private dressBounce(mesh: Mesh, box: BoxDef): void {
    const arrow = new Mesh(this.arrowGeo, new MeshBasicMaterial({ color: '#1b2433' }))
    arrow.position.y = box.h / 2 + 0.85
    arrow.scale.setScalar(1.15)
    arrow.userData.baseY = arrow.position.y
    arrow.userData.phase = box.z * 0.1
    mesh.add(arrow)
    this.bouncers.push(arrow)
  }

  private addTrophy(mesh: Mesh, box: BoxDef): void {
    const gold = new MeshStandardMaterial({
      color: '#ffd34a',
      metalness: 0.62,
      roughness: 0.28,
      emissive: '#ffb703',
      emissiveIntensity: 0.28,
    })
    const trophy = new Group()
    const cup = new Mesh(new CylinderGeometry(0.58, 0.36, 0.85, 18), gold)
    const foot = new Mesh(new CylinderGeometry(0.46, 0.52, 0.16, 18), gold)
    foot.position.y = -0.48
    const handle = new TorusGeometry(0.22, 0.055, 8, 18)
    const left = new Mesh(handle, gold)
    left.position.set(-0.52, 0.05, 0)
    const right = new Mesh(handle, gold)
    right.position.set(0.52, 0.05, 0)
    const star = new Mesh(new OctahedronGeometry(0.26, 0), gold)
    star.position.y = 0.72
    trophy.add(cup, foot, left, right, star)
    trophy.position.y = box.h / 2 + 0.7
    mesh.add(trophy)
    this.trophy = trophy
  }

  private buildClouds(): void {
    const mat = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#f4f8ff', emissiveIntensity: 0.2 })
    for (let i = 0; i < 7; i++) {
      const group = new Group()
      for (let p = 0; p < 3; p++) {
        const puff = new Mesh(new SphereGeometry(1, 12, 8), mat)
        puff.scale.set(1.8 + (p % 2) * 0.6, 1.05, 1.25)
        puff.position.x = (p - 1) * 1.5
        group.add(puff)
      }
      group.position.set(-50 + i * 22, 18 + (i % 3) * 2.4, -12 + (i % 4) * 28)
      this.scene.add(group)
      this.clouds.push({ group, speed: 0.7 + (i % 3) * 0.35 })
    }
  }

  private meshFor(box: VisualBox, rounded: boolean): Mesh {
    const mat =
      box.material === 'water' ? this.waterMat : box.material === 'lava' ? this.lavaMat : box.material === 'neon' ? this.neon(box.color, false) : this.plastic(box.color, box.w, box.d)
    const mesh = new Mesh(this.geometry(box.w, box.h, box.d, rounded && box.material === 'plastic'), mat)
    mesh.position.set(box.x, box.y, box.z)
    mesh.castShadow = box.material === 'plastic'
    mesh.receiveShadow = box.material !== 'water'
    return mesh
  }

  private geometry(w: number, h: number, d: number, rounded: boolean): BufferGeometry {
    const min = Math.min(w, h, d)
    const radius = rounded ? Math.min(0.16, min * 0.18) : 0
    const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${radius.toFixed(3)}`
    let geo = this.geos.get(key)
    if (!geo) {
      geo = radius >= 0.04 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new BoxGeometry(w, h, d)
      this.geos.set(key, geo)
    }
    return geo
  }

  private plastic(color: string, w: number, d: number): MeshStandardMaterial {
    const sx = Math.max(1, Math.round(w))
    const sy = Math.max(1, Math.round(d))
    const key = `${color}|${sx}|${sy}`
    let mat = this.plastics.get(key)
    if (!mat) {
      const map = this.stud.clone()
      map.wrapS = RepeatWrapping
      map.wrapT = RepeatWrapping
      map.repeat.set(sx, sy)
      map.colorSpace = SRGBColorSpace
      map.anisotropy = this.stud.anisotropy
      mat = new MeshStandardMaterial({ color, map, roughness: 0.4, metalness: 0.02 })
      this.plastics.set(key, mat)
    }
    return mat
  }

  private neon(color: string, unique: boolean): MeshStandardMaterial {
    let shared = this.neons.get(color)
    if (!shared) {
      shared = new MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.8,
        roughness: 0.24,
        metalness: 0.05,
      })
      this.neons.set(color, shared)
      this.neonMats.push(shared)
    }
    if (!unique) return shared
    const clone = shared.clone()
    this.neonMats.push(clone)
    return clone
  }
}

function studTexture(anisotropy: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const g = canvas.getContext('2d')
  if (g) {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, 64, 64)
    g.strokeStyle = '#c5cad3'
    g.lineWidth = 3
    g.strokeRect(1.5, 1.5, 61, 61)
    const stud = g.createRadialGradient(26, 24, 2, 32, 32, 16)
    stud.addColorStop(0, '#ffffff')
    stud.addColorStop(0.55, '#e7e9ee')
    stud.addColorStop(1, '#b7bec8')
    g.fillStyle = stud
    g.beginPath()
    g.arc(32, 32, 13, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#9aa3b0'
    g.lineWidth = 1.5
    g.stroke()
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = anisotropy
  return tex
}

function stripeTexture(a: string, b: string, anisotropy: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const g = canvas.getContext('2d')
  if (g) {
    g.fillStyle = a
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = b
    g.fillRect(0, 8, 64, 6)
    g.fillRect(0, 28, 64, 10)
    g.fillRect(0, 50, 64, 4)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.repeat.set(12, 28)
  tex.anisotropy = anisotropy
  return tex
}

function skyDome(): Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')
  if (g) {
    const sky = g.createLinearGradient(0, 0, 0, 256)
    sky.addColorStop(0, '#2f6dff')
    sky.addColorStop(0.38, '#63b4ff')
    sky.addColorStop(0.62, '#b7e4ff')
    sky.addColorStop(0.8, '#fff0d2')
    sky.addColorStop(1, '#8ecf6b')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 256)
    const glow = g.createRadialGradient(360, 78, 4, 360, 78, 48)
    glow.addColorStop(0, 'rgba(255, 250, 220, 0.95)')
    glow.addColorStop(1, 'rgba(255, 250, 220, 0)')
    g.fillStyle = glow
    g.beginPath()
    g.arc(360, 78, 48, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  const mesh = new Mesh(
    new SphereGeometry(480, 32, 20),
    new MeshBasicMaterial({ map: tex, side: BackSide, depthWrite: false, fog: false }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return mesh
}

function signTexture(sign: SignDef): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  if (!g) return tex
  g.fillStyle = sign.bg
  g.fillRect(0, 0, 512, 256)
  g.strokeStyle = '#1b2433'
  g.lineWidth = 14
  g.strokeRect(10, 10, 492, 236)
  g.fillStyle = sign.fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fit(g, sign.title, 460, 78, 800)
  g.fillText(sign.title, 256, 92)
  fit(g, sign.sub, 460, 36, 700)
  g.fillText(sign.sub, 256, 172)
  tex.needsUpdate = true
  return tex
}

function fit(g: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight: number): void {
  let next = size
  g.font = `${weight} ${next}px Trebuchet MS, Verdana, sans-serif`
  while (next > 18 && g.measureText(text).width > maxWidth) {
    next -= 2
    g.font = `${weight} ${next}px Trebuchet MS, Verdana, sans-serif`
  }
}

function numberTexture(n: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  if (!g) return tex
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(64, 64, 56, 0, Math.PI * 2)
  g.fill()
  g.lineWidth = 8
  g.strokeStyle = '#1b2433'
  g.stroke()
  g.fillStyle = '#1b2433'
  g.font = '800 68px Trebuchet MS, Verdana, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(String(n), 64, 70)
  tex.needsUpdate = true
  return tex
}

function arrowGeometry(): ShapeGeometry {
  const shape = new Shape()
  shape.moveTo(0, 0.62)
  shape.lineTo(0.46, -0.08)
  shape.lineTo(0.18, -0.08)
  shape.lineTo(0.18, -0.58)
  shape.lineTo(-0.18, -0.58)
  shape.lineTo(-0.18, -0.08)
  shape.lineTo(-0.46, -0.08)
  return new ShapeGeometry(shape)
}
