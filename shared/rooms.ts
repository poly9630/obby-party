import { spawnPoint } from './course'
import { PHYS } from './physics'
import type { AvatarColors, BoardEntry, ChatLine, JoinMode, PoseSnap, PublicPlayer } from './protocol'
import { sanitizeChat, sanitizeColors, sanitizeName } from './protocol'
import {
  createRun,
  noteMovement,
  resetRun,
  tryCheckpoint,
  tryFinish,
  type RunState,
} from './run'

export const MAX_PLAYERS = 16
export const MAX_ROOMS = 100
export const ROOM_TTL_MS = 60 * 60 * 1000
export const PUBLIC_ROOM = 'LOBBY'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/
const POSE_MIN_MS = 20
const CHAT_MIN_MS = 400
const BOARD_LIMIT = 10

interface PlayerInternal {
  id: string
  name: string
  colors: AvatarColors
  x: number
  y: number
  z: number
  yaw: number
  vy: number
  grounded: boolean
  bestMs: number | null
  run: RunState
  lastPoseAt: number
  lastChatAt: number
}

interface RoomInternal {
  code: string
  isPublic: boolean
  players: Map<string, PlayerInternal>
  records: Map<string, { name: string; timeMs: number }>
  chat: ChatLine[]
  emptyAt: number | null
  createdAt: number
}

export interface JoinInput {
  name: string
  colors: AvatarColors
  mode: JoinMode
  code?: string
}

export type JoinResult =
  | {
      ok: true
      roomCode: string
      isPublic: boolean
      self: PublicPlayer
      players: PublicPlayer[]
      leaderboard: BoardEntry[]
      chat: ChatLine[]
    }
  | { ok: false; error: string }

export interface ProgressEvent {
  id: string
  roomCode: string
  checkpoint: number
  finished: boolean
  timeMs?: number
  leaderboard: BoardEntry[]
  bestMs: number | null
}

interface ManagerOptions {
  now?: () => number
  maxPlayers?: number
}

export class RoomManager {
  private rooms = new Map<string, RoomInternal>()
  private byPlayer = new Map<string, string>()
  private seq = 1
  private readonly now: () => number
  private readonly maxPlayers: number

  constructor(opts: ManagerOptions = {}) {
    this.now = opts.now ?? Date.now
    this.maxPlayers = opts.maxPlayers ?? MAX_PLAYERS
  }

  join(input: JoinInput): JoinResult {
    const name = sanitizeName(input.name)
    const colors = sanitizeColors(input.colors)
    const mode = input.mode
    let code = (input.code ?? '').trim().toUpperCase()
    let isPublic = false

    if (mode === 'public' || code === PUBLIC_ROOM || code === 'PUBLIC') {
      code = PUBLIC_ROOM
      isPublic = true
    } else if (mode === 'create') {
      if (this.rooms.size >= MAX_ROOMS) return { ok: false, error: 'Too many rooms right now' }
      code = this.freshCode()
      isPublic = false
    } else {
      if (!CODE_RE.test(code) && code !== PUBLIC_ROOM) return { ok: false, error: 'Enter a 4-character room code' }
      if (code === PUBLIC_ROOM) isPublic = true
    }

    let room = this.rooms.get(code)
    if (!room) {
      if (mode === 'code' && code !== PUBLIC_ROOM) return { ok: false, error: 'Room not found' }
      room = this.makeRoom(code, isPublic || code === PUBLIC_ROOM)
      this.rooms.set(code, room)
    }
    if (room.players.size >= this.maxPlayers) return { ok: false, error: 'Room is full' }

    const index = room.players.size
    const spawn = spawnPoint(index)
    const id = `p${this.seq++}`
    const player: PlayerInternal = {
      id,
      name,
      colors,
      x: spawn.x,
      y: spawn.y + PHYS.hy + PHYS.skin,
      z: spawn.z,
      yaw: 0,
      vy: 0,
      grounded: true,
      bestMs: room.records.get(id)?.timeMs ?? null,
      run: createRun(),
      lastPoseAt: 0,
      lastChatAt: 0,
    }
    room.players.set(id, player)
    room.emptyAt = null
    this.byPlayer.set(id, code)
    return {
      ok: true,
      roomCode: code,
      isPublic: room.isPublic,
      self: toPublic(player),
      players: [...room.players.values()].map(toPublic),
      leaderboard: this.leaderboard(room),
      chat: room.chat.slice(-20),
    }
  }

  leave(id: string): { roomCode: string; playerIds: string[] } | null {
    const code = this.byPlayer.get(id)
    if (!code) return null
    const room = this.rooms.get(code)
    this.byPlayer.delete(id)
    if (!room) return null
    room.players.delete(id)
    if (room.players.size === 0) room.emptyAt = this.now()
    return { roomCode: code, playerIds: [...room.players.keys()] }
  }

  pose(id: string, pose: { x: number; y: number; z: number; yaw: number; vy: number; grounded: boolean }): void {
    const player = this.player(id)
    if (!player) return
    const now = this.now()
    if (now - player.lastPoseAt < POSE_MIN_MS) return
    if (Math.abs(pose.x) > 200 || Math.abs(pose.z) > 2000 || pose.y < -40 || pose.y > 140) return
    player.lastPoseAt = now
    player.x = pose.x
    player.y = pose.y
    player.z = pose.z
    player.yaw = pose.yaw
    player.vy = pose.vy
    player.grounded = pose.grounded
    noteMovement(player.run, now, pose.x, pose.z)
  }

