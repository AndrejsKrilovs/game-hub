import { Game } from './types'

export const GAMES: Game[] = [
  {
    id: 'chess',
    title: 'Шахматы',
    icon: '♔',
    active: true,
    startEndpoint: '/games/chess/start',
    targetUrl: '/chess/',
  },
  {
    id: 'checkers',
    title: 'Шашки',
    icon: '⛀',
    active: true,
    startEndpoint: '/games/checkers/start',
    targetUrl: '/checkers/',
  },
  {
    id: 'xo',
    title: 'Крестики-нолики',
    icon: '✕◯',
    active: true,
    startEndpoint: '/games/xo/start',
    targetUrl: '/xo/',
  },
  { id: 'blackjack', title: 'Blackjack', icon: '🂠', active: false },
]
