import { DEFAULT_COLORS, sanitizeColors, sanitizeName, type AvatarColors, type JoinMode } from '../shared/protocol'

const HEADS = ['#f8d94a', '#f3c7a1', '#c68642', '#8d5524', '#ffb6d9', '#d7ecff']
const TORSOS = ['#1e6fd9', '#e23b4a', '#f4f7fb', '#2a2e38', '#7b4fd6', '#ff8a3d']
const LEGS = ['#3c9b40', '#1e6fd9', '#2a2e38', '#e6d3a3', '#e23b4a', '#f4f7fb']

export interface LobbyChoice {
  name: string
  colors: AvatarColors
  mode: JoinMode
  code?: string
}

export class Lobby {
  private readonly nameInput: HTMLInputElement
  private readonly codeInput: HTMLInputElement
  private readonly error: HTMLElement
  private readonly buttons: HTMLButtonElement[]
  private colors: AvatarColors = { ...DEFAULT_COLORS }

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: {
      onChange: (name: string, colors: AvatarColors) => void
      onSubmit: (choice: LobbyChoice) => void
    },
  ) {
    const preset = new URLSearchParams(location.search).get('room')?.trim().toUpperCase() ?? ''
    this.colors = loadColors()
    const storedName = loadName()
    this.root.innerHTML = `
      <form class="card" id="lobby-form">
        <div class="brand">
          <div class="mini" aria-hidden="true">
            <span data-part="head"></span>
            <span data-part="arm"></span>
            <span data-part="torso"></span>
            <span data-part="arm"></span>
            <span data-part="leg"></span>
            <span data-part="leg"></span>
          </div>
          <div>
            <p class="kicker">10 stage obstacle course</p>
            <h1>Obby Party</h1>
          </div>
        </div>
        <label class="field">Display name
          <input id="name-input" maxlength="16" autocomplete="nickname" enterkeyhint="done" required />
        </label>
        <fieldset>
          <legend>Head</legend>
          <div class="swatches" data-slot="head"></div>
        </fieldset>
        <fieldset>
          <legend>Torso</legend>
          <div class="swatches" data-slot="torso"></div>
        </fieldset>
        <fieldset>
          <legend>Legs</legend>
          <div class="swatches" data-slot="legs"></div>
        </fieldset>
        <label class="field">Room code
          <input id="room-code" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="Optional" />
        </label>
        <p id="lobby-error" class="error" hidden></p>
        <div class="actions">
          <button type="button" id="quick-join" class="btn primary">Quick join</button>
          <button type="button" id="create-room" class="btn gold">Create room</button>
          <button type="button" id="join-room" class="btn ghost">Join code</button>
        </div>
        <p class="hint">WASD or the joystick to move, Space or Jump to hop, drag to look around. Invite friends with a room code.</p>
      </form>
    `
    this.nameInput = this.need('name-input') as HTMLInputElement
    this.codeInput = this.need('room-code') as HTMLInputElement
    this.error = this.need('lobby-error')
    this.nameInput.value = storedName
    if (preset && preset !== 'LOBBY' && preset !== 'PUBLIC') this.codeInput.value = preset
    this.buttons = [...this.root.querySelectorAll('button')].filter((node): node is HTMLButtonElement => node instanceof HTMLButtonElement)
    this.fillSwatches('head', HEADS)
    this.fillSwatches('torso', TORSOS)
    this.fillSwatches('legs', LEGS)
    this.paintMini()
    this.nameInput.addEventListener('input', () => this.emit())
    this.need('quick-join').addEventListener('click', () => this.submit('public'))
    this.need('create-room').addEventListener('click', () => this.submit('create'))
    this.need('join-room').addEventListener('click', () => this.submit('code'))
    this.root.querySelector('#lobby-form')?.addEventListener('submit', (event) => {
      event.preventDefault()
      this.submit(this.codeInput.value.trim() ? 'code' : 'public')
    })
    this.emit()
  }

  setBusy(busy: boolean): void {
    for (const button of this.buttons) button.disabled = busy
    this.nameInput.disabled = busy
    this.codeInput.disabled = busy
    if (busy) this.setError('')
  }

  setError(message: string): void {
    this.error.textContent = message
    this.error.hidden = message.length === 0
  }

  hide(): void {
    this.root.hidden = true
  }

  private submit(mode: JoinMode): void {
    const name = sanitizeName(this.nameInput.value)
    const code = this.codeInput.value.trim().toUpperCase()
    if (mode === 'code' && code.length < 4) {
      this.setError('Enter a 4-character room code')
      return
    }
    this.setError('')
    try {
      localStorage.setItem('obby-name', name)
      localStorage.setItem('obby-colors', JSON.stringify(this.colors))
    } catch {
      /* ignore */
    }
    this.hooks.onSubmit({ name, colors: this.colors, mode, code: code || undefined })
  }

  private emit(): void {
    this.paintMini()
    this.hooks.onChange(sanitizeName(this.nameInput.value), this.colors)
  }

  private fillSwatches(slot: keyof AvatarColors, colors: string[]): void {
    const row = this.root.querySelector(`[data-slot="${slot}"]`)
    if (!(row instanceof HTMLElement)) return
    for (const color of colors) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'swatch'
      button.style.background = color
      button.setAttribute('aria-label', `${slot} ${color}`)
      button.setAttribute('aria-pressed', this.colors[slot].toLowerCase() === color.toLowerCase() ? 'true' : 'false')
      button.addEventListener('click', () => {
        this.colors = { ...this.colors, [slot]: color }
        for (const peer of row.querySelectorAll('button')) peer.setAttribute('aria-pressed', peer === button ? 'true' : 'false')
        this.emit()
      })
      row.append(button)
    }
  }

  private paintMini(): void {
    for (const part of this.root.querySelectorAll<HTMLElement>('[data-part]')) {
      const key = part.dataset.part
      if (key === 'head' || key === 'arm') part.style.background = this.colors.head
      if (key === 'torso') part.style.background = this.colors.torso
      if (key === 'leg') part.style.background = this.colors.legs
    }
  }

  private need(id: string): HTMLElement {
    const node = this.root.querySelector(`#${id}`)
    if (!(node instanceof HTMLElement)) throw new Error(`Missing lobby node #${id}`)
    return node
  }
}

function loadName(): string {
  try {
    return sanitizeName(localStorage.getItem('obby-name') ?? '')
  } catch {
    return 'Player'
  }
}

function loadColors(): AvatarColors {
  try {
    return sanitizeColors(JSON.parse(localStorage.getItem('obby-colors') ?? 'null'))
  } catch {
    return { ...DEFAULT_COLORS }
  }
}