  checkpoint(id: string, checkpointId: number): ProgressEvent | null {
    const found = this.playerAndRoom(id)
    if (!found) return null
    if (!tryCheckpoint(found.player.run, checkpointId, this.now())) return null
    return this.progress(found.player, found.room, false)
  }

  finish(id: string): ProgressEvent | null {
    const found = this.playerAndRoom(id)
    if (!found) return null
    if (!tryFinish(found.player.run, this.now())) return null
    const timeMs = found.player.run.finishMs ?? 0
    const prev = found.room.records.get(id)
    if (!prev || timeMs < prev.timeMs) found.room.records.set(id, { name: found.player.name, timeMs })
    found.player.bestMs = found.player.bestMs == null ? timeMs : Math.min(found.player.bestMs, timeMs)
    return this.progress(found.player, found.room, true, timeMs)
  }

  reset(id: string): ProgressEvent | null {
    const found = this.playerAndRoom(id)
    if (!found) return null
    resetRun(found.player.run)
    const home = spawnPoint(0)
    found.player.x = home.x
    found.player.y = home.y + PHYS.hy + PHYS.skin
    found.player.z = home.z
    found.player.vy = 0
    return this.progress(found.player, found.room, false)
  }

  chat(id: string, text: string): { ok: true; line: ChatLine; roomCode: string } | { ok: false; error: string } {
    const found = this.playerAndRoom(id)
    if (!found) return { ok: false, error: 'Not in a room' }
    const clean = sanitizeChat(text)
    if (!clean) return { ok: false, error: 'Empty message' }
    const now = this.now()
    if (now - found.player.lastChatAt < CHAT_MIN_MS) return { ok: false, error: 'Slow down a little' }
    found.player.lastChatAt = now
    const line: ChatLine = { id, name: found.player.name, text: clean, at: now }
    found.room.chat.push(line)
    if (found.room.chat.length > 40) found.room.chat.shift()
    return { ok: true, line, roomCode: found.room.code }
  }

  poses(roomCode: string): PoseSnap[] {
    const room = this.rooms.get(roomCode)
    if (!room) return []
    return [...room.players.values()].map((player) => ({
      id: player.id,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      vy: player.vy,
      g: player.grounded ? 1 : 0,
    }))
  }

  playerIds(roomCode: string): string[] {
    const room = this.rooms.get(roomCode)
    if (!room) return []
    return [...room.players.keys()]
  }

  list(): { code: string; playerCount: number; playerIds: string[] }[] {
    return [...this.rooms.values()].map((room) => ({
      code: room.code,
      playerCount: room.players.size,
      playerIds: [...room.players.keys()],
    }))
  }

  purge(now = this.now()): void {
    for (const [code, room] of this.rooms) {
      if (room.isPublic) continue
      if (room.players.size > 0 || room.emptyAt == null) continue
      if (now - room.emptyAt > ROOM_TTL_MS) this.rooms.delete(code)
    }
  }

  private progress(player: PlayerInternal, room: RoomInternal, finished: boolean, timeMs?: number): ProgressEvent {
    return {
      id: player.id,
      roomCode: room.code,
      checkpoint: player.run.checkpoint,
      finished,
      timeMs,
      leaderboard: this.leaderboard(room),
      bestMs: player.bestMs,
    }
  }

  private leaderboard(room: RoomInternal): BoardEntry[] {
    return [...room.records.values()]
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, BOARD_LIMIT)
      .map((entry) => ({ name: entry.name, timeMs: entry.timeMs }))
  }

  private player(id: string): PlayerInternal | null {
    const code = this.byPlayer.get(id)
    if (!code) return null
    return this.rooms.get(code)?.players.get(id) ?? null
  }

  private playerAndRoom(id: string): { player: PlayerInternal; room: RoomInternal } | null {
    const code = this.byPlayer.get(id)
    if (!code) return null
    const room = this.rooms.get(code)
    const player = room?.players.get(id)
    if (!room || !player) return null
    return { player, room }
  }

  private makeRoom(code: string, isPublic: boolean): RoomInternal {
    return {
      code,
      isPublic,
      players: new Map(),
      records: new Map(),
      chat: [],
      emptyAt: null,
      createdAt: this.now(),
    }
  }

  private freshCode(): string {
    for (let attempt = 0; attempt < 30; attempt++) {
      let code = ''
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
      if (!this.rooms.has(code) && code !== PUBLIC_ROOM) return code
    }
    return `R${this.seq.toString(36).toUpperCase()}`.slice(0, 4).padEnd(4, 'X')
  }
}

function toPublic(player: PlayerInternal): PublicPlayer {
  return {
    id: player.id,
    name: player.name,
    colors: player.colors,
    checkpoint: player.run.checkpoint,
    finished: player.run.finished,
    x: player.x,
    y: player.y,
    z: player.z,
    yaw: player.yaw,
    bestMs: player.bestMs,
  }
}
