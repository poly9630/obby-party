import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { checkpointFeet, sampleCourse, spawnPoint } from '../../shared/course'
import { cameraRelativeWish, formatTime, inviteLink, lerpAngle } from '../../shared/format'
import { applyRespawn, createBody, PHYS, stepBody, type Body, type StepResult } from '../../shared/physics'
import { DEFAULT_COLORS, type AvatarColors, type PoseSnap, type PublicPlayer, type ServerMessage } from '../../shared/protocol'
import { createRun, noteMovement, resetRun, stageLabel, tryCheckpoint, tryFinish, type RunState } from '../../shared/run'
import { Avatar } from './avatar'
import { Hud } from './hud'
import { Input } from './input'
import type { ConnectResult, OnlineSession } from './net'
import type { Sfx } from './sfx'
import { World } from './world'

const STEP = 1 / 60

interface Sample {
  t: number
  x: number
  y: number
  z: number
  yaw: number
  vy: number
  g: boolean
}

class Remote {
  readonly avatar: Avatar
  readonly name: string
  private readonly samples: Sample[] = []
  private prev = { x: 0, z: 0, t: 0 }

  constructor(player: PublicPlayer) {
    this.name = player.name
    this.avatar = new Avatar(player.name, player.colors)
    const feet = player.y - PHYS.hy - PHYS.skin
    this.avatar.setPosition(player.x, feet, player.z)
    this.avatar.setYaw(player.yaw)
    this.prev = { x: player.x, z: player.z, t: performance.now() }
    this.samples.push({ t: performance.now(), x: player.x, y: player.y, z: player.z, yaw: player.yaw, vy: 0, g: true })
  }

  push(snap: PoseSnap, arrival: number): void {
    const last = this.samples[this.samples.length - 1]
    if (last && Math.hypot(snap.x - last.x, snap.z - last.z) > 14) this.samples.length = 0
    this.samples.push({ t: arrival, x: snap.x, y: snap.y, z: snap.z, yaw: snap.yaw, vy: snap.vy, g: snap.g === 1 })
    if (this.samples.length > 16) this.samples.shift()
  }

  update(dt: number, now: number): void {
    const pose = this.poseAt(now - 110)
    const feet = pose.y - PHYS.hy - PHYS.skin
    this.avatar.setPosition(pose.x, feet, pose.z)
    this.avatar.setYaw(pose.yaw)
    const elapsed = Math.max(0.016, (now - this.prev.t) / 1000)
    const speed = Math.hypot(pose.x - this.prev.x, pose.z - this.prev.z) / elapsed
    this.prev = { x: pose.x, z: pose.z, t: now }
    this.avatar.update(dt, Math.min(speed, 24), pose.g, pose.vy)
  }

  private poseAt(t: number): Sample {
    const first = this.samples[0]
    if (!first) return { t, x: 0, y: PHYS.hy, z: 0, yaw: 0, vy: 0, g: true }
    if (this.samples.length === 1 || t <= first.t) return first
    const last = this.samples[this.samples.length - 1] ?? first
    if (t >= last.t) return last
    let index = 1
    while (index < this.samples.length - 1 && (this.samples[index]?.t ?? 0) < t) index += 1
    const b = this.samples[index] ?? last
    const a = this.samples[index - 1] ?? first
    if (Math.hypot(b.x - a.x, b.z - a.z) > 12) return b
    const span = b.t - a.t || 1
    const u = Math.min(1, Math.max(0, (t - a.t) / span))
    return {
      t,
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      z: a.z + (b.z - a.z) * u,
      yaw: lerpAngle(a.yaw, b.yaw, u),
      vy: a.vy + (b.vy - a.vy) * u,
      g: u < 0.5 ? a.g : b.g,
    }
  }
}

