import type { AABB } from './types'

export const PHYS = {
  gravity: 84,
  jumpVel: 30,
  walkSpeed: 16,
  groundAccel: 16,
  airAccel: 1.8,
  coyoteTime: 0.14,
  jumpBuffer: 0.14,
  skin: 0.04,
  stepHeight: 1.15,
  snapDist: 1.05,
  maxFall: -55,
  killY: -8,
  hy: 2.4,
  hx: 0.58,
  hz: 0.58,
  maxHoriz: 62,
}

export interface Body {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  hx: number
  hy: number
  hz: number
  onGround: boolean
  coyote: number
  jumpBuffer: number
  groundMoverId: string | null
  conveyorX: number
  conveyorZ: number
  carryVx: number
  carryVy: number
  carryVz: number
  invuln: number
  canCut: boolean
}

export interface Control {
  wishX: number
  wishZ: number
  jumpPressed: boolean
  jumpHeld: boolean
}

export interface WorldFrame {
  solids: AABB[]
  kills: AABB[]
  triggers: AABB[]
  moverDeltas: Record<string, { x: number; y: number; z: number }>
}

export interface StepResult {
  jumped: boolean
  bounced: boolean
  killed: boolean
  checkpoint: number | null
  finished: boolean
}

export function createBody(x: number, feetY: number, z: number): Body {
  return {
    x,
    y: feetY + PHYS.hy + PHYS.skin,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    hx: PHYS.hx,
    hy: PHYS.hy,
    hz: PHYS.hz,
    onGround: true,
    coyote: PHYS.coyoteTime,
    jumpBuffer: 0,
    groundMoverId: null,
    conveyorX: 0,
    conveyorZ: 0,
    carryVx: 0,
    carryVy: 0,
    carryVz: 0,
    invuln: 0,
    canCut: false,
  }
}

export function applyRespawn(body: Body, feet: { x: number; y: number; z: number }): void {
  body.x = feet.x
  body.y = feet.y + body.hy + PHYS.skin
  body.z = feet.z
  body.vx = 0
  body.vy = 0
  body.vz = 0
  body.onGround = true
  body.coyote = PHYS.coyoteTime
  body.jumpBuffer = 0
  body.groundMoverId = null
  body.conveyorX = 0
  body.conveyorZ = 0
  body.carryVx = 0
  body.carryVy = 0
  body.carryVz = 0
  body.invuln = 0.75
  body.canCut = false
}

export function bodyOverlaps(body: Pick<Body, 'x' | 'y' | 'z' | 'hx' | 'hy' | 'hz'>, box: AABB): boolean {
  return overlaps(body.x, body.y, body.z, body.hx, body.hy, body.hz, box)
}

function overlaps(x: number, y: number, z: number, hx: number, hy: number, hz: number, box: AABB): boolean {
  return (
    x - hx < box.maxX - 1e-4 &&
    x + hx > box.minX + 1e-4 &&
    y - hy < box.maxY - 1e-4 &&
    y + hy > box.minY + 1e-4 &&
    z - hz < box.maxZ - 1e-4 &&
    z + hz > box.minZ + 1e-4
  )
}

function horizOverlap(body: Body, box: AABB): boolean {
  return (
    body.x - body.hx < box.maxX - 1e-4 &&
    body.x + body.hx > box.minX + 1e-4 &&
    body.z - body.hz < box.maxZ - 1e-4 &&
    body.z + body.hz > box.minZ + 1e-4
  )
}

function blockedAt(x: number, y: number, z: number, body: Body, solids: AABB[]): boolean {
  for (const box of solids) {
    if (overlaps(x, y, z, body.hx, body.hy, body.hz, box)) return true
  }
  return false
}

function resolveHorizontal(axis: 'x' | 'z', delta: number, body: Body, solids: AABB[]): void {
  if (delta === 0) return
  if (axis === 'x') body.x += delta
  else body.z += delta
  for (let pass = 0; pass < 3; pass++) {
    let hit = false
    for (const box of solids) {
      if (!bodyOverlaps(body, box)) continue
      hit = true
      const feet = body.y - body.hy
      const rise = box.maxY - feet
      if (rise > 0.02 && rise <= PHYS.stepHeight && body.vy <= 4) {
        const raised = box.maxY + body.hy + PHYS.skin
        const others = solids.filter((solid) => solid !== box)
        if (!blockedAt(body.x, raised, body.z, body, others)) {
          body.y = raised
          body.vy = Math.min(0, body.vy)
          continue
        }
      }
      if (axis === 'x') {
        body.x = delta > 0 ? box.minX - body.hx - PHYS.skin : box.maxX + body.hx + PHYS.skin
        body.vx = 0
      } else {
        body.z = delta > 0 ? box.minZ - body.hz - PHYS.skin : box.maxZ + body.hz + PHYS.skin
        body.vz = 0
      }
    }
    if (!hit) break
  }
}

function resolveVertical(dy: number, body: Body, solids: AABB[]): AABB | null {
  const prevFeet = body.y - body.hy
  body.y += dy
  let support: AABB | null = null
  if (dy < 0) {
    const newFeet = body.y - body.hy
    let best: AABB | null = null
    let bestTop = -Infinity
    for (const box of solids) {
      if (!horizOverlap(body, box)) continue
      const top = box.maxY
      if (prevFeet >= top - 0.08 && newFeet <= top + 0.02 && top >= bestTop) {
        best = box
        bestTop = top
      }
    }
    if (best) {
      body.y = best.maxY + body.hy + PHYS.skin
      body.vy = 0
      body.onGround = true
      support = best
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const box of solids) {
      if (!bodyOverlaps(body, box)) continue
      const penUp = box.maxY - (body.y - body.hy)
      const penDown = body.y + body.hy - box.minY
      if (penUp < penDown) {
        body.y = box.maxY + body.hy + PHYS.skin
        body.vy = 0
        body.onGround = true
        support = box
      } else {
        body.y = box.minY - body.hy - PHYS.skin
        if (body.vy > 0) body.vy = 0
      }
    }
  }
  return support
}

