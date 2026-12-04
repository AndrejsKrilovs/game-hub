import { GameBoard, type EventBus } from 'shared-frontend'
import { useChessController } from '../game/useChessController'
import type { PieceType } from './BoardTypes'
import { Piece } from './Piece'

export const ChessBoard = ({ eventBus }: { eventBus: EventBus }) => {
  useChessController(eventBus)
  return <GameBoard<PieceType> eventBus={eventBus} renderPiece={(piece) => <Piece piece={piece} />} />
}
