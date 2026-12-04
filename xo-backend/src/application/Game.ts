import type { Color, GameState, Mark, StatePayload } from '../protocol.js'

export const BOARD_SIZE = 10
export const WIN_LENGTH = 5
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE

export type Cells = (Mark | null)[]

/** Направления (строка, столбец): горизонталь, вертикаль и две диагонали. */
const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
] as const

export const markOf = (color: Color): Mark => (color === 'WHITE' ? 'X' : 'O')

export const colorOf = (mark: Mark): Color => (mark === 'X' ? 'WHITE' : 'BLACK')

export const opposite = (color: Color): Color => (color === 'WHITE' ? 'BLACK' : 'WHITE')

export const freeCells = (cells: readonly (Mark | null)[]): number[] =>
  cells.flatMap((mark, index) => (mark === null ? [index] : []))

const inBoard = (row: number, column: number): boolean =>
  row >= 0 && row < BOARD_SIZE && column >= 0 && column < BOARD_SIZE

/**
 * Выигрышная линия (WIN_LENGTH и более одинаковых знаков подряд), проходящая через клетку.
 * Возвращает индексы всех клеток линии или null, если клетка пуста или линии нет.
 */
export const winningLineThrough = (cells: readonly (Mark | null)[], cell: number): number[] | null => {
  const mark = cells[cell]
  if (!mark) {
    return null
  }

  const row = Math.floor(cell / BOARD_SIZE)
  const column = cell % BOARD_SIZE

  for (const [dRow, dColumn] of DIRECTIONS) {
    const line = [cell]
    for (const sign of [1, -1]) {
      let r = row + dRow * sign
      let c = column + dColumn * sign
      while (inBoard(r, c) && cells[r * BOARD_SIZE + c] === mark) {
        line.push(r * BOARD_SIZE + c)
        r += dRow * sign
        c += dColumn * sign
      }
    }

    if (line.length >= WIN_LENGTH) {
      return line.sort((a, b) => a - b)
    }
  }
  return null
}

export type MoveResult = { ok: true; move: { cell: number; color: Color } } | { ok: false; message: string }

/** Состояние одной партии: правила, очередность ходов, победа и ничья. */
export class Game {
  private cells: Cells = Array<Mark | null>(CELL_COUNT).fill(null)
  private turn: Color = 'WHITE'
  private state: GameState = 'NORMAL'
  private winner?: Color
  private line?: number[]

  reset(): void {
    this.cells = Array<Mark | null>(CELL_COUNT).fill(null)
    this.turn = 'WHITE'
    this.state = 'NORMAL'
    this.winner = undefined
    this.line = undefined
  }

  getTurn(): Color {
    return this.turn
  }

  isOver(): boolean {
    return this.state !== 'NORMAL'
  }

  getCells(): readonly (Mark | null)[] {
    return this.cells
  }

  makeMove(cell: number, color: Color): MoveResult {
    if (this.isOver()) {
      return { ok: false, message: 'Партия уже завершена' }
    }
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELL_COUNT) {
      return { ok: false, message: 'Некорректная клетка' }
    }
    if (color !== this.turn) {
      return { ok: false, message: 'Сейчас не ваш ход' }
    }
    if (this.cells[cell] !== null) {
      return { ok: false, message: 'Клетка уже занята' }
    }

    this.cells[cell] = markOf(color)

    const line = winningLineThrough(this.cells, cell)
    if (line) {
      this.state = 'WIN'
      this.winner = color
      this.line = line
    } else if (freeCells(this.cells).length === 0) {
      this.state = 'DRAW'
    } else {
      this.turn = opposite(color)
    }

    return { ok: true, move: { cell, color } }
  }

  snapshot(): StatePayload {
    return {
      cells: [...this.cells],
      turn: this.turn,
      state: this.state,
      ...(this.winner && { winner: this.winner }),
      ...(this.line && { line: this.line }),
    }
  }
}
