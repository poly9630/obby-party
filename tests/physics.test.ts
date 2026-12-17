import { describe, expect, it } from 'vitest'
import type { AABB } from '../shared/types'
import { applyRespawn, createBody, PHYS, stepBody, type Control, type WorldFrame } from '../shared/physics'

function floor(top = 0, x = 0, z = 0, w = 30, d = 30): AABB {
  return {
    id: 'floor',
    minX: x - w / 2,
    maxX: x + w / 2,
    minY: top - 1,
    maxY: top,
    minZ: z - d / 2,
    maxZ: z + d / 2,
  }
}

function frame(solids: AABB[], extra: Partial<WorldFrame> = {}): WorldFrame {
  return { solids, kills: [], triggers: [], moverDeltas: {}, ...extra }
}

const still: Control = { wishX: 0, wishZ: 0, jumpPressed: false, jumpHeld: false }

describe('character physics', () => {
  it('lands on a floor and stands', () => {
    const body = createBody(0, 3, 0)
    body.onGround = false
    const world = frame([floor(0)])
    for (let i = 0; i < 180; i++) stepBody(body, still, 1 / 60, world)
    expect(body.onGround).toBe(true)
    expect(body.y - body.hy).toBeCloseTo(0, 1)
  })

  it('stops at a wall', () => {
    const body = createBody(-2, 0, 0)
    const wall: AABB = { id: 'wall', minX: 1, maxX: 2, minY: 0, maxY: 5, minZ: -2, maxZ: 2 }
    const world = frame([floor(0, 0, 0, 20, 20), wall])
    for (let i = 0; i < 90; i++) stepBody(body, { ...still, wishX: 1 }, 1 / 60, world)
    expect(body.x + body.hx).toBeLessThanOrEqual(1.08)
  })

  it('allows a coyote jump and then refuses one', () => {
    const airborne = createBody(0, 2, 0)
    airborne.onGround = false
    airborne.coyote = 0.1
    airborne.vy = -2
    const jumped = stepBody(airborne, { ...still, jumpPressed: true, jumpHeld: true }, 1 / 60, frame([]))
    expect(jumped.jumped).toBe(true)
    expect(airborne.vy).toBeGreaterThan(20)

    const late = createBody(0, 2, 0)
    late.onGround = false
    late.coyote = 0
    const missed = stepBody(late, { ...still, jumpPressed: true, jumpHeld: true }, 1 / 60, frame([]))
    expect(missed.jumped).toBe(false)
  })

  it('buffers a jump that lands shortly after the press', () => {
    const body = createBody(0, 0.3, 0)
    body.onGround = false
    body.coyote = 0
    const world = frame([floor(0)])
    let jumped = false
    for (let i = 0; i < 40; i++) {
      const result = stepBody(body, { ...still, jumpPressed: i === 0, jumpHeld: true }, 1 / 60, world)
      if (result.jumped) jumped = true
    }
    expect(jumped).toBe(true)
  })

  it('reaches a full jump and a shorter tap jump', () => {
    const full = createBody(0, 0, 0)
    const start = full.y
    let peak = full.y
    const world = frame([floor(0, 0, 0, 40, 40)])
    for (let i = 0; i < 130; i++) {
      stepBody(full, { ...still, jumpPressed: i === 0, jumpHeld: true }, 1 / 60, world)
      peak = Math.max(peak, full.y)
    }
    const height = peak - start
    expect(height).toBeGreaterThan(4.6)
    expect(height).toBeLessThan(6.2)

    const tap = createBody(0, 0, 0)
    let tapPeak = tap.y
    for (let i = 0; i < 80; i++) {
      stepBody(tap, { ...still, jumpPressed: i === 0, jumpHeld: i === 0 }, 1 / 60, world)
      tapPeak = Math.max(tapPeak, tap.y)
    }
    expect(tapPeak - start).toBeLessThan(height - 1)
  })

  it('steps up a one-stud stair and rides a moving platform', () => {
    const body = createBody(0, 0, -1)
    const step: AABB = { id: 'step', minX: -2, maxX: 2, minY: 0, maxY: 1, minZ: 1.2, maxZ: 30 }
    const world = frame([floor(0, 0, -2, 8, 8), step])
    let highest = body.y - body.hy
    for (let i = 0; i < 90; i++) {
      stepBody(body, { ...still, wishZ: 1 }, 1 / 60, world)
      highest = Math.max(highest, body.y - body.hy)
    }
    expect(body.z).toBeGreaterThan(2)
    expect(highest).toBeGreaterThan(0.8)

    const rider = createBody(0, 0, 0)
    rider.groundMoverId = 'm'
    const deck = floor(0, 0.45, 0, 10, 10)
    deck.moverId = 'm'
    deck.id = 'm'
    const carried = stepBody(
      rider,
      still,
      1 / 60,
      frame([deck], { moverDeltas: { m: { x: 0.45, y: 0, z: 0 } } }),
    )
    expect(carried.killed).toBe(false)
    expect(rider.x).toBeCloseTo(0.45, 2)
    expect(rider.onGround).toBe(true)
  })

  it('launches off bounce pads, speeds up on conveyors, and dies in hazards', () => {
    const pad = floor(0, 0, 0, 8, 8)
    pad.bounceVy = 33
    pad.bounceVz = 18
    const body = createBody(0, 0.5, 0)
    body.onGround = false
    body.vy = -1
    let bounced = false
    let peakVy = -Infinity
    for (let i = 0; i < 40; i++) {
      const result = stepBody(body, { ...still, wishZ: 1, jumpHeld: true }, 1 / 60, frame([pad]))
      if (result.bounced) bounced = true
      peakVy = Math.max(peakVy, body.vy)
    }
    expect(bounced).toBe(true)
    expect(peakVy).toBeGreaterThan(30)

    const belt = floor(0, 0, 0, 40, 40)
    belt.conveyorZ = 20
    const skater = createBody(0, 0, 0)
    for (let i = 0; i < 40; i++) stepBody(skater, still, 1 / 60, frame([belt]))
    expect(skater.vz).toBeGreaterThan(12)
    expect(skater.z).toBeGreaterThan(2)

    const kill: AABB = { id: 'lava', minX: -2, maxX: 2, minY: -1, maxY: 2, minZ: -2, maxZ: 2 }
    const victim = createBody(0, 0, 0)
    const died = stepBody(victim, still, 1 / 60, frame([floor()], { kills: [kill] }))
    expect(died.killed).toBe(true)
    victim.invuln = 0.4
    const safe = stepBody(victim, still, 1 / 60, frame([floor()], { kills: [kill] }))
    expect(safe.killed).toBe(false)

    const trigger: AABB = {
      id: 'cp',
      minX: -3,
      maxX: 3,
      minY: 0,
      maxY: 3,
      minZ: -3,
      maxZ: 3,
      checkpointId: 4,
      finish: true,
    }
    const toucher = createBody(0, 0, 0)
    const touched = stepBody(toucher, still, 1 / 60, frame([floor()], { triggers: [trigger] }))
    expect(touched.checkpoint).toBe(4)
    expect(touched.finished).toBe(true)

    applyRespawn(toucher, { x: 3, y: 1, z: 4 })
    expect(toucher.x).toBe(3)
    expect(toucher.y - toucher.hy).toBeCloseTo(1 + PHYS.skin, 2)
    expect(toucher.invuln).toBeGreaterThan(0)
  })
})
