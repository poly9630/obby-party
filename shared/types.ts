export interface AABB {
  id: string
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
  moverId?: string
  conveyorX?: number
  conveyorZ?: number
  bounceVy?: number
  bounceVz?: number
  checkpointId?: number
  finish?: boolean
}

export interface Vec3 {
  x: number
  y: number
  z: number
}
