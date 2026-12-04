export type PieceColor = 'WHITE' | 'BLACK'
export type BoardPerspective = PieceColor
export type MoveHighlight = { to: string }

/** Минимум, который нужен общей доске: тип фигуры задаёт конкретная игра. */
export type BoardPiece = {
  type: string
  color: PieceColor
  coordinates: string
}
