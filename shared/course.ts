import { STAGE_NAMES } from './run'
import type { AABB } from './types'
import type { WorldFrame } from './physics'

export interface VisualBox {
  id: string
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  color: string
  material: 'plastic' | 'neon' | 'water' | 'lava'
  rotationY?: number
}

export interface BoxDef extends VisualBox {
  role: 'solid' | 'kill' | 'bounce' | 'conveyor' | 'checkpoint'
  checkpointId?: number
  finish?: boolean
  conveyorX?: number
  conveyorZ?: number
  bounceVy?: number
  bounceVz?: number
}

export interface MoverDef extends VisualBox {
  axis: 'x' | 'y'
  amp: number
  period: number
  phase: number
}

export interface BlinkDef extends VisualBox {
  on: number
  off: number
  phase: number
}

export interface SweeperDef {
  id: string
  x: number
  y: number
  z: number
  length: number
  radius: number
  period: number
  phase: number
  color: string
}

export interface SignDef {
  id: string
  title: string
  sub: string
  x: number
  y: number
  z: number
  ry: number
  w: number
  h: number
  bg: string
  fg: string
}

export interface CheckpointMark {
  id: number
  x: number
  y: number
  z: number
}

export interface CourseData {
  boxes: BoxDef[]
  decors: VisualBox[]
  movers: MoverDef[]
  blinks: BlinkDef[]
  sweepers: SweeperDef[]
  signs: SignDef[]
  checkpoints: CheckpointMark[]
  finish: CheckpointMark
  spawn: { x: number; y: number; z: number }
}

const C = {
  grass: '#63b34a',
  grass2: '#86c85a',
  teal: '#3ec6b0',
  island: '#6e5344',
  lava: '#ff2b2b',
  stone: '#d5dde6',
  mover: '#3d7dff',
  mover2: '#6aa4ff',
  blink: '#c084fc',
  blink2: '#a78bfa',
  bridge: '#f4a259',
  wood: '#d29a63',
  woodDark: '#a56b3c',
  bounce: '#d6ff3f',
  mint: '#b7f0c4',
  cyan: '#2ee0ff',
  orange: '#ff8a3d',
  elevator: '#f5f7fb',
  gold: '#ffd34a',
  gold2: '#ffe08a',
  cp: '#d7e1ec',
  pillar: '#f4f7fb',
  beam: '#e23b4a',
  trunk: '#6b4226',
  leaf: '#3ea844',
  leaf2: '#67c85a',
  flowerR: '#ff5d73',
  flowerY: '#ffd23f',
  rock: '#9aa6b2',
  water: '#1f6fe5',
  hill: '#4f9a3a',
}

export function spawnPoint(index: number): { x: number; y: number; z: number } {
  if (index <= 0) return { x: 0, y: 0, z: -3.2 }
  const col = (index - 1) % 4
  const row = Math.floor((index - 1) / 4)
  return { x: (col - 1.5) * 2.3, y: 0, z: -6.2 - row * 2.1 }
}

export function evalMover(mover: MoverDef, time: number): { x: number; y: number; z: number } {
  const omega = (Math.PI * 2 * time) / mover.period + mover.phase
  if (mover.axis === 'x') return { x: mover.x + Math.sin(omega) * mover.amp, y: mover.y, z: mover.z }
  const lift = (Math.sin(omega) * 0.5 + 0.5) * mover.amp
  return { x: mover.x, y: mover.y + lift, z: mover.z }
}

export function blinkVisible(blink: BlinkDef, time: number): boolean {
  const cycle = blink.on + blink.off
  const t = (((time + blink.phase) % cycle) + cycle) % cycle
  return t < blink.on
}

export function blinkAlpha(blink: BlinkDef, time: number): number {
  const cycle = blink.on + blink.off
  const t = (((time + blink.phase) % cycle) + cycle) % cycle
  if (t >= blink.on) return 0
  const fade = 0.28
  if (t > blink.on - fade) return Math.max(0, (blink.on - t) / fade)
  return 1
}

export function sweeperAngle(sweeper: SweeperDef, time: number): number {
  return (Math.PI * 2 * time) / sweeper.period + sweeper.phase
}

