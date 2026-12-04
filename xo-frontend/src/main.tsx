import { bootstrapGame } from 'shared-frontend'

import './xo.css'
import { formatXoMove } from './game/XoHistoryWriter'
import { XoBoard } from './board/XoBoard'

bootstrapGame('xo', {
  historyFormatter: formatXoMove,
  colorLabels: { title: 'Выберите знак', white: 'X', black: 'O' },
  renderGame: ({ eventBus }) => <XoBoard eventBus={eventBus} />,
})
