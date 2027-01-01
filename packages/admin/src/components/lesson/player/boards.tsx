/**
 * 「駒塾を解いて確かめる」の盤（アプリの components/shogi を DOM で描き直したもの）
 *
 * - PlayBoard: 指す問題の盤（ShogiBoard）。マスの強調はアプリの getCellHighlight で決める
 * - PieceStand: 盤の上下の持ち駒（1行、高さ一定）
 * - DiagramBoard: 説明・クイズの盤の図（BoardDiagram）。位置の計算はアプリの buildDiagramGrid
 */

import type { BoardDiagram as BoardDiagramData } from '@komaneko/shared'
import { useMemo } from 'react'

import { buildDiagramGrid, describeDiagram } from '../../../../../app/lib/lesson/boardDiagram'
import {
  type MoveHighlight,
  getCellHighlight,
  toOriginalCoord,
} from '../../../../../app/lib/shogi/boardCells'
import {
  getFileLabels,
  getRankLabels,
  transformBoardForPerspective,
} from '../../../../../app/lib/shogi/perspective'
import {
  type Board,
  type CapturedPieces,
  HAND_PIECE_TYPES,
  type Perspective,
  type PieceType,
  type Position,
} from '../../../../../app/lib/shogi/types'
import { Piece } from '../../shogi/Piece'
import { Raised, palette, shogiColors } from './ui'

// =============================================================================
// 指す問題の盤
// =============================================================================

/** 星の位置（マスの右下の角。先手視点） */
const STAR_CELLS = [
  { row: 2, col: 2 },
  { row: 2, col: 5 },
  { row: 5, col: 2 },
  { row: 5, col: 5 },
]

interface PlayBoardProps {
  board: Board
  perspective: Perspective
  cellSize: number
  onCellPress?: (row: number, col: number) => void
  selectedPosition?: Position | null
  possibleMoves?: Position[]
  lastMove?: MoveHighlight | null
  hintHighlight?: MoveHighlight | null
}

