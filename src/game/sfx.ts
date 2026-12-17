export class Sfx {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  muted = false

  constructor() {
    try {
      this.muted = localStorage.getItem('obby-mute') === '1'
    } catch {
      this.muted = false
    }
  }

  unlock(): void {
    const Ctx = window.AudioContext
    if (!this.ctx) {
      this.ctx = new Ctx()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.28
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master) this.master.gain.value = muted ? 0 : 0.28
    try {
      localStorage.setItem('obby-mute', muted ? '1' : '0')
    } catch {
      /* private mode */
    }
  }

  toggle(): boolean {
    this.unlock()
    this.setMuted(!this.muted)
    return this.muted
  }

  jump(): void {
    this.blip(460, 720, 0.11, 'square', 0.09)
  }

  bounce(): void {
    this.blip(520, 1040, 0.16, 'triangle', 0.14)
    this.blip(780, 1240, 0.12, 'sine', 0.05)
  }

  checkpoint(): void {
    this.blip(660, 660, 0.09, 'square', 0.07)
    window.setTimeout(() => this.blip(880, 1180, 0.16, 'square', 0.08), 80)
  }

  hazard(): void {
    this.blip(220, 70, 0.22, 'sawtooth', 0.06)
  }

  victory(): void {
    const notes = [523, 659, 784, 1046]
    notes.forEach((freq, index) => {
      window.setTimeout(() => this.blip(freq, freq * 1.02, 0.22, 'triangle', 0.1), index * 120)
    })
  }

  private blip(from: number, to: number, duration: number, type: OscillatorType, gain: number): void {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const amp = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + duration)
    amp.gain.setValueAtTime(gain, t)
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(amp)
    amp.connect(this.master)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }
}
