/** События доски, одинаковые для всех игр. */
export const BOARD_EVENTS = {
  cellClick: 'CELL_CLICK',
  clearHighlights: 'CLEAR_HIGHLIGHTS',
  highlightMoves: 'HIGHLIGHT_MOVES',
  updateBoard: 'UPDATE_BOARD',
  wsMove: 'WS:MOVE',
  wsMoves: 'WS:MOVES',
  wsPlayerColor: 'WS:PLAYER_COLOR',
} as const
