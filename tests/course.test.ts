import { describe, expect, it } from 'vitest'
import {
  aabbIntersects,
  blinkVisible,
  boxToAABB,
  checkpointFeet,
  course,
  evalMover,
  sampleCourse,
  spawnPoint,
  sweeperKillBoxes,
} from '../shared/course'
import { applyRespawn, bodyOverlaps, createBody, stepBody, type Control } from '../shared/physics'
import { createRun, tryCheckpoint } from '../shared/run'
import type { AABB } from '../shared/types'

describe('obby course', () => {
  it('has ten ordered checkpoints and a real finish', () => {
    expect(course.checkpoints.map((mark) => mark.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    const zs = course.checkpoints.map((mark) => mark.z)
    expect([...zs].sort((a, b) => a - b)).toEqual(zs)
    expect(course.finish.id).toBe(10)
    expect(course.checkpoints[9]!.z).toBeGreaterThan(280)
    expect(checkpointFeet(1)).toEqual({
      x: course.checkpoints[0]!.x,
      y: course.checkpoints[0]!.y,
      z: course.checkpoints[0]!.z,
    })
    for (let i = 0; i < 8; i++) {
      const spot = spawnPoint(i)
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(16)
    }
  })

  it('keeps spawn, checkpoints, and static geometry out of hazards', () => {
    const solids = course.boxes.filter((box) => box.role !== 'kill').map(boxToAABB)
    const kills = course.boxes.filter((box) => box.role === 'kill').map(boxToAABB)
    for (let i = 0; i < solids.length; i++) {
      for (let j = i + 1; j < solids.length; j++) {
        expect(aabbIntersects(solids[i]!, solids[j]!), `${solids[i]!.id} overlaps ${solids[j]!.id}`).toBe(false)
      }
    }
    for (const solid of solids) {
      for (const kill of kills) {
        expect(aabbIntersects(solid, kill), `${solid.id} overlaps ${kill.id}`).toBe(false)
      }
    }
    const frame = sampleCourse(0, 0)
    const spots = [course.spawn, ...course.checkpoints]
    for (const spot of spots) {
      const body = createBody(spot.x, spot.y, spot.z)
      expect(frame.solids.some((box) => bodyOverlaps(body, box)), `sunk at ${spot.z}`).toBe(false)
      expect(frame.kills.some((box) => bodyOverlaps(body, box)), `killed at ${spot.z}`).toBe(false)
      if ('id' in spot) {
        expect(frame.triggers.some((box) => box.checkpointId === spot.id && bodyOverlaps(body, box))).toBe(true)
      }
    }
  })

  it('blinks, lifts, and sweeps with a safe window', () => {
    const blink = course.blinks[0]!
    expect(blinkVisible(blink, 0)).toBeTypeOf('boolean')
    let shown = 0
    let hidden = 0
    for (let t = 0; t < blink.on + blink.off; t += 0.05) {
      if (blinkVisible(blink, t)) shown++
      else hidden++
    }
    expect(shown).toBeGreaterThan(0)
    expect(hidden).toBeGreaterThan(0)

    const lift = course.movers.find((mover) => mover.axis === 'y')!
    const bottom = evalMover(lift, 0).y
    let min = Infinity
    let max = -Infinity
    for (let t = 0; t < lift.period; t += 0.05) {
      const y = evalMover(lift, t).y
      min = Math.min(min, y)
      max = Math.max(max, y)
    }
    expect(Math.abs(min - lift.y)).toBeLessThan(0.05)
    expect(max - min).toBeCloseTo(lift.amp, 1)
    expect(evalMover(lift, 0.2).y).toBeGreaterThan(bottom)

    const bridge = course.boxes.find((box) => box.id === 's5-bridge')!
    const sweeper = course.sweepers.find((item) => item.id === 's5-sw1')!
    const stand: AABB = {
      id: 'stand',
      minX: -0.5,
      maxX: 0.5,
      minY: bridge.y + bridge.h / 2,
      maxY: bridge.y + bridge.h / 2 + 3,
      minZ: sweeper.z - 0.5,
      maxZ: sweeper.z + 0.5,
    }
    let hits = 0
    let clear = 0
    for (let t = 0; t < sweeper.period; t += 0.04) {
      const pieces = sweeperKillBoxes(sweeper, t)
      if (pieces.some((piece) => aabbIntersects(stand, piece))) hits++
      else clear++
    }
    expect(hits).toBeGreaterThan(0)
    expect(clear).toBeGreaterThan(0)

    const lip = boxToAABB(course.boxes.find((box) => box.id === 's5-lip')!)
    const pad = boxToAABB(course.boxes.find((box) => box.id === 'cp-5')!)
    for (let t = 0; t < 6; t += 0.05) {
      const pieces = course.sweepers.flatMap((item) => sweeperKillBoxes(item, t))
      expect(pieces.some((piece) => aabbIntersects(piece, lip) || aabbIntersects(piece, pad))).toBe(false)
    }
  })

  it('can be started by jumping the stepping stones', () => {
    const body = createBody(course.spawn.x, course.spawn.y, course.spawn.z)
    const run = createRun()
    let deaths = 0
    const control = (solids: AABB[]): Control => {
      const feet = body.y - body.hy
      let next: AABB | null = null
      let best = Infinity
      for (const solid of solids) {
        if (solid.maxY > feet + 2.5 || solid.maxY < feet - 3) continue
        const centerZ = (solid.minZ + solid.maxZ) / 2
        if (centerZ < body.z + 0.35) continue
        if (solid.minZ > body.z + 16) continue
        const centerX = (solid.minX + solid.maxX) / 2
        const score = Math.max(0, solid.minZ - body.z) + Math.abs(centerX - body.x) * 0.35
        if (score < best) {
          best = score
          next = solid
        }
      }
      let wishX = 0
      if (next) {
        const centerX = (next.minX + next.maxX) / 2
        wishX = Math.max(-1, Math.min(1, (centerX - body.x) / 1.6))
      }
      const supported = solids.some((solid) => {
        if (Math.abs(solid.maxY - feet) > 0.45) return false
        if (body.x <= solid.minX + 0.05 || body.x >= solid.maxX - 0.05) return false
        return body.z + 1.3 > solid.minZ && body.z + 1.3 < solid.maxZ
      })
      return { wishX, wishZ: 1, jumpPressed: body.onGround && !supported, jumpHeld: true }
    }

    for (let i = 0; i < 30 * 60 && run.checkpoint < 1; i++) {
      const time = i / 60
      const world = sampleCourse(time, Math.max(0, time - 1 / 60))
      const result = stepBody(body, control(world.solids), 1 / 60, world)
      if (result.checkpoint != null) tryCheckpoint(run, result.checkpoint, i * 16)
      if (result.killed) {
        deaths++
        applyRespawn(body, checkpointFeet(run.checkpoint))
        if (deaths > 6) break
      }
    }
    expect(run.checkpoint, `deaths=${deaths} at ${body.x.toFixed(1)},${body.y.toFixed(1)},${body.z.toFixed(1)}`).toBeGreaterThanOrEqual(1)
  })
})
