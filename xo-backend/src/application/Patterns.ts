import { BOARD_SIZE, CELL_COUNT, WIN_LENGTH } from './Game.js'

/** Оценка шаблонов: «четвёрка» с двумя открытыми концами выигрывает почти всегда, «тройка» — создаёт угрозу. */
export const SCORE = {
  FIVE: 100_000,
  OPEN_FOUR: 10_000,
  FOUR: 1_500,
  OPEN_THREE: 800,
  THREE: 100,
  OPEN_TWO: 40,
  TWO: 5,
} as const

/**
 * Шаблоны, которые бот ищет на линиях доски: X — свой знак, . — пустая клетка.
 * Края доски и знаки соперника шаблон не совпадают, поэтому закрытые формы ловятся
 * короткими шаблонами, а открытые — теми, что требуют пустых клеток с обеих сторон.
 */
const PATTERNS: readonly { score: number; shapes: readonly string[] }[] = [
  { score: SCORE.FIVE, shapes: ['XXXXX'] },
  { score: SCORE.OPEN_FOUR, shapes: ['.XXXX.'] },
  { score: SCORE.FOUR, shapes: ['XXXX.', '.XXXX', 'XXX.X', 'XX.XX', 'X.XXX'] },
  { score: SCORE.OPEN_THREE, shapes: ['..XXX.', '.XXX..', '.XX.X.', '.X.XX.'] },
  { score: SCORE.THREE, shapes: ['XXX..', '..XXX', '.XXX.', 'XX.X.', '.X.XX', 'XX..X', 'X..XX', 'X.X.X'] },
  { score: SCORE.OPEN_TWO, shapes: ['..XX..', '.XX.', '.X.X.', '.X..X.'] },
  { score: SCORE.TWO, shapes: ['XX.', '.XX', 'X.X', 'X..X'] },
]

interface Shape {
  text: string
  score: number
  stones: readonly number[]
}

// Порядок важен: от сильных шаблонов к слабым, чтобы знаки не засчитывались дважды
const SHAPES: readonly Shape[] = [...PATTERNS]
  .sort((a, b) => b.score - a.score)
  .flatMap(({ score, shapes }) =>
    shapes.map((text) => ({
      text,
      score,
      stones: [...text].flatMap((symbol, index) => (symbol === 'X' ? [index] : [])),
    })),
  )

/** Сумма очков шаблонов в строке; каждый знак участвует только в одном, самом сильном, шаблоне. */
const scoreLine = (line: string): number => {
  let used = 0
  let total = 0

  for (const { text, score, stones } of SHAPES) {
    let from = 0
    for (let at = line.indexOf(text, from); at >= 0; at = line.indexOf(text, from)) {
      from = at + 1

      const mask = stones.reduce((acc, offset) => acc | (1 << (at + offset)), 0)
      if (used & mask) {
        continue
      }

      used |= mask
      total += score
    }
  }

  return total
}

/** Линия кодируется числом в троичной системе: 0 — пусто, 1 — X, 2 — O; разряд = позиция в линии. */
export const POW3: readonly number[] = Array.from({ length: BOARD_SIZE + 1 }, (_, power) => 3 ** power)

const decode = (length: number, code: number, own: number): string => {
  let line = ''
  for (let position = 0; position < length; position += 1) {
    const digit = Math.floor(code / POW3[position]) % 3
    line += digit === 0 ? '.' : digit === own ? 'X' : 'O'
  }
  return line
}

interface SideTable {
  values: Int32Array
  known: Uint8Array
}

// Таблицы заполняются лениво: считаются только те расстановки, которые реально встретились в поиске
const tables = new Map<number, [SideTable, SideTable]>()

const tableFor = (length: number): [SideTable, SideTable] => {
  let table = tables.get(length)
  if (!table) {
    const create = (): SideTable => ({ values: new Int32Array(POW3[length]), known: new Uint8Array(POW3[length]) })
    table = [create(), create()]
    tables.set(length, table)
  }
  return table
}

/** Очки линии длины `length` с расстановкой `code` для стороны `side` (1 — X, 2 — O). */
export const lineScore = (length: number, code: number, side: 1 | 2): number => {
  const table = tableFor(length)[side - 1]
  if (!table.known[code]) {
    table.values[code] = scoreLine(decode(length, code, side))
    table.known[code] = 1
  }
  return table.values[code]
}

/** Код линии из строки вида ".XXXX.": удобно для тестов. */
export const encodeLine = (line: string): number =>
  [...line].reduce((code, symbol, position) => code + (symbol === 'X' ? 1 : symbol === 'O' ? 2 : 0) * POW3[position], 0)

const walk = (row: number, column: number, dRow: number, dColumn: number): number[] => {
  const cells: number[] = []
  for (let r = row, c = column; r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE; r += dRow, c += dColumn) {
    cells.push(r * BOARD_SIZE + c)
  }
  return cells
}

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index)

// Все линии, на которых может появиться пятёрка: строки, столбцы и обе диагонали длиной от WIN_LENGTH
const lineCells: number[][] = [
  ...range(BOARD_SIZE).map((row) => walk(row, 0, 0, 1)),
  ...range(BOARD_SIZE).map((column) => walk(0, column, 1, 0)),
  ...range(BOARD_SIZE).map((column) => walk(0, column, 1, 1)),
  ...range(BOARD_SIZE - 1).map((index) => walk(index + 1, 0, 1, 1)),
  ...range(BOARD_SIZE).map((column) => walk(0, column, 1, -1)),
  ...range(BOARD_SIZE - 1).map((index) => walk(index + 1, BOARD_SIZE - 1, 1, -1)),
].filter((cells) => cells.length >= WIN_LENGTH)

export const LINE_COUNT = lineCells.length
export const LINE_LENGTHS: readonly number[] = lineCells.map((cells) => cells.length)

export interface LineEntry {
  line: number
  position: number
}

/** Для каждой клетки: линии, через которые она проходит, и её позиция в каждой. */
export const CELL_LINES: readonly (readonly LineEntry[])[] = (() => {
  const result: LineEntry[][] = Array.from({ length: CELL_COUNT }, () => [])
  lineCells.forEach((cells, line) => cells.forEach((cell, position) => result[cell].push({ line, position })))
  return result
})()
