import type { PieceColor } from 'shared-frontend'

export type PieceName = 'Man' | 'King'

export type PieceType = {
  type: PieceName
  color: PieceColor
  coordinates: string
  captured?: boolean
}

export const pieceMetadata = {
  Man: { name: 'шашка' },
  King: { name: 'дамка' },
} as const
