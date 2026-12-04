/** WHITE играет крестиками и ходит первым, BLACK — ноликами: так XO работает с общим выбором цвета. */
export type Color = 'WHITE' | 'BLACK'
export type Mark = 'X' | 'O'
export type GameState = 'NORMAL' | 'WIN' | 'DRAW'

/** Команды, которые клиент отправляет по WebSocket. */
export const CLIENT_COMMANDS = ['MAKE_MOVE', 'START_GAME', 'INVITE', 'END_GAME', 'PING'] as const
export type ClientCommand = (typeof CLIENT_COMMANDS)[number]

/** События, которые сервер отправляет клиенту по WebSocket. */
export type ServerEvent =
  | 'STATE'
  | 'MOVE'
  | 'ERROR'
  | 'TOAST'
  | 'GAME_ENDED'
  | 'INVITE_CREATED'
  | 'PLAYER_COLOR'
  | 'WAITING_FOR_OPPONENT'

export interface StatePayload {
  /** Поле 10×10 по строкам: индекс = строка * 10 + столбец. */
  cells: (Mark | null)[]
  turn: Color
  state: GameState
  winner?: Color
  /** Индексы клеток выигравшей линии (5 и более знаков подряд). */
  line?: number[]
}

export interface MovePayload {
  move: { cell: number; color: Color }
}

export const isClientCommand = (value: unknown): value is ClientCommand =>
  typeof value === 'string' && (CLIENT_COMMANDS as readonly string[]).includes(value)

export const isColor = (value: unknown): value is Color => value === 'WHITE' || value === 'BLACK'
