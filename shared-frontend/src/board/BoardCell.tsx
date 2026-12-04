import React, { type ReactNode } from 'react'

interface BoardCellProps {
  coord: string
  isLight: boolean
  isHighlighted: boolean
  file: string
  rank: number
  showFileCoord: boolean
  showRankCoord: boolean
  children?: ReactNode
  onClick: (coord: string) => void
}

export const BoardCell = React.memo(
  ({ coord, isLight, isHighlighted, file, rank, showFileCoord, showRankCoord, children, onClick }: BoardCellProps) => (
    <div
      className={`cell ${isLight ? 'light' : 'dark'} ${isHighlighted ? 'highlight' : ''}`}
      data-pos={coord}
      onClick={() => onClick(coord)}
    >
      {showFileCoord && <span className="coord bottom">{file}</span>}
      {showRankCoord && <span className="coord left">{rank}</span>}
      {children}
    </div>
  ),
)