export function sweeperKillBoxes(sweeper: SweeperDef, time: number): AABB[] {
  const angle = sweeperAngle(sweeper, time)
  const boxes: AABB[] = []
  const segments = 4
  for (let i = 1; i <= segments; i++) {
    const radius = (sweeper.length * (i - 0.35)) / segments
    const cx = sweeper.x + Math.cos(angle) * radius
    const cz = sweeper.z + Math.sin(angle) * radius
    const half = sweeper.radius
    boxes.push({
      id: `${sweeper.id}-seg${i}`,
      minX: cx - half,
      maxX: cx + half,
      minY: sweeper.y - 0.55,
      maxY: sweeper.y + 0.55,
      minZ: cz - half,
      maxZ: cz + half,
    })
  }
  return boxes
}

export function boxToAABB(box: BoxDef): AABB {
  const aabb: AABB = {
    id: box.id,
    minX: box.x - box.w / 2,
    maxX: box.x + box.w / 2,
    minY: box.y - box.h / 2,
    maxY: box.y + box.h / 2,
    minZ: box.z - box.d / 2,
    maxZ: box.z + box.d / 2,
  }
  if (box.conveyorX) aabb.conveyorX = box.conveyorX
  if (box.conveyorZ) aabb.conveyorZ = box.conveyorZ
  if (box.bounceVy) aabb.bounceVy = box.bounceVy
  if (box.bounceVz) aabb.bounceVz = box.bounceVz
  if (box.checkpointId != null) aabb.checkpointId = box.checkpointId
  if (box.finish) aabb.finish = true
  return aabb
}

export function aabbIntersects(a: AABB, b: AABB): boolean {
  return a.minX < b.maxX - 0.02 && a.maxX > b.minX + 0.02 && a.minY < b.maxY - 0.02 && a.maxY > b.minY + 0.02 && a.minZ < b.maxZ - 0.02 && a.maxZ > b.minZ + 0.02
}

function triggerAbove(box: BoxDef): AABB {
  const top = box.y + box.h / 2
  const trigger: AABB = {
    id: `${box.id}:trig`,
    minX: box.x - box.w / 2,
    maxX: box.x + box.w / 2,
    minY: top,
    maxY: top + 3.2,
    minZ: box.z - box.d / 2,
    maxZ: box.z + box.d / 2,
  }
  if (box.checkpointId != null) trigger.checkpointId = box.checkpointId
  if (box.finish) trigger.finish = true
  return trigger
}

interface BuiltCourse {
  course: CourseData
  baked: { solids: AABB[]; kills: AABB[]; triggers: AABB[] }
}

