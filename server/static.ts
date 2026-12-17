import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
}

export function resolveStaticPath(root: string, requestPath: string): string | null {
  const raw = (requestPath.split('?')[0] || '/').replace(/\\/g, '/')
  let pathname = raw
  try {
    pathname = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (pathname.includes('\0')) return null
  if (pathname === '/' || pathname === '') pathname = '/index.html'
  if (!pathname.startsWith('/')) return null
  const rootResolved = path.resolve(root)
  const file = path.resolve(rootResolved, `.${pathname}`)
  if (file !== rootResolved && !file.startsWith(rootResolved + path.sep)) return null
  return file
}

function contentType(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
}

function sendFile(file: string, res: ServerResponse, cache: string): void {
  const stream = fs.createReadStream(file)
  stream.on('open', () => {
    res.writeHead(200, {
      'content-type': contentType(file),
      'cache-control': cache,
    })
  })
  stream.on('error', () => {
    if (res.headersSent) {
      res.destroy()
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Not found')
  })
  stream.pipe(res)
}

export function serveStatic(req: IncomingMessage, res: ServerResponse, root: string): void {
  const requestPath = req.url || '/'
  const resolved = resolveStaticPath(root, requestPath)
  if (!resolved) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Bad path')
    return
  }
  fs.stat(resolved, (error, stat) => {
    if (!error && stat.isFile()) {
      const cache = path.basename(resolved) === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable'
      sendFile(resolved, res, cache)
      return
    }
    if (!path.extname(resolved)) {
      const index = path.join(path.resolve(root), 'index.html')
      sendFile(index, res, 'no-cache')
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Not found')
  })
}
