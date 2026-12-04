import { BOARD_EVENTS } from 'shared-frontend'

export const CHESS_EVENTS = { ...BOARD_EVENTS, wsPromotion: 'WS:PROMOTION' } as const
