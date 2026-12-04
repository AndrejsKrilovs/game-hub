import { useCallback, useEffect, useState } from 'react'
import { merge, tap } from 'rxjs'
import { APP_EVENTS, BOARD_EVENTS, sendWsCommand, type EventBus, type PieceColor } from 'shared-frontend'

import { BOARD_SIZE, markMetadata, markOf, type Mark, type XoBoardState, type XoGameState } from '../board/BoardTypes'

interface WsStatePayload {
  cells: (Mark | null)[]
  turn: PieceColor
  state: XoGameState
  winner?: PieceColor
  line?: number[]
}

interface WsMovePayload {
  move: { cell: number; color: PieceColor }
}

interface StartGamePayload {
  color?: PieceColor
}

interface WsPlayerColorPayload {
  color: PieceColor
}

const CELL_COUNT = BOARD_SIZE * BOARD_SIZE

const createInitialState = (): XoBoardState => ({
  started: false,
  finished: false,
  cells: Array<Mark | null>(CELL_COUNT).fill(null),
  turn: 'WHITE',
  winLine: [],
  lastMove: null,
})

export interface XoController extends XoBoardState {
  canPlay: boolean
  play: (cell: number) => void
}

export const useXoController = (eventBus: EventBus): XoController => {
  const [board, setBoard] = useState<XoBoardState>(createInitialState)
  const [playerColor, setPlayerColor] = useState<PieceColor | null>(null)

  useEffect(() => {
    const resetState = (color: PieceColor | null, started: boolean): void => {
      setPlayerColor(color)
      setBoard({ ...createInitialState(), started })
    }

    const finishGame = (message: string, type: 'info' | 'success' = 'info', withConfetti = false): void => {
      eventBus.emit(APP_EVENTS.gameEnded, { message })
      eventBus.emit(APP_EVENTS.toast, { message, type })

      if (withConfetti) {
        eventBus.emit(APP_EVENTS.confetti)
      }
    }

    const handleState = ({ cells, turn, state, winner, line }: WsStatePayload): void => {
      // MOVE приходит раньше STATE, поэтому последний ход сохраняется из прежнего состояния
      setBoard((prev) => ({
        started: true,
        finished: state !== 'NORMAL',
        cells,
        turn,
        winLine: line ?? [],
        lastMove: prev.lastMove,
      }))

      if (state === 'WIN' && winner) {
        const { name } = markMetadata[markOf(winner)]
        finishGame(`Партия завершилась победой: ${name.toLowerCase()}!`, 'success', true)
      } else if (state === 'DRAW') {
        finishGame('Ничья!')
      }
    }

    const subscription = merge(
      eventBus.observe<StartGamePayload | undefined>(APP_EVENTS.startGame).pipe(
        // Игра с ботом: цвет игрока известен сразу, PLAYER_COLOR сервер не присылает
        tap((payload) => resetState(payload?.color ?? null, true)),
      ),

      eventBus.observe(APP_EVENTS.invite).pipe(tap(() => resetState(null, false))),

      eventBus
        .observe<WsPlayerColorPayload>(BOARD_EVENTS.wsPlayerColor)
        .pipe(tap(({ color }) => setPlayerColor(color))),

      eventBus.observe<WsStatePayload>(APP_EVENTS.wsState).pipe(tap(handleState)),

      eventBus.observe<WsMovePayload>(BOARD_EVENTS.wsMove).pipe(
        tap(({ move }) => {
          setBoard((prev) => ({ ...prev, lastMove: move.cell }))
          eventBus.emit(APP_EVENTS.addHistory, move)
        }),
      ),

      eventBus.observe(APP_EVENTS.wsGameEnded).pipe(tap(() => setBoard((prev) => ({ ...prev, finished: true })))),

      eventBus.observe(APP_EVENTS.gameExit).pipe(tap(() => resetState(null, false))),
    ).subscribe()

    return () => subscription.unsubscribe()
  }, [eventBus])

  const canPlay = board.started && !board.finished && playerColor !== null && board.turn === playerColor

  const play = useCallback(
    (cell: number): void => {
      if (!canPlay || board.cells[cell] !== null) {
        return
      }

      sendWsCommand(eventBus, 'MAKE_MOVE', { cell })
    },
    [board.cells, canPlay, eventBus],
  )

  return { ...board, canPlay, play }
}
