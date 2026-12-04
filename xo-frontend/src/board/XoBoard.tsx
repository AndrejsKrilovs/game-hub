import type { EventBus } from 'shared-frontend'
import { useXoController } from '../game/useXoController'
import { markMetadata, markOf } from './BoardTypes'

export const XoBoard = ({ eventBus }: { eventBus: EventBus }) => {
  const { started, finished, cells, turn, winLine, lastMove, canPlay, play } = useXoController(eventBus)

  if (!started) {
    return null
  }

  const turnMark = markMetadata[markOf(turn)]

  return (
    <div className="xo">
      <div className="xo-status">{finished ? 'Партия завершена' : `Ход: ${turnMark.symbol} ${turnMark.name}`}</div>

      <div className={`xo-board ${finished ? 'finished' : ''}`}>
        {cells.map((mark, index) => {
          const classes = [
            'xo-cell',
            mark ? `mark-${mark.toLowerCase()}` : '',
            winLine.includes(index) ? 'win' : '',
            index === lastMove ? 'last' : '',
          ]
          const clickable = canPlay && mark === null

          return (
            <button
              key={index}
              type="button"
              className={classes.filter(Boolean).join(' ')}
              data-pos={index}
              disabled={!clickable}
              onClick={() => play(index)}
            >
              {mark ? markMetadata[mark].symbol : ''}
            </button>
          )
        })}
      </div>
    </div>
  )
}
