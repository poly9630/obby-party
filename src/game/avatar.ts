import {
  BackSide,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { AvatarColors } from '../../shared/protocol'
import { damp } from '../../shared/format'

const OUTLINE = new MeshBasicMaterial({ color: '#1b2433', side: BackSide })

let faceMap: CanvasTexture | null = null
let shadowMap: CanvasTexture | null = null

function faceTexture(): CanvasTexture {
  if (faceMap) return faceMap
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (!g) return new CanvasTexture(canvas)
  g.clearRect(0, 0, 128, 128)
  g.fillStyle = '#1b2433'
  g.beginPath()
  g.ellipse(42, 54, 9, 13, 0, 0, Math.PI * 2)
  g.ellipse(86, 54, 9, 13, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(46, 49, 3.2, 0, Math.PI * 2)
  g.arc(90, 49, 3.2, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#1b2433'
  g.lineWidth = 6
  g.lineCap = 'round'
  g.beginPath()
  g.arc(64, 68, 26, 0.25, Math.PI - 0.25)
  g.stroke()
  faceMap = new CanvasTexture(canvas)
  faceMap.colorSpace = SRGBColorSpace
  return faceMap
}

function shadowTexture(): CanvasTexture {
  if (shadowMap) return shadowMap
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (!g) return new CanvasTexture(canvas)
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 60)
  grd.addColorStop(0, 'rgba(20, 28, 44, 0.55)')
  grd.addColorStop(1, 'rgba(20, 28, 44, 0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  shadowMap = new CanvasTexture(canvas)
  shadowMap.colorSpace = SRGBColorSpace
  return shadowMap
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

function nametagTexture(name: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const g = canvas.getContext('2d')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  if (!g) return texture
  g.clearRect(0, 0, 512, 128)
  g.font = '700 64px Trebuchet MS, Verdana, sans-serif'
  const label = name.slice(0, 16)
  const width = Math.min(470, Math.ceil(g.measureText(label).width + 56))
  const x = (512 - width) / 2
  g.fillStyle = 'rgba(18, 26, 40, 0.78)'
  roundRect(g, x, 22, width, 84, 28)
  g.fill()
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(label, 256, 68)
  texture.needsUpdate = true
  return texture
}

function limb(w: number, h: number, d: number, color: string, parent: Group, x: number, y: number, z: number): { pivot: Group; material: MeshStandardMaterial } {
  const pivot = new Group()
  pivot.position.set(x, y, z)
  parent.add(pivot)
  const radius = Math.min(0.12, w, h, d) * 0.28
  const geo = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.04, radius))
  const material = new MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.02 })
  const mesh = new Mesh(geo, material)
  mesh.position.y = -h / 2
  mesh.castShadow = true
  mesh.receiveShadow = true
  pivot.add(mesh)
  const shell = new Mesh(geo, OUTLINE)
  shell.position.y = -h / 2
  shell.scale.setScalar(1.07)
  pivot.add(shell)
  return { pivot, material }
}

export class Avatar {
  readonly group = new Group()
  private readonly rig = new Group()
  private readonly headMat: MeshStandardMaterial
  private readonly torsoMat: MeshStandardMaterial
  private readonly limbMats: MeshStandardMaterial[]
  private readonly armL: Group
  private readonly armR: Group
  private readonly legL: Group
  private readonly legR: Group
  private readonly tag: Sprite
  private readonly shadow: Mesh
  private phase = 0
  private flash = 0
  private groundY = 0
  private bob = 0

