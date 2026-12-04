import type { Color, Mark } from '../protocol.js'
import { BOARD_SIZE, CELL_COUNT } from './Game.js'
import { CELL_LINES, LINE_COUNT, LINE_LENGTHS, POW3, SCORE, lineScore } from './Patterns.js'

export interface BotOptions {
  /** Максимальная глубина итеративного углубления (в полуходах). */
  maxDepth: number
  /** Лимит времени на ход, мс. */
  timeLimitMs: number
}

export const DEFAULT_BOT_OPTIONS: BotOptions = {
  maxDepth: Number(process.env.XO_BOT_MAX_DEPTH ?? 8),
  timeLimitMs: Number(process.env.XO_BOT_TIME_LIMIT_MS ?? 700),
}

type Side = 1 | 2

const WIN = 1_000_000
const MAX_EVAL = 900_000
const MAX_PLY = 24
const CANDIDATE_RADIUS = 2
const ROOT_WIDTH = 24
const OPPONENT_WEIGHT = 0.85
const DEFENCE_WEIGHT = 0.9

const sideOf = (color: Color): Side => (color === 'WHITE' ? 1 : 2)

const widthFor = (depth: number): number => (depth >= 3 ? 12 : 8)

/** Клетки в радиусе CANDIDATE_RADIUS: ходы рассматриваются только рядом с уже стоящими знаками. */
const NEIGHBORS: readonly (readonly number[])[] = Array.from({ length: CELL_COUNT }, (_, cell) => {
  const row = Math.floor(cell / BOARD_SIZE)
  const column = cell % BOARD_SIZE
  const result: number[] = []
  for (let r = row - CANDIDATE_RADIUS; r <= row + CANDIDATE_RADIUS; r += 1) {
    for (let c = column - CANDIDATE_RADIUS; c <= column + CANDIDATE_RADIUS; c += 1) {
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && (r !== row || c !== column)) {
        result.push(r * BOARD_SIZE + c)
      }
    }
  }
  return result
})

/** При равной оценке бот предпочитает центр. */
const CENTER_BONUS: readonly number[] = Array.from({ length: CELL_COUNT }, (_, cell) => {
  const row = Math.floor(cell / BOARD_SIZE)
  const column = cell % BOARD_SIZE
  const middle = (BOARD_SIZE - 1) / 2
  return 4 - Math.max(Math.abs(row - middle), Math.abs(column - middle))
})

const randomBits = (): number => Math.floor(Math.random() * 2 ** 26)
const ZOBRIST_A = Int32Array.from({ length: 3 * CELL_COUNT }, randomBits)
const ZOBRIST_B = Int32Array.from({ length: 3 * CELL_COUNT }, randomBits)

const enum Bound {
  EXACT,
  LOWER,
  UPPER,
}

interface TableEntry {
  depth: number
  value: number
  bound: Bound
  move: number
}

interface Generated {
  /** Клетка, ставящая пятёрку прямо сейчас (или -1). */
  win: number
  /** Клетка, которую обязательно закрыть: иначе соперник ставит пятёрку (или -1). */
  block: number
  /** Остальные ходы-кандидаты, лучшие по шаблонам — первыми. */
  moves: number[]
}

/**
 * Поиск хода: alpha-beta (negamax) с итеративным углублением и таблицей транспозиций.
 * Позиция оценивается по шаблонам на линиях (открытые/закрытые двойки, тройки, четвёрки), а ходы
 * упорядочиваются по тому, сколько шаблонов они создают у бота и разрушают у соперника.
 */
class Search {
  private readonly board = new Int8Array(CELL_COUNT)
  private readonly codes = new Int32Array(LINE_COUNT)
  private readonly lineScores = new Int32Array(LINE_COUNT * 2)
  private readonly totals = [0, 0]
  private readonly near = new Int8Array(CELL_COUNT)
  private readonly table = new Map<number, TableEntry>()
  private hashA = 0
  private hashB = 0
  private stones = 0
  private nodes = 0
  private aborted = false
  private readonly deadline: number