function snapToGround(body: Body, solids: AABB[], support: AABB | null): AABB | null {
  const feet = body.y - body.hy
  let best: AABB | null = null
  let bestTop = -Infinity
  for (const box of solids) {
    if (!horizOverlap(body, box)) continue
    const top = box.maxY
    if (top > feet + 0.08) continue
    if (feet - top > PHYS.snapDist) continue
    if (top > bestTop) {
      bestTop = top
      best = box
    }
  }
  if (!best) return support
  const raised = bestTop + body.hy + PHYS.skin
  if (blockedAt(body.x, raised, body.z, body, solids.filter((box) => box !== best))) {
    return support
  }
  body.y = raised
  body.vy = 0
  body.onGround = true
  return best
}

function emptyResult(): StepResult {
  return { jumped: false, bounced: false, killed: false, checkpoint: null, finished: false }
}

export function stepBody(body: Body, input: Control, dt: number, world: WorldFrame): StepResult {
  const result = emptyResult()
  if (!(dt > 0) || dt > 0.08) return result

  if (body.invuln > 0) body.invuln = Math.max(0, body.invuln - dt)

  const mover = body.groundMoverId ? world.moverDeltas[body.groundMoverId] : undefined
  if (mover) {
    body.x += mover.x
    body.y += mover.y
    body.z += mover.z
    body.carryVx = mover.x / dt
    body.carryVy = mover.y / dt
    body.carryVz = mover.z / dt
  } else if (!body.groundMoverId) {
    body.carryVx = 0
    body.carryVy = 0
    body.carryVz = 0
  }

  if (input.jumpPressed) body.jumpBuffer = PHYS.jumpBuffer
  else body.jumpBuffer = Math.max(0, body.jumpBuffer - dt)

  let wx = input.wishX
  let wz = input.wishZ
  const wishMag = Math.hypot(wx, wz)
  if (wishMag > 1) {
    wx /= wishMag
    wz /= wishMag
  }
  let targetX = wx * PHYS.walkSpeed
  let targetZ = wz * PHYS.walkSpeed
  if (body.onGround) {
    targetX += body.conveyorX
    targetZ += body.conveyorZ
  }
  const rate = body.onGround ? PHYS.groundAccel : PHYS.airAccel
  const blend = 1 - Math.exp(-rate * dt)
  body.vx += (targetX - body.vx) * blend
  body.vz += (targetZ - body.vz) * blend
  const horiz = Math.hypot(body.vx, body.vz)
  if (horiz > PHYS.maxHoriz) {
    body.vx = (body.vx / horiz) * PHYS.maxHoriz
    body.vz = (body.vz / horiz) * PHYS.maxHoriz
  }

  let jumped = false
  if (body.jumpBuffer > 0 && (body.onGround || body.coyote > 0)) {
    body.vy = PHYS.jumpVel + Math.max(0, body.carryVy)
    body.vx += body.carryVx
    body.vz += body.carryVz
    body.onGround = false
    body.coyote = 0
    body.jumpBuffer = 0
    body.groundMoverId = null
    body.carryVx = 0
    body.carryVy = 0
    body.carryVz = 0
    body.canCut = true
    jumped = true
    result.jumped = true
  }

  if (body.canCut && !input.jumpHeld && body.vy > 0) {
    body.vy *= 0.48
    body.canCut = false
  }

  body.vy = Math.max(PHYS.maxFall, body.vy - PHYS.gravity * dt)
  body.onGround = false

  resolveHorizontal('x', body.vx * dt, body, world.solids)
  resolveHorizontal('z', body.vz * dt, body, world.solids)
  let support = resolveVertical(body.vy * dt, body, world.solids)
  if (!jumped && body.vy <= 0) support = snapToGround(body, world.solids, support)

  if (body.onGround) body.coyote = PHYS.coyoteTime
  else if (!jumped) body.coyote = Math.max(0, body.coyote - dt)

  if (support?.bounceVy && !jumped && body.vy <= 0.01) {
    body.vy = support.bounceVy
    if (support.bounceVz) body.vz = Math.max(body.vz, support.bounceVz)
    body.onGround = false
    body.coyote = 0
    body.groundMoverId = null
    body.canCut = false
    result.bounced = true
    support = null
  }

  if (body.onGround && support) {
    body.conveyorX = support.conveyorX ?? 0
    body.conveyorZ = support.conveyorZ ?? 0
    body.groundMoverId = support.moverId ?? null
  } else {
    body.conveyorX = 0
    body.conveyorZ = 0
    if (!body.onGround) body.groundMoverId = null
  }

  if (body.invuln <= 0) {
    if (body.y - body.hy < PHYS.killY) result.killed = true
    else {
      for (const kill of world.kills) {
        if (bodyOverlaps(body, kill)) {
          result.killed = true
          break
        }
      }
    }
  }

  for (const trigger of world.triggers) {
    if (!bodyOverlaps(body, trigger)) continue
    if (trigger.checkpointId != null && (result.checkpoint == null || trigger.checkpointId > result.checkpoint)) {
      result.checkpoint = trigger.checkpointId
    }
    if (trigger.finish) result.finished = true
  }

  return result
}
