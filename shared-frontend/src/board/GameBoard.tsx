import { useMemo, type ReactNode } from 'react'
import type { EventBus } from '../game/EventBus'
import { BoardCell } from './BoardCell'
import { BOARD_EVENTS } from './events'
import type { BoardPiece } from './types'
import { useBoardState } from './useBoardState'

interface GameBoardProps<P extends BoardPiece> {
  eventBus: EventBus
  /** Как рисовать фигуру: это единственное, чем доски игр отличаются. */
  renderPiece: (piece: P) => ReactNode
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1]

/** Доска 8×8: ориентация по цвету игрока, подсветка ходов, клики уходят в шину событий. */
export const GameBoard = <P extends BoardPiece>({ eventBus, renderPiece }: GameBoardProps<P>) => {
  const { perspective, pieces, highlights, isFinished, isStarted } = useBoardState(eventBus)

  const files = perspective === 'WHITE' ? FILES : [...FILES].reverse()
  const ranks = perspective === 'WHITE' ? RANKS : [...RANKS].reverse()

  const pieceMap = useMemo(() => new Map((pieces as P[]).map((piece) => [piece.coordinates, piece])), [pieces])

  if (!isStarted) {
    return null
  }

  return (
    <div className={`board ${isFinished ? 'finished' : ''}`}>
      {ranks.map((rank, rIndex) =>
        files.map((file, fIndex) => {
          const coord = `${file}${rank}`
          const piece = pieceMap.get(coord)
          return (
            <BoardCell
              key={coord}
              coord={coord}
              file={file}
              rank={rank}
              isLight={(rIndex + fIndex) % 2 === 0}
              isHighlighted={highlights.has(coord)}
              showFileCoord={rIndex === 7}
              showRankCoord={fIndex === 0}
              onClick={() => eventBus.emit(BOARD_EVENTS.cellClick, { coord })}
            >
              {piece && renderPiece(piece)}
            </BoardCell>
          )
        }),
      )}
    </div>
  )
}