  constructor(
    cells: readonly (Mark | null)[],
    private readonly options: BotOptions,
  ) {
    this.deadline = Date.now() + options.timeLimitMs
    cells.forEach((mark, cell) => {
      if (mark) {
        this.place(cell, mark === 'X' ? 1 : 2)
      }
    })
  }

  findBestMove(side: Side): number {
    if (this.stones === 0) {
      const middle = BOARD_SIZE / 2
      return (middle - 1 + Math.round(Math.random())) * BOARD_SIZE + (middle - 1 + Math.round(Math.random()))
    }

    const root = this.generate(side)
    if (root.win >= 0) {
      return root.win
    }
    if (root.block >= 0) {
      return root.block
    }

    let moves = root.moves.slice(0, ROOT_WIDTH)
    if (moves.length <= 1) {
      return moves[0] ?? -1
    }

    let best = moves[0]
    const opponent = (3 - side) as Side

    for (let depth = 2; depth <= this.options.maxDepth; depth += 1) {
      let iterationBest = -1
      let iterationScore = -Infinity
      let alpha = -Infinity

      for (const cell of moves) {
        this.place(cell, side)
        const score = -this.negamax(depth - 1, 1, -Infinity, -alpha, opponent)
        this.remove(cell, side)

        if (this.aborted) {
          break
        }
        if (score > iterationScore) {
          iterationScore = score
          iterationBest = cell
        }
        alpha = Math.max(alpha, score)
      }

      if (this.aborted) {
        break
      }

      best = iterationBest
      // Лучший ход предыдущей глубины проверяется первым: так отсечений больше
      moves = [best, ...moves.filter((cell) => cell !== best)]

      if (Math.abs(iterationScore) >= WIN - MAX_PLY || Date.now() > this.deadline) {
        break
      }
    }

    return best
  }

  private negamax(depth: number, ply: number, alphaIn: number, betaIn: number, side: Side): number {
    this.nodes += 1
    if ((this.nodes & 1023) === 0 && Date.now() > this.deadline) {
      this.aborted = true
    }
    if (this.aborted) {
      return 0
    }

    const generated = this.generate(side)
    if (generated.win >= 0) {
      return WIN - ply
    }

    let moves = generated.moves
    let nextDepth = depth - 1
    if (generated.block >= 0) {
      // Вынужденный ответ не тратит глубину: иначе бот не видел бы цепочек из четвёрок
      moves = [generated.block]
      if (depth <= 0 && ply < MAX_PLY) {
        nextDepth = depth
      }
    } else if (depth <= 0) {
      return this.evaluate(side)
    }

    if (moves.length === 0) {
      return 0
    }

    let alpha = alphaIn
    let beta = betaIn
    const key = this.hashA * 2 ** 26 + this.hashB
    const entry = depth > 0 ? this.table.get(key) : undefined

    if (entry && entry.depth >= depth) {
      if (entry.bound === Bound.EXACT) {
        return entry.value
      }
      if (entry.bound === Bound.LOWER) {
        alpha = Math.max(alpha, entry.value)
      } else {
        beta = Math.min(beta, entry.value)
      }
      if (alpha >= beta) {
        return entry.value
      }
    }

    if (generated.block < 0) {
      moves = moves.slice(0, widthFor(depth))
      if (entry && moves.includes(entry.move)) {
        moves = [entry.move, ...moves.filter((cell) => cell !== entry.move)]
      }
    }

    const opponent = (3 - side) as Side
    let best = -Infinity
    let bestMove = moves[0]

    for (const cell of moves) {
      this.place(cell, side)
      const score = -this.negamax(nextDepth, ply + 1, -beta, -alpha, opponent)
      this.remove(cell, side)

      if (this.aborted) {
        return 0
      }
      if (score > best) {
        best = score
        bestMove = cell
      }
      alpha = Math.max(alpha, score)
      if (alpha >= beta) {
        break
      }
    }

    if (depth > 0) {
      const bound = best <= alphaIn ? Bound.UPPER : best >= betaIn ? Bound.LOWER : Bound.EXACT
      this.table.set(key, { depth, value: best, bound, move: bestMove })
    }

    return best
  }

