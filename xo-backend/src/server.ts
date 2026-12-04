import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

import { XoSocketHandler } from './application/XoSocketHandler.js'

const WS_PATH = '/xo/ws'
const MAX_MESSAGE_BYTES = 4096

const port = Number(process.env.XO_PORT ?? 3001)
// Сервер доступен только Spring-прокси на этой же машине; наружу его открывать не нужно
const host = process.env.XO_HOST ?? '127.0.0.1'
const emptyGameTtlMs = Number(process.env.XO_EMPTY_GAME_TTL_SECONDS ?? 60) * 1000

const handler = new XoSocketHandler(emptyGameTtlMs)

const server = createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'Content-Type': 'text/plain' })
    response.end('ok')
    return
  }

  response.writeHead(404)
  response.end()
})

const wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: MAX_MESSAGE_BYTES })
wss.on('connection', handler.onConnection)
server.listen(port, host, () => {})

const shutdown = (): void => {
  handler.shutdown()
  wss.close()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
