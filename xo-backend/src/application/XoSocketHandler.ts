import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { RawData, WebSocket } from 'ws'

import { Game, opposite } from './Game.js'
import { isClientCommand, isColor, type Color, type ServerEvent } from '../protocol.js'
import { chooseBotMove } from './XoBot.js'

const MAX_PLAYERS = 2
const OPEN = 1

/** Комната = одна партия: против бота или по приглашению на двоих. */
interface Room {
  id: string
  game: Game
  sockets: Set<WebSocket>
  invited: boolean
  botColor?: Color
  hostColor?: Color
  cleanupTimer?: NodeJS.Timeout
}

interface Client {
  room: Room
  origin?: string
  color?: Color
}

type Payload = Record<string, unknown>

export class XoSocketHandler {
  private readonly rooms = new Map<string, Room>()
  private readonly clients = new Map<WebSocket, Client>()

  constructor(private readonly emptyGameTtlMs: number) {}

  onConnection = (socket: WebSocket, request: IncomingMessage): void => {
    const requestedId = new URL(request.url ?? '/', 'http://localhost').searchParams.get('gameSessionId')

    let room: Room
    if (requestedId) {
      const existing = this.rooms.get(requestedId)
      if (!existing) {
        this.reject(socket, 'Игра не найдена')
        return
      }
      if (this.openCount(existing) >= MAX_PLAYERS) {
        this.reject(socket, 'В игре уже два игрока')
        return
      }
      room = existing
    } else {
      room = this.createRoom(randomUUID())
    }

    this.cancelCleanup(room)
    room.sockets.add(socket)
    this.clients.set(socket, { room, origin: request.headers.origin })

    socket.on('message', (data) => this.onMessage(socket, data))
    socket.on('close', () => this.onClose(socket))
    socket.on('error', () => socket.terminate())

    if (requestedId) {
      this.startInviteGameIfReady(room)
    }
  }

  shutdown = (): void => {
    for (const room of [...this.rooms.values()]) {
      this.removeRoom(room)
    }
  }

  private onMessage = (socket: WebSocket, data: RawData): void => {
    const message = this.parse(data.toString())
    if (!message) {
      this.sendError(socket, 'Некорректный JSON')
      return
    }

    if (!isClientCommand(message.type)) {
      this.sendError(socket, `Неизвестный тип сообщения: ${String(message.type)}`)
      return
    }

    const payload = (message.payload ?? undefined) as Payload | undefined
    switch (message.type) {
      case 'PING':
        return
      case 'END_GAME':
        this.handleEndGame(socket)
        return
      case 'START_GAME':
        this.withPayload(socket, payload, (p) => this.handleStartGame(socket, p))
        return
      case 'INVITE':
        this.withPayload(socket, payload, (p) => this.handleInvite(socket, p))
        return
      case 'MAKE_MOVE':
        this.withPayload(socket, payload, (p) => this.handleMove(socket, p))
        return
    }
  }

  private onClose = (socket: WebSocket): void => {
    const client = this.clients.get(socket)
    if (!client) {
      return
    }

    this.clients.delete(socket)
    const { room } = client
    room.sockets.delete(socket)

    if (room.sockets.size === 0) {
      if (room.invited) {
        this.scheduleCleanup(room)
      } else {
        this.removeRoom(room)
      }
      return
    }

    if (room.invited) {
      this.broadcast(room, 'GAME_ENDED', { message: 'Соперник покинул игру' })
      this.removeRoom(room)
    }
  }

  /** Партия против бота: игрок выбирает цвет, бот играет противоположным. */
  private handleStartGame = (socket: WebSocket, data: Payload): void => {
    const client = this.clients.get(socket)
    const color = this.readColor(socket, data)
    if (!client || !color) {
      return
    }

    const { room } = client
    if (room.invited) {
      this.sendError(socket, 'В игре по приглашению нельзя играть с ботом')
      return
    }

    room.game.reset()
    room.botColor = opposite(color)
    client.color = color

    this.sendState(room)
    this.playBotIfNeeded(room)
  }

  private handleInvite = (socket: WebSocket, data: Payload): void => {
    const client = this.clients.get(socket)
    const color = this.readColor(socket, data)
    if (!client || !color) {
      return
    }

    const { room } = client
    this.rooms.delete(room.id)
    room.id = randomUUID()
    room.invited = true
    room.hostColor = color
    room.botColor = undefined
    room.game.reset()
    client.color = color
    this.rooms.set(room.id, room)

    this.sendEvent(socket, 'INVITE_CREATED', {
      gameSessionId: room.id,
      inviteUrl: this.buildInviteUrl(client.origin, room.id),
      color,
      message: 'Ссылка приглашения создана. Ожидаем второго игрока.',
    })
    this.sendEvent(socket, 'PLAYER_COLOR', { color })
    this.sendEvent(socket, 'WAITING_FOR_OPPONENT', { message: 'Ожидаем подключения второго игрока...' })
  }

