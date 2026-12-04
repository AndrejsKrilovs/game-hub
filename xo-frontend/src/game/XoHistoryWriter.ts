import type { PieceColor } from 'shared-frontend'
import { BOARD_SIZE, markMetadata, markOf } from '../board/BoardTypes'

export interface XoHistoryPayload {
  text?: string
  color?: PieceColor
  cell?: number
}

export const formatXoMove = (payload: XoHistoryPayload | any): string => {
  if (!payload) {
    return ''
  }
  if (typeof payload.text === 'string' && payload.text.trim()) {
    return payload.text
  }
  if (!payload.color || typeof payload.cell !== 'number') {
    return ''
  }

  const row = Math.floor(payload.cell / BOARD_SIZE) + 1
  const column = (payload.cell % BOARD_SIZE) + 1
  const { name } = markMetadata[markOf(payload.color as PieceColor)]
  return `${name}: ряд ${row}, столбец ${column}`
}
