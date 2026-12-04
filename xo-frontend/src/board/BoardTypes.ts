import type { PieceColor } from 'shared-frontend'

/** Поле 10×10, для победы нужно 5 знаков подряд (правила проверяет сервер). */
export const BOARD_SIZE = 10

export type Mark = 'X' | 'O'
export type XoGameState = 'NORMAL' | 'WIN' | 'DRAW'

/** WHITE играет крестиками и ходит первым, BLACK — ноликами (так работает общий выбор цвета). */
export const markOf = (color: PieceColor): Mark => (color === 'WHITE' ? 'X' : 'O')

export const markMetadata = {
  X: { name: 'Крестики', symbol: '✕' },
  O: { name: 'Нолики', symbol: '◯' },
} as const

export interface XoBoardState {
  started: boolean
  finished: boolean
  cells: (Mark | null)[]
  turn: PieceColor
  winLine: number[]
  /** Последний сделанный ход: на большом поле иначе трудно заметить ход соперника. */
  lastMove: number | null
}
