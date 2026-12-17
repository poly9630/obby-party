import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { DEFAULT_COLORS } from '../shared/protocol'
import { createGameServer, type GameServer } from '../server/app'
import { resolveStaticPath } from '../server/static'

const open: GameServer[] = []

afterEach(async () => {
  while (open.length) {
    const app = open.pop()
    if (app) await app.close()
  }
})

function listen(app: GameServer): Promise<number> {
  open.push(app)
  return new Promise((resolve) => {
    app.server.listen(0, '127.0.0.1', () => {
      const address = app.server.address() as AddressInfo
      resolve(address.port)
    })
  })
}

function connect(port: number): Promise<WebSocket> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve(socket))
    socket.once('error', reject)
  })
}

function waitFor<T>(socket: WebSocket, predicate: (message: T) => boolean, timeout = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage)
      reject(new Error('timed out waiting for a server message'))
    }, timeout)
    const onMessage = (data: WebSocket.RawData) => {
      const message = JSON.parse(data.toString()) as T
      if (!predicate(message)) return
      clearTimeout(timer)
      socket.off('message', onMessage)
      resolve(message)
    }
    socket.on('message', onMessage)
  })
}

describe('websocket server', () => {
  it('rejects unsafe static paths', () => {
    expect(resolveStaticPath('/tmp/obby-client', '/index.html')).toBe('/tmp/obby-client/index.html')
    expect(resolveStaticPath('/tmp/obby-client', '/../secret.txt')).toBeNull()
    expect(resolveStaticPath('/tmp/obby-client', '/%2e%2e/secret.txt')).toBeNull()
  })

  it('lets two clients share pose, chat, and health', async () => {
    const app = createGameServer()
    const port = await listen(app)
    const health = await fetch(`http://127.0.0.1:${port}/health`)
    expect(await health.json()).toEqual({ ok: true })

    const alpha = await connect(port)
    const beta = await connect(port)
    const alphaWelcome = waitFor<{ type: string; selfId: string; room: string }>(alpha, (message) => message.type === 'welcome')
    alpha.send(JSON.stringify({ type: 'join', name: 'Alpha', colors: DEFAULT_COLORS, mode: 'public' }))
    const welcome = await alphaWelcome
    expect(welcome.room).toBe('LOBBY')

    const betaWelcome = waitFor<{ type: string; players: { id: string }[] }>(beta, (message) => message.type === 'welcome')
    beta.send(JSON.stringify({ type: 'join', name: 'Beta', colors: DEFAULT_COLORS, mode: 'public' }))
    const betaJoined = await betaWelcome
    expect(betaJoined.players.some((player) => player.id === welcome.selfId)).toBe(true)

    const moved = waitFor<{ type: string; list: { id: string; x: number }[] }>(
      beta,
      (message) => message.type === 'players' && message.list.some((pose) => pose.id === welcome.selfId && pose.x > 5),
    )
    alpha.send(JSON.stringify({ type: 'pose', x: 8, y: 3, z: 1, yaw: 0.4, vy: 0, grounded: true }))
    const sync = await moved
    expect(sync.list.find((pose) => pose.id === welcome.selfId)?.x).toBe(8)

    const chat = waitFor<{ type: string; text: string; name: string }>(beta, (message) => message.type === 'chat')
    alpha.send(JSON.stringify({ type: 'chat', text: 'glhf' }))
    expect(await chat).toMatchObject({ name: 'Alpha', text: 'glhf' })

    const missing = await connect(port)
    const error = waitFor<{ type: string; message: string }>(missing, (message) => message.type === 'error')
    missing.send(JSON.stringify({ type: 'join', name: 'Nope', colors: DEFAULT_COLORS, mode: 'code', code: 'ZZZZ' }))
    expect((await error).message).toMatch(/not found/i)

    alpha.close()
    beta.close()
    missing.close()
  })
})
