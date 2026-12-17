import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ServerMessage } from '../shared/protocol'
import { parseClientMessage } from '../shared/protocol'
import { RoomManager } from '../shared/rooms'
import { serveStatic } from './static'

export interface GameServer {
  server: Server
  rooms: RoomManager
  close: () => Promise<void>
}

export interface GameServerOptions {
  serveClient?: boolean
  clientDir?: string
  now?: () => number
  maxPlayers?: number
}

interface Client {
  ws: WebSocket
  id: string | null
  alive: boolean
}

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message))
}

export function createGameServer(options: GameServerOptions = {}): GameServer {
  const rooms = new RoomManager({ now: options.now, maxPlayers: options.maxPlayers })
  const clients = new Set<Client>()
  const byId = new Map<string, Client>()

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url || '/'
    if (url === '/health' || url.startsWith('/health?')) {
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (options.serveClient && options.clientDir) {
      serveStatic(req, res, options.clientDir)
      return
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Obby Party websocket server')
  })

  const wss = new WebSocketServer({ server, path: '/ws' })

  const broadcast = (ids: string[], message: ServerMessage, except?: string) => {
    for (const id of ids) {
      if (id === except) continue
      const client = byId.get(id)
      if (client) send(client.ws, message)
    }
  }

  wss.on('connection', (ws) => {
    const client: Client = { ws, id: null, alive: true }
    clients.add(client)
    ws.on('pong', () => {
      client.alive = true
    })
    ws.on('message', (data, isBinary) => {
      if (isBinary) return
      const text = data.toString()
      if (text.length > 8000) return
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        return
      }
      const message = parseClientMessage(parsed)
      if (!message) return
      if (message.type === 'join') {
        if (client.id) return
        const result = rooms.join({
          name: message.name,
          colors: message.colors,
          mode: message.mode,
          code: message.code,
        })
        if (!result.ok) {
          send(ws, { type: 'error', message: result.error })
          ws.close()
          return
        }
        client.id = result.self.id
        byId.set(client.id, client)
        send(ws, {
          type: 'welcome',
          selfId: result.self.id,
          room: result.roomCode,
          isPublic: result.isPublic,
          serverNow: Date.now(),
          you: result.self,
          players: result.players,
          leaderboard: result.leaderboard,
          chat: result.chat,
        })
        broadcast(
          result.players.map((player) => player.id),
          { type: 'joined', player: result.self },
          result.self.id,
        )
        return
      }
      if (!client.id) return
      if (message.type === 'pose') {
        rooms.pose(client.id, message)
        return
      }
      if (message.type === 'checkpoint') {
        const progress = rooms.checkpoint(client.id, message.id)
        if (!progress) return
        broadcast(rooms.playerIds(progress.roomCode), {
          type: 'progress',
          id: progress.id,
          checkpoint: progress.checkpoint,
          finished: false,
          leaderboard: progress.leaderboard,
          bestMs: progress.bestMs,
        })
        return
      }
      if (message.type === 'finish') {
        const progress = rooms.finish(client.id)
        if (!progress) return
        broadcast(rooms.playerIds(progress.roomCode), {
          type: 'progress',
          id: progress.id,
          checkpoint: progress.checkpoint,
          finished: true,
          timeMs: progress.timeMs,
          leaderboard: progress.leaderboard,
          bestMs: progress.bestMs,
        })
        return
      }
      if (message.type === 'reset') {
        const progress = rooms.reset(client.id)
        if (!progress) return
        broadcast(rooms.playerIds(progress.roomCode), {
          type: 'progress',
          id: progress.id,
          checkpoint: progress.checkpoint,
          finished: false,
          leaderboard: progress.leaderboard,
          bestMs: progress.bestMs,
        })
        return
      }
      if (message.type === 'chat') {
        const result = rooms.chat(client.id, message.text)
        if (!result.ok) {
          send(ws, { type: 'error', message: result.error })
          return
        }
        broadcast(rooms.playerIds(result.roomCode), { type: 'chat', ...result.line })
      }
    })
    ws.on('close', () => {
      clients.delete(client)
      if (!client.id) return
      byId.delete(client.id)
      const left = rooms.leave(client.id)
      if (!left) return
      broadcast(left.playerIds, { type: 'left', id: client.id })
    })
  })

  const tickTimer = setInterval(() => {
    const serverNow = Date.now()
    rooms.purge(serverNow)
    for (const room of rooms.list()) {
      if (room.playerCount === 0) continue
      const payload = JSON.stringify({
        type: 'players',
        serverNow,
        list: rooms.poses(room.code),
      })
      for (const id of room.playerIds) {
        const client = byId.get(id)
        if (client && client.ws.readyState === client.ws.OPEN) client.ws.send(payload)
      }
    }
  }, 50)
  tickTimer.unref()

  const pingTimer = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.ws.terminate()
        continue
      }
      client.alive = false
      client.ws.ping()
    }
  }, 15000)
  pingTimer.unref()

  return {
    server,
    rooms,
    close() {
      clearInterval(tickTimer)
      clearInterval(pingTimer)
      for (const client of clients) client.ws.close()
      wss.close()
      return new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    },
  }
}
