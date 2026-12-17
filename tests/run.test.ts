import { describe, expect, it } from 'vitest'
import { cameraRelativeWish, formatTime, lerpAngle } from '../shared/format'
import { createRun, noteMovement, resetRun, stageLabel, tryCheckpoint, tryFinish } from '../shared/run'

describe('run rules', () => {
  it('formats times and camera-relative movement', () => {
    expect(formatTime(0)).toBe('0:00.00')
    expect(formatTime(1250)).toBe('0:01.25')
    expect(formatTime(65040)).toBe('1:05.04')
    expect(cameraRelativeWish(0, 1, 0)).toEqual({ x: 0, z: 1 })
    expect(cameraRelativeWish(1, 0, 0).x).toBeCloseTo(1)
    expect(cameraRelativeWish(0, 1, Math.PI / 2).x).toBeCloseTo(1)
    expect(lerpAngle(0.1, Math.PI * 2 - 0.1, 0.5)).toBeCloseTo(0)
    expect(stageLabel(0)).toContain('Stepping Stones')
    expect(stageLabel(10)).toBe('Victory!')
  })

  it('accepts checkpoints in order and records a finish', () => {
    const run = createRun()
    expect(tryCheckpoint(run, 2, 1000)).toBe(false)
    expect(tryCheckpoint(run, 1, 1000)).toBe(true)
    expect(tryCheckpoint(run, 2, 1100)).toBe(false)
    expect(tryCheckpoint(run, 2, 1400)).toBe(true)
    for (let id = 3; id <= 10; id++) expect(tryCheckpoint(run, id, 1400 + id * 300)).toBe(true)
    expect(tryFinish(run, 2000)).toBe(false)
    noteMovement(run, 500, 0, 0)
    expect(run.startedAt).toBe(1000)
    expect(tryFinish(run, 1400 + 10 * 300 + 6000)).toBe(true)
    expect(run.finishMs).toBeGreaterThan(5000)
    expect(tryFinish(run, 99999)).toBe(false)
  })

  it('starts the timer after leaving spawn and can reset', () => {
    const run = createRun()
    noteMovement(run, 50, 0, -3)
    expect(run.startedAt).toBeNull()
    noteMovement(run, 80, 0, 20)
    expect(run.startedAt).toBe(80)
    resetRun(run)
    expect(run.checkpoint).toBe(0)
    expect(run.startedAt).toBeNull()
    expect(run.finished).toBe(false)
  })
})