  private handleEndGame = (socket: WebSocket): void => {
    const client = this.clients.get(socket)
    if (!client) {
      return
    }

    this.broadcast(client.room, 'GAME_ENDED', { message: 'Партия завершена досрочно!' })
    this.removeRoom(client.room)
  }

  private handleMove = (socket: WebSocket, data: Payload): void => {
    const client = this.clients.get(socket)
    if (!client) {
      return
    }

    const { room, color } = client
    if (!color) {
      this.sendError(socket, 'Игра не начата')
      return
    }
    if (room.invited && this.openCount(room) < MAX_PLAYERS) {
      this.sendError(socket, 'Ожидаем подключения второго игрока')
      return
    }

    const cell = data.cell
    if (typeof cell !== 'number') {
      this.sendError(socket, 'Не указана клетка')
      return
    }

    const result = room.game.makeMove(cell, color)
    if (!result.ok) {
      this.sendError(socket, result.message)
      return
    }

    this.broadcast(room, 'MOVE', { move: result.move })
    this.sendState(room)
    this.playBotIfNeeded(room)
  }

  private playBotIfNeeded = (room: Room): void => {
    const { game, botColor } = room
    if (!botColor || game.isOver() || game.getTurn() !== botColor) {
      return
    }

    const cell = chooseBotMove(game.getCells(), botColor)
    if (cell === null) {
      return
    }

    const result = game.makeMove(cell, botColor)
    if (!result.ok) {
      this.broadcast(room, 'ERROR', { message: result.message })
      return
    }

    this.broadcast(room, 'MOVE', { move: result.move })
    this.sendState(room)
  }

  private startInviteGameIfReady = (room: Room): void => {
    if (!room.invited) {
      this.sendState(room)
      return
    }
    if (this.openCount(room) < MAX_PLAYERS) {
      return
    }

    room.game.reset()

    for (const socket of room.sockets) {
      const client = this.clients.get(socket)
      if (!client) {
        continue
      }
      if (!client.color && room.hostColor) {
        client.color = opposite(room.hostColor)
      }
      if (client.color) {
        this.sendEvent(socket, 'PLAYER_COLOR', { color: client.color })
      }
    }

    this.broadcast(room, 'TOAST', { message: 'Второй игрок подключился. Партия началась!', type: 'success' })
    this.sendState(room)
  }

  private createRoom = (id: string): Room => {
    const room: Room = { id, game: new Game(), sockets: new Set(), invited: false }
    this.rooms.set(id, room)
    return room
  }

  private removeRoom = (room: Room): void => {
    this.cancelCleanup(room)
    this.rooms.delete(room.id)

    const sockets = [...room.sockets]
    room.sockets.clear()
    for (const socket of sockets) {
      this.clients.delete(socket)
      if (socket.readyState === OPEN) {
        socket.close(1000)
      }
    }
  }

  private scheduleCleanup = (room: Room): void => {
    this.cancelCleanup(room)
    room.cleanupTimer = setTimeout(() => {
      room.cleanupTimer = undefined
      if (room.sockets.size === 0) {
        this.removeRoom(room)
      }
    }, this.emptyGameTtlMs)
    room.cleanupTimer.unref()
  }

  private cancelCleanup = (room: Room): void => {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer)
      room.cleanupTimer = undefined
    }
  }

  private openCount = (room: Room): number => [...room.sockets].filter((socket) => socket.readyState === OPEN).length

  private sendState = (room: Room): void => {
    this.broadcast(room, 'STATE', room.game.snapshot())
  }

  private broadcast = (room: Room, type: ServerEvent, payload: unknown): void => {
    for (const socket of room.sockets) {
      this.sendEvent(socket, type, payload)
    }
  }

  private sendEvent = (socket: WebSocket, type: ServerEvent, payload: unknown): void => {
    if (socket.readyState === OPEN) {
      socket.send(JSON.stringify({ type, payload }))
    }
  }

  private sendError = (socket: WebSocket, message: string): void => {
    this.sendEvent(socket, 'ERROR', { message })
  }

  private reject = (socket: WebSocket, message: string): void => {
    this.sendError(socket, message)
    socket.close(1003)
  }

  private withPayload = (
    socket: WebSocket,
    payload: Payload | undefined,
    handler: (payload: Payload) => void,
  ): void => {
    if (!payload || typeof payload !== 'object') {
      this.sendError(socket, 'Payload отсутствует')
      return
    }
    handler(payload)
  }

  private readColor = (socket: WebSocket, data: Payload): Color | null => {
    if (data.color === undefined || data.color === null || data.color === '') {
      this.sendError(socket, 'Не указан цвет')
      return null
    }
    if (!isColor(data.color)) {
      this.sendError(socket, `Некорректный цвет: ${String(data.color)}`)
      return null
    }
    return data.color
  }

  private parse = (raw: string): { type?: unknown; payload?: unknown } | null => {
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as { type?: unknown; payload?: unknown }) : null
    } catch {
      return null
    }
  }

  private buildInviteUrl = (origin: string | undefined, gameSessionId: string): string => {
    const base = origin ? origin.replace(/\/+$/, '') : ''
    return `${base}/xo?gameSessionId=${gameSessionId}`
  }
}
