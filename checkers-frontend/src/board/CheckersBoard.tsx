import { GameBoard, type EventBus } from 'shared-frontend'
import { useCheckersController } from '../game/useCheckersController'
import type { PieceType } from './BoardTypes'
import { Piece } from './Piece'

export const CheckersBoard = ({ eventBus }: { eventBus: EventBus }) => {
  useCheckersController(eventBus)
  return <GameBoard<PieceType> eventBus={eventBus} renderPiece={(piece) => <Piece piece={piece} />} />
}