export class Game {
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(58, 1, 0.15, 700)
  private readonly raycaster = new Raycaster()
  private readonly origin = new Vector3()
  private readonly look = new Vector3()
  private readonly desired = new Vector3()
  private renderer: WebGLRenderer | null = null
  private readonly world: World
  private readonly hud: Hud
  private readonly input: Input
  private readonly avatar: Avatar
  private readonly body: Body
  private readonly remotes = new Map<string, Remote>()
  private run: RunState = createRun()
  private home = spawnPoint(0)
  private playing = false
  private mode: 'online' | 'solo' | 'connecting' = 'connecting'
  private session: OnlineSession | null = null
  private roomCode: string | null = null
  private selfId: string | null = null
  private bestMs: number | null = null
  private yawFace = Math.PI
  private simTime = Date.now() / 1000
  private clockOffset = 0
  private lastFrame = performance.now()
  private poseAcc = 0
  private fps = 60
  private fpsFrames = 0
  private fpsStamp = performance.now()
  private sun: DirectionalLight | null = null
  private failed = false

  constructor(
    private readonly view: HTMLElement,
    private readonly sfx: Sfx,
  ) {
    const hudRoot = document.querySelector('#hud')
    if (!(hudRoot instanceof HTMLElement)) throw new Error('Missing HUD root')
    this.hud = new Hud(hudRoot, {
      onRespawn: () => this.respawn(),
      onPlayAgain: () => this.playAgain(),
      onCopy: () => void this.copyInvite(),
      onChat: (text) => this.sendChat(text),
      onMute: (muted) => this.sfx.setMuted(muted),
      onShiftLock: (on) => {
        this.input.shiftLock = on
      },
    })
    this.hud.setMuted(this.sfx.muted)
    this.input = new Input(this.view, this.hud.stick, this.hud.knob, this.hud.jump)
    this.home = spawnPoint(0)
    this.body = createBody(this.home.x, this.home.y, this.home.z)
    this.avatar = new Avatar('Player', DEFAULT_COLORS)
    this.avatar.setPosition(this.home.x, this.home.y, this.home.z)
    this.avatar.setYaw(Math.PI)
    this.scene.add(this.avatar.group)
    this.scene.background = new Color('#8ecfff')
    this.scene.fog = new Fog('#d7f1ff', 72, 210)
    this.world = new World(this.scene, 8)
    this.addLights()
    try {
      const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
      renderer.outputColorSpace = SRGBColorSpace
      renderer.toneMapping = ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.08
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = PCFSoftShadowMap
      const coarse = window.matchMedia('(pointer: coarse)').matches
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2))
      this.renderer = renderer
      this.view.append(renderer.domElement)
      this.resize()
      window.addEventListener('resize', () => this.resize())
    } catch {
      this.failed = true
      this.view.textContent = 'This browser could not start WebGL.'
    }
    this.publish()
    this.startLoop()
  }

  setPreview(name: string, colors: AvatarColors): void {
    if (this.playing) return
    this.avatar.setName(name)
    this.avatar.setColors(colors)
  }

  start(result: ConnectResult): void {
    if (result.kind === 'denied') return
    this.playing = true
    this.run = createRun()
    this.world.setCheckpoint(0)
    this.hud.show()
    this.hud.setStage(stageLabel(0))
    this.yawFace = 0
    this.input.yaw = 0
    if (result.kind === 'online') {
      const session = result.session
      this.mode = 'online'
      this.session = session
      this.selfId = session.selfId
      this.roomCode = session.room
      this.clockOffset = session.welcome.serverNow - Date.now()
      this.simTime = this.serverNow() / 1000
      const you = session.welcome.you
      this.body.x = you.x
      this.body.y = you.y
      this.body.z = you.z
      this.body.vx = 0
      this.body.vy = 0
      this.body.vz = 0
      this.home = { x: you.x, y: you.y - PHYS.hy - PHYS.skin, z: you.z }
      this.avatar.setName(you.name)
      this.avatar.setColors(you.colors)
      this.avatar.setYaw(0)
      this.bestMs = you.bestMs
      for (const player of session.welcome.players) {
        if (player.id !== session.selfId) this.addRemote(player)
      }
      this.hud.setRoom(session.room, true)
      this.hud.setBoard(session.welcome.leaderboard)
      this.hud.setChat(session.welcome.chat)
      session.subscribe((message) => this.onNet(message))
      session.onDisconnect(() => {
        if (this.mode !== 'online') return
        this.mode = 'solo'
        this.session = null
        this.hud.setRoom('SOLO', false)
        this.hud.toast('Connection lost. You can keep playing solo.')
      })
      const url = new URL(location.href)
      url.searchParams.set('room', session.room)
      history.replaceState(null, '', `${url.pathname}${url.search}`)
    } else {
      this.mode = 'solo'
      this.session = null
      this.roomCode = null
      this.selfId = null
      this.simTime = Date.now() / 1000
      this.avatar.setYaw(0)
      this.hud.setRoom('SOLO', false)
      this.hud.setBoard([])
      this.bestMs = readSoloBest()
      this.hud.toast('Solo practice. The multiplayer server is unreachable.')
    }
    this.publish()
  }

  private frame(now: number): void {
    const frameDt = Math.min(0.05, (now - this.lastFrame) / 1000)
    this.lastFrame = now
    this.fpsFrames += 1
    if (now - this.fpsStamp > 500) {
      this.fps = (this.fpsFrames * 1000) / (now - this.fpsStamp)
      this.fpsFrames = 0
      this.fpsStamp = now
    }
    if (this.playing) this.stepPlay(frameDt, now)
    else this.stepPreview(frameDt)
    this.renderer?.render(this.scene, this.camera)
    this.publish()
  }

  private startLoop(): void {
    let last = 0
    const step = (now: number) => {
      if (now - last < 15) return
      last = now
      this.frame(now)
    }
    const tick = (now: number) => {
      step(now)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window.setInterval(() => step(performance.now()), 32)
  }

  private stepPreview(dt: number): void {
    const t = performance.now() / 1000
    this.world.update(t, dt)
    this.avatar.setYaw(Math.PI)
    this.avatar.update(dt, 0, true, 0)
    const bob = Math.sin(t * 0.7) * 0.25
    this.camera.position.set(1.8 + bob, 2.55, this.home.z - 7.6)
    this.camera.lookAt(0, 1.15, this.home.z + 1.5)
    this.followSun()
  }

  private stepPlay(dt: number, now: number): void {
    if (this.input.consume('KeyR')) this.respawn()
    if (this.input.consume('KeyM')) this.hud.setMuted(this.sfx.toggle())
    this.hud.setShiftLock(this.input.shiftLock)
    const target = this.serverNow() / 1000
    let behind = target - this.simTime
    if (behind > 0.12) {
      this.simTime = target - STEP
      behind = STEP
    }
    if (behind < 0) {
      this.simTime = target
      behind = 0
    }
    const axes = this.input.axes()
    const wish = cameraRelativeWish(axes.strafe, axes.forward, this.input.yaw)
    let jumpEdge = this.input.consumeJump()
    let guard = 0
    while (behind >= STEP && guard < 5) {
      const next = this.simTime + STEP
      const worldFrame = sampleCourse(next, this.simTime)
      const result = stepBody(
        this.body,
        { wishX: wish.x, wishZ: wish.z, jumpPressed: jumpEdge, jumpHeld: this.input.jumpHeld },
        STEP,
        worldFrame,
      )
      jumpEdge = false
      this.afterStep(result)
      this.simTime = next
      behind -= STEP
      guard += 1
    }
    this.world.update(this.simTime, dt)
    const feetY = this.body.y - this.body.hy - PHYS.skin
    this.avatar.setPosition(this.body.x, feetY, this.body.z)
    const speed = Math.hypot(this.body.vx, this.body.vz)
    if (this.input.shiftLock) this.yawFace = this.input.yaw
    else if (speed > 0.55) this.yawFace = lerpAngle(this.yawFace, Math.atan2(this.body.vx, this.body.vz), 1 - Math.exp(-12 * dt))
    this.avatar.setYaw(this.yawFace)
    this.avatar.update(dt, speed, this.body.onGround, this.body.vy)
    for (const remote of this.remotes.values()) remote.update(dt, now)
    this.aimCamera()
    this.followSun()
    let shown = 0
    if (this.run.finishMs != null) shown = this.run.finishMs
    else if (this.run.startedAt != null) shown = this.serverNow() - this.run.startedAt
    this.hud.setTime(shown)
    this.poseAcc += dt
    if (this.poseAcc >= 0.05 && this.session && this.mode === 'online') {
      this.poseAcc = 0
      this.session.send({
        type: 'pose',
        x: this.body.x,
        y: this.body.y,
        z: this.body.z,
        yaw: this.yawFace,
        vy: this.body.vy,
        grounded: this.body.onGround,
      })
    }
  }

  private afterStep(result: StepResult): void {
    const now = this.serverNow()
    noteMovement(this.run, now, this.body.x, this.body.z)
    if (result.jumped) this.sfx.jump()
    if (result.bounced) this.sfx.bounce()
    if (result.checkpoint != null && tryCheckpoint(this.run, result.checkpoint, now)) {
      this.sfx.checkpoint()
      this.world.setCheckpoint(this.run.checkpoint)
      this.hud.setStage(stageLabel(this.run.checkpoint))
      this.hud.toast(`Checkpoint ${this.run.checkpoint}`)
      this.session?.send({ type: 'checkpoint', id: this.run.checkpoint })
    }
    if (result.finished && tryFinish(this.run, now)) {
      const time = this.run.finishMs ?? 0
      this.rememberBest(time)
      this.sfx.victory()
      this.world.celebrate()
      this.hud.setStage(stageLabel(STAGE_DONE))
      this.hud.showVictory(time, this.bestMs)
      this.session?.send({ type: 'finish' })
    }
    if (result.killed) this.respawn()
  }

  private respawn(): void {
    if (!this.playing) return
    const feet = this.run.checkpoint <= 0 ? this.home : checkpointFeet(this.run.checkpoint)
    applyRespawn(this.body, feet)
    this.avatar.hit()
    this.sfx.hazard()
  }

  private playAgain(): void {
    resetRun(this.run)
    applyRespawn(this.body, this.home)
    this.world.setCheckpoint(0)
    this.world.clearCelebration()
    this.hud.hideVictory()
    this.hud.setStage(stageLabel(0))
    this.hud.setTime(0)
    this.session?.send({ type: 'reset' })
  }

  private onNet(message: ServerMessage): void {
    this.onNetMessage(message)
    this.publish()
  }

  private onNetMessage(message: ServerMessage): void {
    if (message.type === 'players') {
      const sample = message.serverNow - Date.now()
      this.clockOffset += (sample - this.clockOffset) * 0.2
      const arrival = performance.now()
      for (const snap of message.list) {
        if (snap.id === this.selfId) continue
        const remote = this.remotes.get(snap.id)
        if (remote) remote.push(snap, arrival)
      }
      return
    }
    if (message.type === 'joined') {
      if (message.player.id !== this.selfId) this.addRemote(message.player)
      return
    }
    if (message.type === 'left') {
      const remote = this.remotes.get(message.id)
      if (remote) this.scene.remove(remote.avatar.group)
      this.remotes.delete(message.id)
      return
    }
    if (message.type === 'progress') {
      this.hud.setBoard(message.leaderboard)
      if (message.id === this.selfId) {
        if (message.bestMs != null) this.bestMs = message.bestMs
        if (message.finished && message.timeMs != null) {
          this.run.finishMs = message.timeMs
          this.hud.showVictory(message.timeMs, this.bestMs)
        }
      } else if (message.finished && message.timeMs != null) {
        const name = this.remotes.get(message.id)?.name ?? 'A player'
        this.hud.toast(`${name} finished in ${formatTime(message.timeMs)}`)
      }
      return
    }
    if (message.type === 'chat') {
      this.hud.pushChat(message.name, message.text)
      return
    }
    if (message.type === 'error') this.hud.toast(message.message)
  }

  private addRemote(player: PublicPlayer): void {
    if (this.remotes.has(player.id)) return
    const remote = new Remote(player)
    this.remotes.set(player.id, remote)
    this.scene.add(remote.avatar.group)
  }

  private aimCamera(): void {
    const feetX = this.avatar.group.position.x
    const feetY = this.avatar.group.position.y
    const feetZ = this.avatar.group.position.z
    const yaw = this.input.yaw
    const pitch = this.input.pitch
    const dist = this.input.shiftLock ? 6.6 : this.input.distance
    const shoulder = this.input.shiftLock ? 1.45 : 0
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const sy = Math.sin(yaw)
    const cy = Math.cos(yaw)
    this.look.set(feetX + sy * 1.8 + cy * shoulder * 0.15, feetY + 2.05, feetZ + cy * 1.8 - sy * shoulder * 0.15)
    this.desired.set(feetX - sy * dist * cp + cy * shoulder, feetY + 1.5 + sp * dist, feetZ - cy * dist * cp - sy * shoulder)
    this.origin.set(feetX, feetY + 1.7, feetZ)
    const offsetX = this.desired.x - this.origin.x
    const offsetY = this.desired.y - this.origin.y
    const offsetZ = this.desired.z - this.origin.z
    const len = Math.hypot(offsetX, offsetY, offsetZ)
    if (len > 0.8) {
      this.raycaster.set(this.origin, this.desired.clone().sub(this.origin).normalize())
      this.raycaster.far = len
      const hits = this.raycaster.intersectObjects(this.world.blockers, false)
      const hit = hits.find((item) => item.distance > 0.2 && item.distance < len)
      if (hit) {
        const pull = Math.max(1.35, hit.distance - 0.4)
        this.desired.copy(this.origin).addScaledVector(this.raycaster.ray.direction, pull)
      }
    }
    this.camera.position.copy(this.desired)
    this.camera.lookAt(this.look)
  }

  private followSun(): void {
    if (!this.sun) return
    const x = this.avatar.group.position.x
    const z = this.avatar.group.position.z
    this.sun.position.set(x + 26, 54, z + 16)
    this.sun.target.position.set(x, 2, z + 6)
    this.sun.target.updateMatrixWorld()
  }

  private addLights(): void {
    this.scene.add(new HemisphereLight('#e7f4ff', '#87b85d', 0.92))
    const sun = new DirectionalLight('#fff3cc', 1.65)
    sun.castShadow = true
    const size = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048
    sun.shadow.mapSize.set(size, size)
    sun.shadow.camera.near = 2
    sun.shadow.camera.far = 140
    sun.shadow.camera.left = -28
    sun.shadow.camera.right = 28
    sun.shadow.camera.top = 28
    sun.shadow.camera.bottom = -28
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.04
    this.scene.add(sun, sun.target)
    this.sun = sun
    const fill = new DirectionalLight('#c9ddff', 0.42)
    fill.position.set(-30, 22, -18)
    this.scene.add(fill)
  }

  private resize(): void {
    if (!this.renderer) return
    const width = window.innerWidth
    const height = Math.max(1, window.innerHeight)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private serverNow(): number {
    return Date.now() + this.clockOffset
  }

  private rememberBest(time: number): void {
    if (this.bestMs == null || time < this.bestMs) this.bestMs = time
    if (this.mode !== 'solo') return
    try {
      const prev = Number(localStorage.getItem('obby-best'))
      if (!Number.isFinite(prev) || time < prev) localStorage.setItem('obby-best', String(Math.round(time)))
    } catch {
      /* ignore */
    }
  }

  private async copyInvite(): Promise<void> {
    if (!this.roomCode) {
      this.hud.toast('Create or join a room to get an invite link')
      return
    }
    const link = inviteLink(location.href, this.roomCode)
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      const area = document.createElement('textarea')
      area.value = link
      area.setAttribute('readonly', 'true')
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    this.hud.toast('Invite link copied')
  }

  private sendChat(text: string): void {
    const clean = text.trim()
    if (!clean) return
    if (this.session && this.mode === 'online') this.session.send({ type: 'chat', text: clean })
    else this.hud.pushChat('You', clean)
  }

  private publish(): void {
    const remoteXZ: number[] = []
    for (const remote of this.remotes.values()) remoteXZ.push(remote.avatar.group.position.x, remote.avatar.group.position.z)
    window.__OBBY__ = {
      ready: this.playing && !this.failed,
      mode: this.mode,
      room: this.roomCode,
      selfId: this.selfId,
      remotes: this.remotes.size,
      checkpoint: this.run.checkpoint,
      finished: this.run.finished,
      x: this.body.x,
      y: this.body.y,
      z: this.body.z,
      fps: Math.round(this.fps),
      players: this.remotes.size + (this.playing ? 1 : 0),
      shiftLock: this.input.shiftLock,
      remoteXZ,
    }
  }
}

const STAGE_DONE = 10

function readSoloBest(): number | null {
  try {
    const value = Number(localStorage.getItem('obby-best'))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}
