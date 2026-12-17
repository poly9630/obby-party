export class Input {
  yaw = 0
  pitch = 0.36
  distance = 11
  shiftLock = false
  jumpHeld = false
  private jumpEdge = false
  private stickX = 0
  private stickY = 0
  private stickId: number | null = null
  private jumpId: number | null = null
  private dragId: number | null = null
  private lastX = 0
  private lastY = 0
  private readonly keys = new Set<string>()
  private readonly once = new Set<string>()

  constructor(
    private readonly view: HTMLElement,
    private readonly stick: HTMLElement,
    private readonly knob: HTMLElement,
    private readonly jump: HTMLElement,
  ) {
    window.addEventListener('keydown', (event) => this.onKeyDown(event))
    window.addEventListener('keyup', (event) => this.onKeyUp(event))
    this.stick.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      this.stickId = event.pointerId
      this.stick.setPointerCapture(event.pointerId)
      this.moveStick(event)
    })
    this.jump.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      this.jumpId = event.pointerId
      this.jumpHeld = true
      this.jumpEdge = true
      this.jump.classList.add('held')
    })
    this.view.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.button !== 2) return
      this.dragId = event.pointerId
      this.lastX = event.clientX
      this.lastY = event.clientY
    })
    this.view.addEventListener('contextmenu', (event) => event.preventDefault())
    this.view.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault()
        this.distance = clamp(this.distance + Math.sign(event.deltaY) * 0.7, 6.5, 18)
      },
      { passive: false },
    )
    window.addEventListener('pointermove', (event) => this.onPointerMove(event))
    window.addEventListener('pointerup', (event) => this.onPointerUp(event))
    window.addEventListener('pointercancel', (event) => this.onPointerUp(event))
  }

  axes(): { strafe: number; forward: number } {
    if (this.stickId !== null) {
      const len = Math.hypot(this.stickX, this.stickY)
      const scale = len > 1 ? 1 / len : 1
      return { strafe: this.stickX * scale, forward: -this.stickY * scale }
    }
    let strafe = 0
    let forward = 0
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1
    return { strafe, forward }
  }

  consumeJump(): boolean {
    const pressed = this.jumpEdge
    this.jumpEdge = false
    return pressed
  }

  consume(code: string): boolean {
    if (!this.once.has(code)) return false
    this.once.delete(code)
    return true
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.typing()) return
    if (event.code === 'Space') event.preventDefault()
    if (event.code.startsWith('Arrow')) event.preventDefault()
    if (event.repeat) return
    this.keys.add(event.code)
    this.once.add(event.code)
    if (event.code === 'Space') {
      this.jumpHeld = true
      this.jumpEdge = true
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.shiftLock = !this.shiftLock
  }

  private onKeyUp(event: KeyboardEvent): void {
    this.keys.delete(event.code)
    if (event.code === 'Space') this.jumpHeld = this.jumpId !== null
  }

  private onPointerMove(event: PointerEvent): void {
    if (event.pointerId === this.stickId) this.moveStick(event)
    if (event.pointerId === this.dragId) {
      const dx = event.clientX - this.lastX
      const dy = event.clientY - this.lastY
      this.lastX = event.clientX
      this.lastY = event.clientY
      this.yaw -= dx * 0.005
      this.pitch = clamp(this.pitch - dy * 0.004, 0.08, 1.15)
    }
  }

  private onPointerUp(event: PointerEvent): void {
    if (event.pointerId === this.stickId) {
      this.stickId = null
      this.stickX = 0
      this.stickY = 0
      this.knob.style.left = '50%'
      this.knob.style.top = '50%'
    }
    if (event.pointerId === this.jumpId) {
      this.jumpId = null
      this.jumpHeld = this.keys.has('Space')
      this.jump.classList.remove('held')
    }
    if (event.pointerId === this.dragId) this.dragId = null
  }

  private moveStick(event: PointerEvent): void {
    const rect = this.stick.getBoundingClientRect()
    const max = rect.width * 0.34
    let dx = event.clientX - (rect.left + rect.width / 2)
    let dy = event.clientY - (rect.top + rect.height / 2)
    const len = Math.hypot(dx, dy) || 1
    if (len > max) {
      dx = (dx / len) * max
      dy = (dy / len) * max
    }
    this.stickX = dx / max
    this.stickY = dy / max
    this.knob.style.left = `calc(50% + ${dx}px)`
    this.knob.style.top = `calc(50% + ${dy}px)`
  }

  private typing(): boolean {
    const el = document.activeElement
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
