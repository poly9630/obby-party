/// <reference types="vite/client" />

export interface ObbyDebugState {
  ready: boolean
  mode: 'online' | 'solo' | 'connecting'
  room: string | null
  selfId: string | null
  remotes: number
  checkpoint: number
  finished: boolean
  x: number
  y: number
  z: number
  fps: number
  players: number
  shiftLock: boolean
  remoteXZ: number[]
}

declare module 'three/addons/geometries/RoundedBoxGeometry.js' {
  import { BufferGeometry } from 'three'
  export class RoundedBoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number)
  }
}

declare global {
  interface Window {
    __OBBY__?: ObbyDebugState
  }
}

export {}