  constructor(name: string, colors: AvatarColors) {
    this.group.add(this.rig)
    const legH = 1.86
    const torsoH = 1.74
    const torsoW = 1.92
    const armL = limb(0.78, 1.72, 0.78, colors.head, this.rig, -1.42, legH + torsoH - 0.08, 0)
    const armR = limb(0.78, 1.72, 0.78, colors.head, this.rig, 1.42, legH + torsoH - 0.08, 0)
    const legL = limb(0.86, legH, 0.9, colors.legs, this.rig, -0.48, legH, 0)
    const legR = limb(0.86, legH, 0.9, colors.legs, this.rig, 0.48, legH, 0)
    const torso = limb(torsoW, torsoH, 0.96, colors.torso, this.rig, 0, legH + torsoH, 0)
    const headSize = 1.18
    const headY = legH + torsoH + headSize / 2
    const headGeo = new RoundedBoxGeometry(headSize, headSize, headSize, 3, 0.16)
    const headMat = new MeshStandardMaterial({ color: colors.head, roughness: 0.38, metalness: 0.02 })
    const head = new Mesh(headGeo, headMat)
    head.position.y = headY
    head.castShadow = true
    this.rig.add(head)
    const headShell = new Mesh(headGeo, OUTLINE)
    headShell.position.y = headY
    headShell.scale.setScalar(1.07)
    this.rig.add(headShell)
    const face = new Mesh(new PlaneGeometry(0.86, 0.86), new MeshBasicMaterial({ map: faceTexture(), transparent: true }))
    face.position.set(0, headY - 0.02, headSize / 2 + 0.02)
    this.rig.add(face)

    const tagTex = nametagTexture(name)
    this.tag = new Sprite(new SpriteMaterial({ map: tagTex, transparent: true, depthTest: false }))
    this.tag.position.y = headY + 1.15
    this.tag.scale.set(2.6, 0.65, 1)
    this.tag.renderOrder = 20
    this.group.add(this.tag)

    this.shadow = new Mesh(
      new PlaneGeometry(1.7, 1.7),
      new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
    )
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.06
    this.shadow.renderOrder = 1
    this.group.add(this.shadow)

    this.headMat = headMat
    this.torsoMat = torso.material
    this.limbMats = [armL.material, armR.material, legL.material, legR.material]
    this.armL = armL.pivot
    this.armR = armR.pivot
    this.legL = legL.pivot
    this.legR = legR.pivot
    this.setColors(colors)
  }

  setColors(colors: AvatarColors): void {
    this.headMat.color.set(colors.head)
    this.torsoMat.color.set(colors.torso)
    this.limbMats[0]?.color.set(colors.head)
    this.limbMats[1]?.color.set(colors.head)
    this.limbMats[2]?.color.set(colors.legs)
    this.limbMats[3]?.color.set(colors.legs)
  }

  setName(name: string): void {
    const material = this.tag.material
    const previous = material.map
    material.map = nametagTexture(name)
    material.needsUpdate = true
    previous?.dispose()
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
  }

  setYaw(yaw: number): void {
    this.group.rotation.y = yaw
  }

  hit(): void {
    this.flash = 0.55
  }

  update(dt: number, speed: number, grounded: boolean, vy: number): void {
    const moving = grounded && speed > 1.1
    this.phase += dt * (moving ? 7.5 + speed * 0.35 : 1.6)
    const swing = moving ? Math.sin(this.phase) * 0.85 : Math.sin(this.phase) * 0.08
    let arm = swing
    let leg = -swing * 0.9
    if (!grounded && vy > 1.5) {
      arm = -2.15
      leg = 0.35
    } else if (!grounded) {
      arm = -0.7
      leg = 0.55
    }
    this.armL.rotation.x = damp(this.armL.rotation.x, arm, 14, dt)
    this.armR.rotation.x = damp(this.armR.rotation.x, -arm, 14, dt)
    this.legL.rotation.x = damp(this.legL.rotation.x, leg, 14, dt)
    this.legR.rotation.x = damp(this.legR.rotation.x, -leg, 14, dt)
    this.bob = damp(this.bob, moving ? Math.abs(Math.sin(this.phase)) * 0.09 : 0, 10, dt)
    this.rig.position.y = this.bob
    const feet = this.group.position.y
    if (grounded) this.groundY = feet
    const lift = Math.max(0, feet - this.groundY)
    this.shadow.position.y = this.groundY - feet + 0.07
    const shadowMat = this.shadow.material as MeshBasicMaterial
    shadowMat.opacity = Math.max(0.14, 0.45 - lift * 0.06)
    const s = Math.max(0.55, 1.15 - lift * 0.07)
    this.shadow.scale.setScalar(s)
    this.flash = Math.max(0, this.flash - dt)
    const blink = this.flash > 0 && Math.sin(this.flash * 46) > 0
    for (const mat of [this.headMat, this.torsoMat, ...this.limbMats]) {
      mat.emissive.set(blink ? '#ffffff' : '#000000')
      mat.emissiveIntensity = blink ? 0.85 : 0.04
    }
  }
}
