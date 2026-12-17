import fs from 'node:fs'
import path from 'node:path'
import { createGameServer } from './app'

const port = Number(process.env.PORT || 3000)
if (!Number.isFinite(port) || port <= 0) {
  console.error('PORT must be a positive number')
  process.exit(1)
}

const clientDir = path.resolve(process.cwd(), 'dist/client')
const clientReady = fs.existsSync(path.join(clientDir, 'index.html'))
const development = process.env.NODE_ENV === 'development'
const serveClient = !development && (process.env.NODE_ENV === 'production' || clientReady)

const app = createGameServer({
  serveClient,
  clientDir,
})

app.server.listen(port, '0.0.0.0', () => {
  const mode = serveClient ? 'client+websocket' : 'websocket only'
  console.log(`Obby Party listening on http://0.0.0.0:${port} (${mode})`)
})
