export const STAGE_COUNT = 10
export const MIN_CHECKPOINT_GAP_MS = 250
export const MIN_FINISH_MS = 5000
/** Distance from the origin at which a run timer starts. The start island ends near 18. */
export const TIMER_START_RADIUS = 17
export const SPAWN_CENTER = { x: 0, z: 0 }

export const STAGE_NAMES = [
  'Stepping Stones',
  'Lava Leap',
  'Moving Platforms',
  'Blink Tiles',
  'Sweepers',
  'Bounce Pads',
  'Zigzag Beams',
  'Conveyors',
  'Elevators',
  'Final Gauntlet',
] as const

export interface RunState {
  checkpoint: number
  finished: boolean
  startedAt: number | null
  finishMs: number | null
  lastCheckpointAt: number
}

export function createRun(): RunState {
  return {
    checkpoint: 0,
    finished: false,
    startedAt: null,
    finishMs: null,
    lastCheckpointAt: -1e15,
  }
}

export function stageLabel(checkpoint: number): string {
  if (checkpoint >= STAGE_COUNT) return 'Victory!'
  const index = Math.max(0, Math.min(STAGE_COUNT - 1, checkpoint))
  return `Stage ${index + 1}/${STAGE_COUNT} · ${STAGE_NAMES[index]}`
}

export function noteMovement(run: RunState, now: number, x: number, z: number): void {
  if (run.startedAt != null || run.finished) return
  const dx = x - SPAWN_CENTER.x
  const dz = z - SPAWN_CENTER.z
  if (dx * dx + dz * dz > TIMER_START_RADIUS * TIMER_START_RADIUS) run.startedAt = now
}

export function tryCheckpoint(run: RunState, id: number, now: number): boolean {
  if (run.finished) return false
  if (!Number.isInteger(id) || id < 1 || id > STAGE_COUNT) return false
  if (id !== run.checkpoint + 1) return false
  if (now - run.lastCheckpointAt < MIN_CHECKPOINT_GAP_MS) return false
  run.checkpoint = id
  run.lastCheckpointAt = now
  if (run.startedAt == null) run.startedAt = now
  return true
}

export function tryFinish(run: RunState, now: number): boolean {
  if (run.finished) return false
  if (run.checkpoint < STAGE_COUNT) return false
  if (run.startedAt == null) return false
  const timeMs = now - run.startedAt
  if (timeMs < MIN_FINISH_MS) return false
  run.finished = true
  run.finishMs = timeMs
  return true
}

export function resetRun(run: RunState): void {
  run.checkpoint = 0
  run.finished = false
  run.startedAt = null
  run.finishMs = null
  run.lastCheckpointAt = -1e15
}
