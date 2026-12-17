export interface AvatarColors {
  head: string
  torso: string
  legs: string
}

export const DEFAULT_COLORS: AvatarColors = {
  head: '#f8d94a',
  torso: '#1e6fd9',
  legs: '#3c9b40',
}

const HEX = /^#[0-9a-fA-F]{6}$/

export function sanitizeName(input: unknown): string {
  const raw = typeof input === 'string' ? input : ''
  const clean = raw.replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16)
  return clean.length >= 2 ? clean : 'Player'
}

export function sanitizeColors(input: unknown): AvatarColors {
  const src = input && typeof input === 'object' ? (input as Partial<AvatarColors>) : {}
  return {
    head: typeof src.head === 'string' && HEX.test(src.head) ? src.head : DEFAULT_COLORS.head,
    torso: typeof src.torso === 'string' && HEX.test(src.torso) ? src.torso : DEFAULT_COLORS.torso,
    legs: typeof src.legs === 'string' && HEX.test(src.legs) ? src.legs : DEFAULT_COLORS.legs,
  }
}

export function sanitizeChat(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 160)
}

export type JoinMode = 'public' | 'create' | 'code'

export type ClientMessage =
  | { type: 'join'; name: string; colors: AvatarColors; mode: JoinMode; code?: string }
  | { type: 'pose'; x: number; y: number; z: number; yaw: number; vy: number; grounded: boolean }
  | { type: 'checkpoint'; id: number }
  | { type: 'finish' }
  | { type: 'reset' }
  | { type: 'chat'; text: string }

export interface PublicPlayer {
  id: string
  name: string
  colors: AvatarColors
  checkpoint: number
  finished: boolean
  x: number
  y: number
  z: number
  yaw: number
  bestMs: number | null
}

export interface PoseSnap {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  vy: number
  g: number
}

export interface BoardEntry {
  name: string
  timeMs: number
}

export interface ChatLine {
  id: string
  name: string
  text: string
  at: number
}

export type ServerMessage =
  | {
      type: 'welcome'
      selfId: string
      room: string
      isPublic: boolean
      serverNow: number
      you: PublicPlayer
      players: PublicPlayer[]
      leaderboard: BoardEntry[]
      chat: ChatLine[]
    }
  | { type: 'players'; serverNow: number; list: PoseSnap[] }
  | { type: 'joined'; player: PublicPlayer }
  | { type: 'left'; id: string }
  | {
      type: 'progress'
      id: string
      checkpoint: number
      finished: boolean
      timeMs?: number
      leaderboard: BoardEntry[]
      bestMs: number | null
    }
  | { type: 'chat'; id: string; name: string; text: string; at: number }
  | { type: 'error'; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object'
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function parseClientMessage(data: unknown): ClientMessage | null {
  if (!isRecord(data) || typeof data.type !== 'string') return null
  switch (data.type) {
    case 'join': {
      if (data.mode !== 'public' && data.mode !== 'create' && data.mode !== 'code') return null
      const code = typeof data.code === 'string' ? data.code : undefined
      return {
        type: 'join',
        name: sanitizeName(data.name),
        colors: sanitizeColors(data.colors),
        mode: data.mode,
        code,
      }
    }
    case 'pose': {
      if (!finite(data.x) || !finite(data.y) || !finite(data.z) || !finite(data.yaw) || !finite(data.vy)) return null
      return {
        type: 'pose',
        x: data.x,
        y: data.y,
        z: data.z,
        yaw: data.yaw,
        vy: data.vy,
        grounded: data.grounded === true,
      }
    }
    case 'checkpoint': {
      if (!Number.isInteger(data.id)) return null
      return { type: 'checkpoint', id: data.id as number }
    }
    case 'finish':
      return { type: 'finish' }
    case 'reset':
      return { type: 'reset' }
    case 'chat': {
      const text = sanitizeChat(data.text)
      if (!text) return null
      return { type: 'chat', text }
    }
    default:
      return null
  }
}