function buildCourse(): BuiltCourse {
  const boxes: BoxDef[] = []
  const decors: VisualBox[] = []
  const movers: MoverDef[] = []
  const blinks: BlinkDef[] = []
  const sweepers: SweeperDef[] = []
  const signs: SignDef[] = []
  const checkpoints: CheckpointMark[] = []
  let finish: CheckpointMark = { id: 10, x: 0, y: 0, z: 0 }
  let zEdge = 0
  let yTop = 0
  let barN = 0
  const ranges: { z0: number; z1: number; y0: number }[] = []

  function put(o: {
    id: string
    x?: number
    top: number
    z: number
    w: number
    d: number
    h?: number
    color: string
    material?: BoxDef['material']
    role?: BoxDef['role']
    advance?: boolean
    checkpointId?: number
    finish?: boolean
    conveyorX?: number
    conveyorZ?: number
    bounceVy?: number
    bounceVz?: number
  }): BoxDef {
    const h = o.h ?? 1
    const def: BoxDef = {
      id: o.id,
      x: o.x ?? 0,
      y: o.top - h / 2,
      z: o.z,
      w: o.w,
      h,
      d: o.d,
      color: o.color,
      material: o.material ?? 'plastic',
      role: o.role ?? 'solid',
    }
    if (o.checkpointId != null) def.checkpointId = o.checkpointId
    if (o.finish) def.finish = true
    if (o.conveyorX) def.conveyorX = o.conveyorX
    if (o.conveyorZ) def.conveyorZ = o.conveyorZ
    if (o.bounceVy) def.bounceVy = o.bounceVy
    if (o.bounceVz) def.bounceVz = o.bounceVz
    boxes.push(def)
    if (o.advance !== false) {
      zEdge = Math.max(zEdge, def.z + def.d / 2)
      yTop = o.top
    }
    return def
  }

  function platform(o: {
    id: string
    x?: number
    top?: number
    gap?: number
    depth: number
    width?: number
    thick?: number
    color: string
    material?: BoxDef['material']
    role?: BoxDef['role']
    checkpointId?: number
    finish?: boolean
    conveyorX?: number
    conveyorZ?: number
    bounceVy?: number
    bounceVz?: number
  }): BoxDef {
    const gap = o.gap ?? 0
    const depth = o.depth
    const cz = zEdge + gap + depth / 2
    return put({
      id: o.id,
      x: o.x,
      top: o.top ?? yTop,
      z: cz,
      w: o.width ?? 8,
      d: depth,
      h: o.thick ?? 1,
      color: o.color,
      material: o.material,
      role: o.role,
      checkpointId: o.checkpointId,
      finish: o.finish,
      conveyorX: o.conveyorX,
      conveyorZ: o.conveyorZ,
      bounceVy: o.bounceVy,
      bounceVz: o.bounceVz,
    })
  }

  function decor(o: {
    id: string
    x: number
    y: number
    z: number
    w: number
    h: number
    d: number
    color: string
    material?: VisualBox['material']
  }): void {
    decors.push({
      id: o.id,
      x: o.x,
      y: o.y,
      z: o.z,
      w: o.w,
      h: o.h,
      d: o.d,
      color: o.color,
      material: o.material ?? 'plastic',
    })
  }

  function checkpoint(id: number, gap = 4, width = 11, depth = 11): BoxDef {
    const def = platform({
      id: `cp-${id}`,
      gap,
      depth,
      width,
      thick: 0.7,
      color: id === 10 ? C.gold : C.cp,
      role: 'checkpoint',
      checkpointId: id,
      finish: id === 10,
    })
    const top = def.y + def.h / 2
    const mark = { id, x: def.x, y: top, z: def.z }
    checkpoints.push(mark)
    if (id === 10) finish = mark
    return def
  }

  function pit(gap: number, lift = 1.05): void {
    const z0 = zEdge
    const z1 = zEdge + gap
    const top = yTop + lift
    const h = 0.7
    boxes.push({
      id: `kill-bar-${barN++}`,
      x: 0,
      y: top - h / 2,
      z: (z0 + z1) / 2,
      w: 12,
      h,
      d: 2.3,
      color: C.lava,
      material: 'neon',
      role: 'kill',
    })
    zEdge = z1
  }

  function addMover(o: {
    id: string
    gap?: number
    depth: number
    width?: number
    thick?: number
    x?: number
    top?: number
    axis: 'x' | 'y'
    amp: number
    period: number
    phase?: number
    color: string
  }): void {
    const gap = o.gap ?? 0
    const depth = o.depth
    const thick = o.thick ?? 1
    const top = o.top ?? yTop
    const cz = zEdge + gap + depth / 2
    zEdge = cz + depth / 2
    yTop = top
    movers.push({
      id: o.id,
      x: o.x ?? 0,
      y: top - thick / 2,
      z: cz,
      w: o.width ?? 8,
      h: thick,
      d: depth,
      color: o.color,
      material: 'plastic',
      axis: o.axis,
      amp: o.amp,
      period: o.period,
      phase: o.phase ?? 0,
    })
  }

  function addBlink(o: {
    id: string
    gap?: number
    depth?: number
    width?: number
    phase: number
    on?: number
    off?: number
    color?: string
    x?: number
  }): void {
    const gap = o.gap ?? 0.85
    const depth = o.depth ?? 5.4
    const width = o.width ?? 5.6
    const thick = 0.8
    const cz = zEdge + gap + depth / 2
    zEdge = cz + depth / 2
    blinks.push({
      id: o.id,
      x: o.x ?? 0,
      y: yTop - thick / 2,
      z: cz,
      w: width,
      h: thick,
      d: depth,
      color: o.color ?? C.blink,
      material: 'neon',
      on: o.on ?? 1.65,
      off: o.off ?? 0.62,
      phase: o.phase,
    })
  }

  function beginStage(n: number): void {
    ranges.push({ z0: zEdge, z1: zEdge, y0: yTop })
    signs.push({
      id: `sign-${n}`,
      title: String(n),
      sub: STAGE_NAMES[n - 1] ?? '',
      x: -7.2,
      y: yTop + 2.35,
      z: zEdge - 1.6,
      ry: Math.PI / 2,
      w: 3.5,
      h: 2.05,
      bg: '#1b2838',
      fg: '#ffffff',
    })
  }

  function endStage(): void {
    const range = ranges[ranges.length - 1]
    if (range) range.z1 = zEdge
  }

  function tree(x: number, z: number, h = 3.8): void {
    decor({ id: `trunk-${x}-${z}`, x, y: h / 2, z, w: 1.05, h, d: 1.05, color: C.trunk })
    decor({ id: `leaf-${x}-${z}`, x, y: h + 1.15, z, w: 3.3, h: 2.3, d: 3.3, color: C.leaf })
    decor({ id: `leaf2-${x}-${z}`, x: x + 0.2, y: h + 2.45, z: z - 0.1, w: 2.2, h: 1.6, d: 2.2, color: C.leaf2 })
  }

  put({ id: 'start', x: 0, top: 0, z: 0, w: 36, d: 36, h: 1, color: C.grass })
  put({ id: 'arch-l', x: -6.4, top: 6.15, z: 11, w: 1.7, d: 1.7, h: 6.15, color: C.pillar, advance: false })
  put({ id: 'arch-r', x: 6.4, top: 6.15, z: 11, w: 1.7, d: 1.7, h: 6.15, color: C.pillar, advance: false })
  put({ id: 'arch-top', x: 0, top: 7.5, z: 11, w: 14.6, d: 1.9, h: 1.35, color: C.beam, advance: false })
  signs.push({
    id: 'arch-sign',
    title: 'OBBY PARTY',
    sub: '10 stages to the podium',
    x: 0,
    y: 6.85,
    z: 9.85,
    ry: Math.PI,
    w: 8.2,
    h: 2.05,
    bg: '#fff6d8',
    fg: '#1c2430',
  })

  tree(14.6, -12)
  tree(-14.8, -8)
  tree(14.2, 6)
  tree(-14.2, 3.5)
  const flowers: Array<[number, number, string]> = [
    [-5.5, -1, C.flowerR],
    [4.6, 1.5, C.flowerY],
    [-7.5, 4.5, C.flowerY],
    [6.4, -5.5, C.flowerR],
    [1.5, -8, C.flowerR],
    [-2.2, 7, C.flowerY],
  ]
  for (const [fx, fz, color] of flowers) {
    decor({ id: `flower-${fx}`, x: fx, y: 0.45, z: fz, w: 0.7, h: 0.7, d: 0.7, color })
    decor({ id: `stem-${fx}`, x: fx, y: 0.28, z: fz, w: 0.22, h: 0.55, d: 0.22, color: C.leaf })
  }
  decor({ id: 'rock-a', x: -12, y: 0.45, z: -2, w: 1.6, h: 0.9, d: 1.3, color: C.rock })
  decor({ id: 'rock-b', x: 12.5, y: 0.4, z: -4, w: 1.3, h: 0.8, d: 1.5, color: C.rock })

  for (let i = 0; i < 8; i++) {
    decor({
      id: `hill-${i}`,
      x: i % 2 === 0 ? -30 : 32,
      y: 1.6,
      z: 30 + i * 48,
      w: 12,
      h: 3.2 + (i % 3),
      d: 16,
      color: i % 2 === 0 ? C.hill : '#3d86c8',
    })
  }

  beginStage(1)
  platform({ id: 's1-a', gap: 4.2, depth: 6, width: 6.2, color: C.grass2 })
  platform({ id: 's1-b', x: 2.5, gap: 4.6, depth: 6, width: 6, color: C.grass2 })
  platform({ id: 's1-c', x: -2.7, gap: 5.2, depth: 6, width: 6, top: 0.55, color: C.teal })
  platform({ id: 's1-d', x: 3.1, gap: 5.5, depth: 6, width: 6, color: C.teal })
  platform({ id: 's1-e', x: -0.8, gap: 6.2, depth: 6, width: 6.2, top: 1.35, color: C.grass })
  checkpoint(1, 5)
  endStage()

  beginStage(2)
  platform({ id: 's2-a', gap: 3, depth: 9, width: 10, color: C.island })
  pit(7.2)
  platform({ id: 's2-b', gap: 0, depth: 9, width: 10, color: C.island })
  pit(7.8)
  platform({ id: 's2-c', gap: 0, depth: 9, width: 10, color: C.island })
  pit(8.2)
  platform({ id: 's2-d', gap: 0, depth: 9, width: 10, color: C.island })
  checkpoint(2, 4)
  endStage()

  beginStage(3)
  platform({ id: 's3-lip', gap: 2, depth: 7, width: 10, color: C.stone })
  addMover({ id: 's3-a', gap: 6, depth: 8, width: 11, axis: 'x', amp: 4, period: 3.3, phase: 0, color: C.mover })
  addMover({ id: 's3-b', gap: 6, depth: 8, width: 11, axis: 'x', amp: 4, period: 3.6, phase: 2, color: C.mover2 })
  addMover({ id: 's3-c', gap: 6, depth: 8, width: 11, axis: 'x', amp: 3.5, period: 2.9, phase: 4.1, color: C.mover })
  checkpoint(3, 5)
  endStage()

  beginStage(4)
  platform({ id: 's4-lip', gap: 2, depth: 7, width: 10, color: C.stone })
  for (let i = 0; i < 5; i++) addBlink({ id: `s4-a-${i}`, gap: i === 0 ? 1.2 : 0.85, phase: i * 0.42 })
  platform({ id: 's4-safe', gap: 1.5, depth: 8, width: 10, color: C.stone })
  for (let i = 0; i < 4; i++) {
    addBlink({ id: `s4-b-${i}`, gap: 0.85, phase: 0.2 + i * 0.33, on: 1.28, off: 0.7, color: C.blink2 })
  }
  checkpoint(4, 2)
  endStage()

  beginStage(5)
  platform({ id: 's5-lip', gap: 2, depth: 8, width: 10, color: C.bridge })
  const bridge = platform({ id: 's5-bridge', gap: 1, depth: 42, width: 8, color: C.bridge })
  const bridgeTop = bridge.y + bridge.h / 2
  sweepers.push(
    {
      id: 's5-sw1',
      x: -6.3,
      y: bridgeTop + 1.85,
      z: bridge.z - 9,
      length: 10.2,
      radius: 0.7,
      period: 2.5,
      phase: 0.4,
      color: '#ffd60a',
    },
    {
      id: 's5-sw2',
      x: 6.3,
      y: bridgeTop + 1.85,
      z: bridge.z + 8,
      length: 10.2,
      radius: 0.7,
      period: 2.15,
      phase: 2.2,
      color: '#ff4d4d',
    },
  )
  checkpoint(5, 4)
  endStage()

  beginStage(6)
  for (let i = 0; i < 3; i++) {
    platform({
      id: `s6-bounce-${i}`,
      gap: i === 0 ? 3 : 0,
      depth: 5,
      width: 8,
      thick: 0.8,
      color: C.bounce,
      material: 'neon',
      role: 'bounce',
      bounceVy: 33,
      bounceVz: 18,
    })
    const launch = yTop
    platform({
      id: `s6-land-${i}`,
      gap: 4,
      depth: 18,
      width: 13,
      thick: 1,
      top: launch + 2.8,
      color: C.mint,
    })
  }
  checkpoint(6, 4)
  endStage()

  beginStage(7)
  const beamY = yTop
  const zig = [
    { x: 0, len: 14 },
    { x: 5.2, len: 14 },
    { x: 0.3, len: 12 },
    { x: -4.5, len: 12 },
  ]
  for (let i = 0; i < zig.length; i++) {
    const seg = zig[i]!
    put({
      id: `s7-beam-${i}`,
      x: seg.x,
      z: zEdge + seg.len / 2,
      top: beamY,
      w: 3.2,
      d: seg.len,
      h: 1,
      color: C.wood,
    })
    const next = zig[i + 1]
    if (!next) continue
    const span = Math.abs(next.x - seg.x) + 3.2
    put({
      id: `s7-joint-${i}`,
      x: (seg.x + next.x) / 2,
      z: zEdge + 1.6,
      top: beamY,
      w: span,
      d: 3.2,
      h: 1,
      color: C.woodDark,
    })
  }
  let sy = beamY
  let sz = zEdge + 1.5
  for (let i = 0; i < 6; i++) {
    sy -= 1
    put({ id: `s7-down-${i}`, x: 0, z: sz, top: sy, w: 6.5, d: 3, h: 1, color: i % 2 ? '#efe8dc' : C.wood })
    sz += 3
  }
  checkpoint(7, 3)
  endStage()

  beginStage(8)
  platform({
    id: 's8-boost',
    gap: 2,
    depth: 14,
    width: 10,
    color: C.cyan,
    material: 'neon',
    role: 'conveyor',
    conveyorZ: 20,
  })
  platform({ id: 's8-land', gap: 9, depth: 12, width: 12, color: C.stone })
  platform({
    id: 's8-rev',
    gap: 2,
    depth: 16,
    width: 10,
    color: C.orange,
    material: 'neon',
    role: 'conveyor',
    conveyorZ: -10,
  })
  platform({ id: 's8-after', gap: 3.2, depth: 10, width: 10, color: C.stone })
  platform({
    id: 's8-boost2',
    gap: 2,
    depth: 12,
    width: 10,
    color: C.cyan,
    material: 'neon',
    role: 'conveyor',
    conveyorZ: 26,
  })
  platform({ id: 's8-land2', gap: 11, depth: 12, width: 12, color: C.mint })
  checkpoint(8, 4)
  endStage()

  beginStage(9)
  platform({ id: 's9-lip', gap: 2, depth: 8, width: 10, color: C.stone })
  const liftBase = yTop
  addMover({
    id: 's9-el1',
    gap: 2,
    depth: 8,
    width: 8,
    axis: 'y',
    amp: 8,
    period: 4.4,
    phase: -Math.PI / 2,
    color: C.elevator,
  })
  platform({ id: 's9-ledge', gap: 2, depth: 10, width: 10, top: liftBase + 8, color: C.stone })
  const liftBase2 = yTop
  addMover({
    id: 's9-el2',
    gap: 2,
    depth: 8,
    width: 8,
    axis: 'y',
    amp: 8,
    period: 4.8,
    phase: -Math.PI / 2,
    color: C.elevator,
  })
  platform({ id: 's9-top', gap: 2, depth: 10, width: 11, top: liftBase2 + 8, color: C.stone })
  checkpoint(9, 3)
  endStage()

  beginStage(10)
  platform({ id: 's10-s1', gap: 4.5, depth: 6, width: 6.2, color: C.grass2 })
  platform({ id: 's10-s2', x: 2.2, gap: 6.3, depth: 6, width: 6, color: C.teal })
  platform({ id: 's10-isle', gap: 3, depth: 8, width: 9, color: C.island })
  pit(7.4)
  platform({ id: 's10-isle2', gap: 0, depth: 8, width: 9, color: C.island })
  addBlink({ id: 's10-bl1', gap: 1.4, phase: 0.15, on: 1.4, off: 0.55 })
  addBlink({ id: 's10-bl2', gap: 0.85, phase: 0.6, on: 1.4, off: 0.55, color: C.blink2 })
  platform({ id: 's10-lip', gap: 2, depth: 6, width: 8, color: C.bridge })
  const gauntlet = platform({ id: 's10-bridge', gap: 1, depth: 18, width: 7.5, color: C.bridge })
  const gauntletTop = gauntlet.y + gauntlet.h / 2
  sweepers.push({
    id: 's10-sw',
    x: -5.8,
    y: gauntletTop + 1.85,
    z: gauntlet.z,
    length: 9.5,
    radius: 0.68,
    period: 1.9,
    phase: 1,
    color: '#ffd60a',
  })
  platform({ id: 's10-mlip', gap: 3, depth: 6, width: 8, color: C.stone })
  addMover({ id: 's10-mov', gap: 5.5, depth: 8, width: 10, axis: 'x', amp: 3.5, period: 2.6, phase: 0.6, color: C.mover })
  let stairY = yTop
  let stairZ = zEdge + 1.5
  for (let i = 0; i < 5; i++) {
    stairY += 1
    if (i === 3) {
      stairZ += 3.5
      continue
    }
    put({ id: `s10-stair-${i}`, x: 0, z: stairZ, top: stairY, w: 6.5, d: 3, h: 1, color: i % 2 ? C.stone : '#e7edf4' })
    stairZ += 3
  }
  const podium = checkpoint(10, 3, 14, 14)
  put({
    id: 'podium-stand',
    x: podium.x,
    z: podium.z + 4,
    top: podium.y + podium.h / 2 + 2.2,
    w: 3,
    d: 3,
    h: 2.2,
    color: C.gold2,
    advance: false,
  })
  endStage()

  const lava = ranges[1]
  if (lava) {
    const lavaTop = lava.y0 - 1.2
    put({
      id: 'lava-pool',
      x: 0,
      top: lavaTop,
      z: (lava.z0 + lava.z1) / 2,
      w: 26,
      d: Math.max(8, lava.z1 - lava.z0 + 6),
      h: 2.2,
      color: C.lava,
      material: 'lava',
      role: 'kill',
      advance: false,
    })
  }

  put({
    id: 'void-water',
    x: 0,
    top: -1.5,
    z: 420,
    w: 220,
    d: 1200,
    h: 3,
    color: C.water,
    material: 'water',
    role: 'kill',
    advance: false,
  })

  const solids: AABB[] = []
  const kills: AABB[] = []
  const triggers: AABB[] = []
  for (const box of boxes) {
    const aabb = boxToAABB(box)
    if (box.role === 'kill') kills.push(aabb)
    else solids.push(aabb)
    if (box.checkpointId != null || box.finish) triggers.push(triggerAbove(box))
  }

  return {
    course: {
      boxes,
      decors,
      movers,
      blinks,
      sweepers,
      signs,
      checkpoints,
      finish,
      spawn: spawnPoint(0),
    },
    baked: { solids, kills, triggers },
  }
}

