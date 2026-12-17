import type { AvatarColors, ClientMessage, JoinMode, ServerMessage } from '../../shared/protocol'

export interface OnlineSession {
  selfId: string
  room: string
  isPublic: boolean
  welcome: Extract<ServerMessage, { type: 'welcome' }>
  send(message: ClientMessage): void
  subscribe(handler: (message: ServerMessage) => void): void
  onDisconnect(handler: () => void): void
  close(): void
}

export type ConnectResult = { kind: 'online'; session: OnlineSession } | { kind: 'offline' } | { kind: 'denied'; message: string }

export function connect(input: { name: string; colors: AvatarColors; mode: JoinMode; code?: string }): Promise<ConnectResult> {
  return new Promise((resolve) => {
    let socket: WebSocket
    try {
      socket = new WebSocket(socketUrl())
    } catch {
      resolve({ kind: 'offline' })
      return
    }
    const queued: ServerMessage[] = []
    let handler: ((message: ServerMessage) => void) | null = null
    let disconnect: (() => void) | null = null
    let settled = false
    const timer = window.setTimeout(() => finish({ kind: 'offline' }), 4000)

    function finish(result: ConnectResult): void {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      if (result.kind !== 'online') {
        try {
          socket.close()
        } catch {
          /* already closed */
        }
      }
      resolve(result)
    }

    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'join', name: input.name, colors: input.colors, mode: input.mode, code: input.code } satisfies ClientMessage))
    })
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return
      let parsed: unknown
      try {
        parsed = JSON.parse(event.data)
      } catch {
        return
      }
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') return
      const message = parsed as ServerMessage
      if (!settled) {
        if (message.type === 'error') {
          finish({ kind: 'denied', message: message.message })
          return
        }
        if (message.type === 'welcome') {
          const session: OnlineSession = {
            selfId: message.selfId,
            room: message.room,
            isPublic: message.isPublic,
            welcome: message,
            send(next) {
              if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(next))
            },
            subscribe(next) {
              handler = next
              const pending = queued.splice(0)
              for (const item of pending) next(item)
            },
            onDisconnect(next) {
              disconnect = next
            },
            close() {
              socket.close()
            },
          }
          finish({ kind: 'online', session })
        }
        return
      }
      if (handler) handler(message)
      else queued.push(message)
    })
    socket.addEventListener('error', () => {
      if (!settled) finish({ kind: 'offline' })
    })
    socket.addEventListener('close', () => {
      if (!settled) finish({ kind: 'offline' })
      else disconnect?.()
    })
  })
}

function socketUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${location.host}/ws`
}
