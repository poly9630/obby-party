import { formatTime } from '../../shared/format'
import type { BoardEntry, ChatLine } from '../../shared/protocol'

export interface HudHooks {
  onRespawn: () => void
  onPlayAgain: () => void
  onCopy: () => void
  onChat: (text: string) => void
  onMute: (muted: boolean) => void
  onShiftLock: (on: boolean) => void
}

export class Hud {
  readonly stick: HTMLElement
  readonly knob: HTMLElement
  readonly jump: HTMLElement
  private readonly stage: HTMLElement
  private readonly timer: HTMLElement
  private readonly room: HTMLButtonElement
  private readonly mute: HTMLButtonElement
  private readonly chatToggle: HTMLButtonElement
  private readonly chat: HTMLElement
  private readonly log: HTMLElement
  private readonly chatInput: HTMLInputElement
  private readonly menu: HTMLElement
  private readonly shiftBtn: HTMLButtonElement
  private readonly toastEl: HTMLElement
  private readonly victory: HTMLElement
  private readonly victoryTime: HTMLElement
  private readonly victoryBest: HTMLElement
  private toastTimer = 0

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: HudHooks,
  ) {
    this.root.innerHTML = `
      <div class="topbar">
        <div id="stage-label" class="stage">Stage 1/10 · Stepping Stones</div>
        <div id="timer" class="timer">0:00.00</div>
        <div class="top-actions">
          <button type="button" id="room-pill" class="room">ROOM</button>
          <button type="button" id="mute-btn" class="icon-btn">Sound</button>
          <button type="button" id="chat-toggle" class="icon-btn" aria-expanded="false">Chat</button>
          <button type="button" id="menu-toggle" class="icon-btn" aria-expanded="false">Menu</button>
        </div>
      </div>
      <div id="toast" class="toast" hidden></div>
      <section id="chat" class="chat" hidden>
        <div id="chat-log" class="chat-log"></div>
        <form id="chat-form" class="chat-form">
          <input id="chat-input" maxlength="160" placeholder="Message the room" autocomplete="off" enterkeyhint="send" />
          <button type="submit">Send</button>
        </form>
      </section>
      <section id="menu" class="menu" hidden>
        <button type="button" id="shift-lock">Shift lock: Off</button>
        <button type="button" id="respawn-btn">Respawn</button>
        <button type="button" id="copy-invite">Copy invite link</button>
        <h3>Room records</h3>
        <div id="board" class="board"></div>
        <p class="controls">Move with WASD or the joystick. Jump with Space or the Jump button. Drag to look around. Shift toggles shift lock, R respawns, M mutes.</p>
      </section>
      <div id="victory" class="victory" hidden>
        <div class="victory-card">
          <p class="victory-kicker">Podium</p>
          <h2>You made it!</h2>
          <p id="victory-time" class="victory-time">0:00.00</p>
          <p id="victory-best" class="victory-best"></p>
          <button type="button" id="play-again" class="btn primary">Play again</button>
        </div>
      </div>
      <div id="stick" class="stick touch-only" aria-hidden="true"><div id="knob" class="knob"></div></div>
      <button type="button" id="jump-btn" class="jump touch-only">Jump</button>
    `
    this.stage = this.need('stage-label')
    this.timer = this.need('timer')
    this.room = this.need('room-pill') as HTMLButtonElement
    this.mute = this.need('mute-btn') as HTMLButtonElement
    this.chatToggle = this.need('chat-toggle') as HTMLButtonElement
    this.chat = this.need('chat')
    this.log = this.need('chat-log')
    this.chatInput = this.need('chat-input') as HTMLInputElement
    this.menu = this.need('menu')
    this.shiftBtn = this.need('shift-lock') as HTMLButtonElement
    this.toastEl = this.need('toast')
    this.victory = this.need('victory')
    this.victoryTime = this.need('victory-time')
    this.victoryBest = this.need('victory-best')
    this.stick = this.need('stick')
    this.knob = this.need('knob')
    this.jump = this.need('jump-btn')

    this.room.addEventListener('click', () => this.hooks.onCopy())
    this.mute.addEventListener('click', () => {
      const muted = this.mute.getAttribute('aria-pressed') !== 'true'
      this.setMuted(muted)
      this.hooks.onMute(muted)
    })
    this.chatToggle.addEventListener('click', () => this.toggleChat())
    this.need('menu-toggle').addEventListener('click', () => this.toggleMenu())
    this.shiftBtn.addEventListener('click', () => {
      const on = this.shiftBtn.getAttribute('aria-pressed') !== 'true'
      this.setShiftLock(on)
      this.hooks.onShiftLock(on)
    })
    this.need('respawn-btn').addEventListener('click', () => this.hooks.onRespawn())
    this.need('copy-invite').addEventListener('click', () => this.hooks.onCopy())
    this.need('play-again').addEventListener('click', () => this.hooks.onPlayAgain())
    this.need('chat-form').addEventListener('submit', (event) => {
      event.preventDefault()
      const text = this.chatInput.value
      this.chatInput.value = ''
      this.hooks.onChat(text)
    })
    window.addEventListener('keydown', (event) => {
      if (this.root.hidden) return
      if (event.code === 'Enter' && document.activeElement !== this.chatInput) {
        event.preventDefault()
        this.toggleChat(true)
      }
      if (event.code === 'Escape') {
        this.chat.hidden = true
        this.menu.hidden = true
        this.chatToggle.setAttribute('aria-expanded', 'false')
        this.chatInput.blur()
      }
    })
    this.setBoard([])
  }

  show(): void {
    this.root.hidden = false
  }

  setStage(text: string): void {
    this.stage.textContent = text
  }

  setTime(ms: number): void {
    this.timer.textContent = formatTime(ms)
  }

  setRoom(code: string, online: boolean): void {
    this.room.textContent = code
    this.room.classList.toggle('offline', !online)
    this.room.title = online ? 'Copy invite link' : 'Solo practice'
  }

  setBoard(entries: BoardEntry[]): void {
    const board = this.need('board')
    board.replaceChildren()
    if (entries.length === 0) {
      const empty = document.createElement('p')
      empty.className = 'empty'
      empty.textContent = 'No finishes yet'
      board.append(empty)
      return
    }
    entries.forEach((entry, index) => {
      const row = document.createElement('div')
      row.className = 'board-row'
      const place = document.createElement('span')
      place.textContent = String(index + 1)
      const name = document.createElement('span')
      name.textContent = entry.name
      const time = document.createElement('span')
      time.textContent = formatTime(entry.timeMs)
      row.append(place, name, time)
      board.append(row)
    })
  }

  setChat(lines: ChatLine[]): void {
    this.log.replaceChildren()
    for (const line of lines) this.pushChat(line.name, line.text)
  }

  pushChat(name: string, text: string): void {
    const row = document.createElement('p')
    row.className = 'chat-line'
    const who = document.createElement('strong')
    who.textContent = name
    row.append(who, document.createTextNode(` ${text}`))
    this.log.append(row)
    while (this.log.childElementCount > 40) this.log.firstElementChild?.remove()
    this.log.scrollTop = this.log.scrollHeight
  }

  toast(text: string): void {
    this.toastEl.textContent = text
    this.toastEl.hidden = false
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true
    }, 2400)
  }

  showVictory(timeMs: number, bestMs: number | null): void {
    this.victoryTime.textContent = formatTime(timeMs)
    this.victoryBest.textContent = bestMs == null ? 'First finish in this room' : `Best ${formatTime(bestMs)}`
    this.victory.hidden = false
  }

  hideVictory(): void {
    this.victory.hidden = true
  }

  setMuted(muted: boolean): void {
    this.mute.textContent = muted ? 'Muted' : 'Sound'
    this.mute.setAttribute('aria-pressed', muted ? 'true' : 'false')
  }

  setShiftLock(on: boolean): void {
    this.shiftBtn.textContent = on ? 'Shift lock: On' : 'Shift lock: Off'
    this.shiftBtn.setAttribute('aria-pressed', on ? 'true' : 'false')
  }

  chatFocused(): boolean {
    return document.activeElement === this.chatInput
  }

  private toggleChat(force?: boolean): void {
    const open = force ?? this.chat.hidden
    this.chat.hidden = !open
    this.chatToggle.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (open) this.chatInput.focus()
  }

  private toggleMenu(): void {
    this.menu.hidden = !this.menu.hidden
    this.need('menu-toggle').setAttribute('aria-expanded', this.menu.hidden ? 'false' : 'true')
  }

  private need(id: string): HTMLElement {
    const node = this.root.querySelector(`#${id}`)
    if (!(node instanceof HTMLElement)) throw new Error(`Missing HUD node #${id}`)
    return node
  }
}