const built = buildCourse()
export const course = built.course
const baked = built.baked

export function checkpointFeet(id: number): { x: number; y: number; z: number } {
  if (id <= 0) return { ...course.spawn }
  const mark = course.checkpoints.find((cp) => cp.id === id)
  return mark ? { x: mark.x, y: mark.y, z: mark.z } : { ...course.spawn }
}

export function sampleCourse(time: number, prevTime: number): WorldFrame {
  const solids = baked.solids.slice()
  const kills = baked.kills.slice()
  const triggers = baked.triggers.slice()
  const moverDeltas: WorldFrame['moverDeltas'] = {}
  for (const mover of course.movers) {
    const before = evalMover(mover, prevTime)
    const after = evalMover(mover, time)
    moverDeltas[mover.id] = { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z }
    solids.push({
      id: mover.id,
      minX: after.x - mover.w / 2,
      maxX: after.x + mover.w / 2,
      minY: after.y - mover.h / 2,
      maxY: after.y + mover.h / 2,
      minZ: after.z - mover.d / 2,
      maxZ: after.z + mover.d / 2,
      moverId: mover.id,
    })
  }
  for (const blink of course.blinks) {
    if (!blinkVisible(blink, time)) continue
    solids.push({
      id: blink.id,
      minX: blink.x - blink.w / 2,
      maxX: blink.x + blink.w / 2,
      minY: blink.y - blink.h / 2,
      maxY: blink.y + blink.h / 2,
      minZ: blink.z - blink.d / 2,
      maxZ: blink.z + blink.d / 2,
    })
  }
  for (const sweeper of course.sweepers) {
    for (const piece of sweeperKillBoxes(sweeper, time)) kills.push(piece)
  }
  return { solids, kills, triggers, moverDeltas }
}