export function PlayBoard({
  board,
  perspective,
  cellSize,
  onCellPress,
  selectedPosition,
  possibleMoves,
  lastMove,
  hintHighlight,
}: PlayBoardProps) {
  const labelSize = 12
  const shown = transformBoardForPerspective(board, perspective)
  const fileLabels = getFileLabels(perspective)
  const rankLabels = getRankLabels(perspective)
  const highlights = { selectedPosition, possibleMoves, lastMove, hintHighlight }
  const stars =
    perspective === 'sente'
      ? STAR_CELLS
      : STAR_CELLS.map((p) => ({ row: p.row + 1, col: p.col + 1 }))

  return (
    <Raised
      step={5}
      stepColor={shogiColors.frameStep}
      borderRadius={14}
      faceStyle={{ background: shogiColors.frame, padding: '2px 6px 6px' }}
    >
      <div style={{ display: 'flex', height: labelSize }}>
        {fileLabels.map((label) => (
          <span
            key={label}
            style={{
              width: cellSize,
              lineHeight: `${labelSize}px`,
              fontSize: 10,
              fontWeight: 700,
              color: shogiColors.mark,
              textAlign: 'center',
            }}
          >
            {label}
          </span>
        ))}
        <span style={{ width: labelSize }} />
      </div>
      {shown.map((row, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 盤の段の位置そのものがキー
        <div key={r} style={{ display: 'flex' }}>
          {row.map((piece, c) => {
            const h = getCellHighlight(r, c, perspective, highlights)
            const star = stars.some((s) => s.row === r && s.col === c)
            const background = h.possible
              ? shogiColors.movable
              : h.selected
                ? shogiColors.selected
                : h.hint
                  ? palette.orangeMid
                  : h.lastTo
                    ? shogiColors.lastTo
                    : h.lastFrom
                      ? shogiColors.lastFrom
                      : shogiColors.board
            return (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: マスの位置そのものがキー
                key={c}
                type="button"
                data-square={`${9 - toOriginalCoord(r, c, perspective).col}${'abcdefghi'[toOriginalCoord(r, c, perspective).row]}`}
                onClick={() => {
                  const orig = toOriginalCoord(r, c, perspective)
                  onCellPress?.(orig.row, orig.col)
                }}
                style={{
                  position: 'relative',
                  width: cellSize,
                  height: cellSize,
                  background,
                  border: `0.5px solid ${shogiColors.line}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0,
                }}
              >
                {h.possible && !piece && (
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      background: shogiColors.movableDot,
                      opacity: 0.6,
                    }}
                  />
                )}
                {piece && (
                  <Piece
                    type={piece.type}
                    isOpponent={piece.owner !== perspective}
                    size={cellSize - 4}
                  />
                )}
                {star && (
                  <span
                    style={{
                      position: 'absolute',
                      right: -3,
                      bottom: -3,
                      width: 5,
                      height: 5,
                      borderRadius: 2.5,
                      background: shogiColors.mark,
                      zIndex: 10,
                    }}
                  />
                )}
              </button>
            )
          })}
          <span
            style={{
              width: labelSize,
              height: cellSize,
              lineHeight: `${cellSize}px`,
              paddingLeft: 2,
              fontSize: 10,
              fontWeight: 700,
              color: shogiColors.mark,
              textAlign: 'center',
            }}
          >
            {rankLabels[r]}
          </span>
        </div>
      ))}
    </Raised>
  )
}

// =============================================================================
// 持ち駒
// =============================================================================

/** 駒台の高さ（駒 32 ＋ 余白 8。持ち駒がなくても同じ） */
export const PIECE_STAND_HEIGHT = 40

interface PieceStandProps {
  pieces: CapturedPieces
  isOpponent?: boolean
  label: string
  width: number
  onPiecePress?: (pieceType: PieceType) => void
  selectedPiece?: PieceType | null
  hintPiece?: PieceType | null
}

export function PieceStand({
  pieces,
  isOpponent = false,
  label,
  width,
  onPiecePress,
  selectedPiece,
  hintPiece,
}: PieceStandProps) {
  const hasPieces = HAND_PIECE_TYPES.some((t) => (pieces[t] ?? 0) > 0)
  const tappable = !isOpponent && !!onPiecePress
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: isOpponent ? 'row' : 'row-reverse',
        alignItems: 'center',
        height: PIECE_STAND_HEIGHT,
        width,
        padding: '0 4px',
      }}
    >
      <span
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: shogiColors.standText,
          margin: '0 4px',
          whiteSpace: 'pre',
        }}
      >
        {label}の持ち駒{hasPieces ? '' : '  なし'}
      </span>
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: isOpponent ? 'row-reverse' : 'row',
          alignItems: 'center',
          overflowX: 'auto',
          paddingRight: 4,
          alignSelf: 'stretch',
        }}
      >
        {HAND_PIECE_TYPES.map((type) => {
          const count = pieces[type] ?? 0
          if (count === 0) return null
          const selected = selectedPiece === type
          const hint = hintPiece === type
          return (
            <button
              key={type}
              type="button"
              data-hand={type}
              disabled={!tappable}
              onClick={() => tappable && onPiecePress?.(type)}
              style={{
                position: 'relative',
                margin: '0 1px',
                borderRadius: 4,
                padding: 2,
                background: selected ? shogiColors.selected : hint ? palette.orangeMid : undefined,
                cursor: tappable ? 'pointer' : 'default',
              }}
            >
              <Piece type={type} isOpponent={isOpponent} size={32} />
              {count > 1 && (
                <span
                  style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -5,
                    fontSize: 11,
                    fontWeight: 900,
                    lineHeight: '14px',
                    color: shogiColors.countBadgeText,
                    background: shogiColors.countBadge,
                    borderRadius: 7,
                    minWidth: 14,
                    textAlign: 'center',
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// =============================================================================
// 説明・クイズの盤の図
// =============================================================================

const TONE_COLORS = { strong: palette.orangeMid, soft: palette.orangeSoft } as const
const DIAGRAM_PADDING = 5
const DIAGRAM_LABEL = 18
const DIAGRAM_STEP = 4

interface DiagramBoardProps {
  diagram: BoardDiagramData
  maxWidth: number
  maxHeight?: number
  maxCell?: number
}

export function DiagramBoard({ diagram, maxWidth, maxHeight, maxCell = 64 }: DiagramBoardProps) {
  const grid = useMemo(() => buildDiagramGrid(diagram), [diagram])
  const chromeX = DIAGRAM_PADDING * 2 + DIAGRAM_LABEL
  const chromeY = DIAGRAM_PADDING * 2 + DIAGRAM_LABEL + DIAGRAM_STEP
  const byWidth = (maxWidth - chromeX) / grid.cols
  const byHeight =
    maxHeight !== undefined ? (maxHeight - chromeY) / grid.rows : Number.POSITIVE_INFINITY
  const cell = Math.max(16, Math.floor(Math.min(byWidth, byHeight, maxCell)))
  const boardWidth = cell * grid.cols
  const boardHeight = cell * grid.rows
  const arrowWidth = Math.max(3, cell * 0.12)
  const headLength = Math.max(10, cell * 0.34)
  const headHalf = headLength * 0.6
  const labelStyle = {
    fontSize: 11,
    fontWeight: 700,
    color: shogiColors.mark,
    textAlign: 'center' as const,
  }

  return (
    <div role="img" aria-label={describeDiagram(grid)}>
      <Raised
        step={DIAGRAM_STEP}
        stepColor={shogiColors.frameStep}
        borderRadius={12}
        faceStyle={{
          background: shogiColors.frame,
          padding: `0 ${DIAGRAM_PADDING}px ${DIAGRAM_PADDING}px`,
        }}
      >
        <div style={{ display: 'flex', height: DIAGRAM_LABEL }}>
          {grid.fileLabels.map((label) => (
            <span
              key={label}
              style={{ ...labelStyle, width: cell, lineHeight: `${DIAGRAM_LABEL}px` }}
            >
              {label}
            </span>
          ))}
          <span style={{ width: DIAGRAM_LABEL }} />
        </div>
        <div style={{ display: 'flex' }}>
          <div style={{ position: 'relative', width: boardWidth, height: boardHeight }}>
            {grid.cells.map((row) => (
              <div key={row[0]?.square} style={{ display: 'flex' }}>
                {row.map((c) => (
                  <div
                    key={c.square}
                    style={{
                      width: cell,
                      height: cell,
                      background: c.tone ? TONE_COLORS[c.tone] : shogiColors.board,
                      border: `0.5px solid ${shogiColors.line}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {c.piece && (
                      <Piece
                        type={c.piece.type}
                        isOpponent={c.piece.owner === 'gote'}
                        size={Math.round(cell * 0.86)}
                      />
                    )}
                  </div>
                ))}
              </div>
            ))}
            {grid.arrows.length > 0 && (
              <svg
                width={boardWidth}
                height={boardHeight}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
                aria-hidden="true"
              >
                {grid.arrows.map((arrow) => {
                  const x1 = (arrow.from.col + 0.5) * cell
                  const y1 = (arrow.from.row + 0.5) * cell
                  const x2 = (arrow.to.col + 0.5) * cell
                  const y2 = (arrow.to.row + 0.5) * cell
                  const length = Math.hypot(x2 - x1, y2 - y1) || 1
                  const ux = (x2 - x1) / length
                  const uy = (y2 - y1) / length
                  const tipX = x2 - ux * cell * 0.12
                  const tipY = y2 - uy * cell * 0.12
                  const baseX = tipX - ux * headLength
                  const baseY = tipY - uy * headLength
                  const head = [
                    `${tipX},${tipY}`,
                    `${baseX - uy * headHalf},${baseY + ux * headHalf}`,
                    `${baseX + uy * headHalf},${baseY - ux * headHalf}`,
                  ].join(' ')
                  return (
                    <g key={`${x1}-${y1}-${x2}-${y2}`} opacity={0.9}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={baseX}
                        y2={baseY}
                        stroke={palette.orange}
                        strokeWidth={arrowWidth}
                        strokeLinecap="round"
                      />
                      <polygon points={head} fill={palette.orange} />
                    </g>
                  )
                })}
              </svg>
            )}
          </div>
          <div>
            {grid.rankLabels.map((label) => (
              <span
                key={label}
                style={{
                  ...labelStyle,
                  display: 'block',
                  width: DIAGRAM_LABEL,
                  height: cell,
                  lineHeight: `${cell}px`,
                }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </Raised>
    </div>
  )
}
