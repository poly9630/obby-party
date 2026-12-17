import { describe, expect, it } from 'vitest'
import { DEFAULT_COLORS, sanitizeChat, sanitizeName } from '../shared/protocol'
import { PUBLIC_ROOM, ROOM_TTL_MS, RoomManager } from '../shared/rooms'

const colors = DEFAULT_COLORS

function finishRun(manager: RoomManager, now: { t: number }, name: string, at: number) {
  const start = now.t
  const joined = manager.join({ name, colors, mode: 'public' })
  if (!joined.ok) throw new Error(joined.error)
  now.t = start + 40
  manager.pose(joined.self.id, { x: 0, y: 3, z: 30, yaw: 0, vy: 0, grounded: true })
  for (let checkpoint = 1; checkpoint <= 10; checkpoint++) {
    now.t += 300
    if (!manager.checkpoint(joined.self.id, checkpoint)) throw new Error(`checkpoint ${checkpoint}`)
  }
  now.t = start + at
  const finished = manager.finish(joined.self.id)
  if (!finished?.timeMs) throw new Error('finish failed')
  return { id: joined.self.id, timeMs: finished.timeMs, board: finished.leaderboard }
}

describe('rooms', () => {
  it('sanitizes names and chat', () => {
    expect(sanitizeName('  Noob   King  ')).toBe('Noob King')
    expect(sanitizeName('')).toBe('Player')
    expect(sanitizeName('<script>')).toBe('script')
    expect(sanitizeChat('  hi\n there ')).toBe('hi there')
  })

  it('shares the public room and private codes', () => {
    const manager = new RoomManager()
    const a = manager.join({ name: 'Ada', colors, mode: 'public' })
    const b = manager.join({ name: 'Bea', colors, mode: 'public' })
    if (!a.ok || !b.ok) throw new Error('join failed')
    expect(a.roomCode).toBe(PUBLIC_ROOM)
    expect(b.roomCode).toBe(a.roomCode)
    expect(b.players).toHaveLength(2)

    const created = manager.join({ name: 'Cam', colors, mode: 'create' })
    if (!created.ok) throw new Error(created.error)
    expect(created.roomCode).toHaveLength(4)
    const joined = manager.join({ name: 'Dee', colors, mode: 'code', code: created.roomCode.toLowerCase() })
    if (!joined.ok) throw new Error(joined.error)
    expect(joined.players.map((player) => player.name).sort()).toEqual(['Cam', 'Dee'])
    const missing = manager.join({ name: 'Eve', colors, mode: 'code', code: 'ZZZZ' })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error).toMatch(/not found/i)

    const small = new RoomManager({ maxPlayers: 2 })
    expect(small.join({ name: 'A', colors, mode: 'public' }).ok).toBe(true)
    expect(small.join({ name: 'B', colors, mode: 'public' }).ok).toBe(true)
    const full = small.join({ name: 'C', colors, mode: 'public' })
    expect(full.ok).toBe(false)
  })

  it('tracks checkpoints, finishes, chat, reset, and empty rooms', () => {
    const clock = { t: 10_000 }
    const manager = new RoomManager({ now: () => clock.t })
    const first = finishRun(manager, clock, 'Fast', 20_000)
    const second = finishRun(manager, clock, 'Slow', 30_000)
    expect(first.timeMs).toBeLessThan(second.timeMs)
    expect(second.board.map((entry) => entry.name)).toEqual(['Fast', 'Slow'])

    const skipped = manager.checkpoint(first.id, 3)
    expect(skipped).toBeNull()
    const early = manager.join({ name: 'Early', colors, mode: 'public' })
    if (!early.ok) throw new Error('join')
    expect(manager.finish(early.self.id)).toBeNull()

    clock.t += 10
    manager.pose(early.self.id, { x: 4, y: 3, z: 1, yaw: 1, vy: 0, grounded: true })
    expect(manager.poses(PUBLIC_ROOM).find((pose) => pose.id === early.self.id)?.x).toBe(4)
    manager.pose(early.self.id, { x: 9999, y: 0, z: 0, yaw: 0, vy: 0, grounded: true })
    expect(manager.poses(PUBLIC_ROOM).find((pose) => pose.id === early.self.id)?.x).toBe(4)

    const hello = manager.chat(early.self.id, 'hello')
    expect(hello.ok).toBe(true)
    const rushed = manager.chat(early.self.id, 'again')
    expect(rushed.ok).toBe(false)
    clock.t += 500
    expect(manager.chat(early.self.id, 'later').ok).toBe(true)

    const reset = manager.reset(first.id)
    expect(reset?.checkpoint).toBe(0)
    expect(reset?.bestMs).toBe(first.timeMs)

    const created = manager.join({ name: 'Private', colors, mode: 'create' })
    if (!created.ok) throw new Error(created.error)
    manager.leave(created.self.id)
    clock.t += ROOM_TTL_MS + 50
    manager.purge(clock.t)
    const gone = manager.join({ name: 'Back', colors, mode: 'code', code: created.roomCode })
    expect(gone.ok).toBe(false)
    expect(manager.join({ name: 'Still', colors, mode: 'public' }).ok).toBe(true)
  })
})