  /** Оценка для стороны, которая ходит: свои шаблоны минус (чуть ослабленные) шаблоны соперника. */
  private evaluate(side: Side): number {
    const own = this.totals[side - 1]
    const other = this.totals[2 - side]
    return Math.max(-MAX_EVAL, Math.min(MAX_EVAL, Math.round(own - other * OPPONENT_WEIGHT)))
  }

  /** Кандидаты хода: победа, обязательная защита и остальные клетки, упорядоченные по шаблонам. */
  private generate(side: Side): Generated {
    const opponent = (3 - side) as Side
    const scored: { cell: number; rank: number }[] = []
    let block = -1

    for (let cell = 0; cell < CELL_COUNT; cell += 1) {
      if (this.board[cell] !== 0 || this.near[cell] === 0) {
        continue
      }

      let attack = 0
      let defence = 0
      let wins = false
      let opponentWins = false

      for (const { line, position } of CELL_LINES[cell]) {
        const length = LINE_LENGTHS[line]
        const power = POW3[position]
        const code = this.codes[line]
        const mine = lineScore(length, code + side * power, side)
        const theirs = lineScore(length, code + opponent * power, opponent)

        attack += mine - this.lineScores[line * 2 + side - 1]
        defence += theirs - this.lineScores[line * 2 + opponent - 1]
        wins ||= mine >= SCORE.FIVE
        opponentWins ||= theirs >= SCORE.FIVE
      }

      if (wins) {
        return { win: cell, block: -1, moves: [] }
      }
      if (opponentWins) {
        block = cell
      }

      scored.push({ cell, rank: attack + defence * DEFENCE_WEIGHT + CENTER_BONUS[cell] })
    }

    scored.sort((a, b) => b.rank - a.rank)
    return { win: -1, block, moves: scored.map((entry) => entry.cell) }
  }

  private place(cell: number, side: Side): void {
    this.board[cell] = side
    this.stones += 1
    this.hashA ^= ZOBRIST_A[side * CELL_COUNT + cell]
    this.hashB ^= ZOBRIST_B[side * CELL_COUNT + cell]

    for (const { line, position } of CELL_LINES[cell]) {
      this.codes[line] += side * POW3[position]
      this.refreshLine(line)
    }
    for (const neighbor of NEIGHBORS[cell]) {
      this.near[neighbor] += 1
    }
  }

  private remove(cell: number, side: Side): void {
    this.board[cell] = 0
    this.stones -= 1
    this.hashA ^= ZOBRIST_A[side * CELL_COUNT + cell]
    this.hashB ^= ZOBRIST_B[side * CELL_COUNT + cell]

    for (const { line, position } of CELL_LINES[cell]) {
      this.codes[line] -= side * POW3[position]
      this.refreshLine(line)
    }
    for (const neighbor of NEIGHBORS[cell]) {
      this.near[neighbor] -= 1
    }
  }

  /** Пересчитывает очки линии и общие суммы: меняются только линии, через которые прошёл ход. */
  private refreshLine(line: number): void {
    const length = LINE_LENGTHS[line]
    const code = this.codes[line]

    for (const side of [1, 2] as const) {
      const index = line * 2 + side - 1
      const next = lineScore(length, code, side)
      this.totals[side - 1] += next - this.lineScores[index]
      this.lineScores[index] = next
    }
  }
}

/** Выбирает ход бота; null, если свободных клеток не осталось. */
export const chooseBotMove = (
  board: readonly (Mark | null)[],
  botColor: Color,
  options: BotOptions = DEFAULT_BOT_OPTIONS,
): number | null => {
  if (board.every((mark) => mark !== null)) {
    return null
  }

  const cell = new Search(board, options).findBestMove(sideOf(botColor))
  return cell >= 0 ? cell : board.findIndex((mark) => mark === null)
}
