/** Camera-relative stick/keys. `forward` is +1 ahead, `strafe` is +1 right. Yaw 0 looks toward +Z. */
export function cameraRelativeWish(strafe: number, forward: number, yaw: number): { x: number; z: number } {
  let mx = strafe
  let mz = forward
  const len = Math.hypot(mx, mz)
  if (len > 1) {
    mx /= len
    mz /= len
  }
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  return { x: fx * mz + rx * mx, z: fz * mz + rz * mx }
}

export function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt))
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0
  const total = Math.floor(ms)
  const minutes = Math.floor(total / 60000)
  const seconds = Math.floor((total % 60000) / 1000)
  const centis = Math.floor((total % 1000) / 10)
  return `${minutes}:${seconds.toString().padStart(2, '0')}.${centis.toString().padStart(2, '0')}`
}

export function inviteLink(originAndPath: string, code: string): string {
  const url = new URL(originAndPath, 'http://localhost')
  url.searchParams.set('room', code)
  url.hash = ''
  return url.toString()
}
