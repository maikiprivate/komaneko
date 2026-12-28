/**
 * 将棋盤コンポーネント（Web版）
 */

import {
  getFileLabels,
  getRankLabels,
  transformBoardForPerspective,
} from '../../lib/shogi/perspective'
import type { Board, Perspective, Position } from '../../lib/shogi/types'
import { Piece } from './Piece'

/** 将棋盤の木目色 */
const BOARD_COLORS = {
  background: '#E8C98E',
  border: '#CD853F',
  cellBorder: '#A0826D',
  star: '#5D4037',
  label: '#8B7355',
  selected: '#FFD54F',
  possible: '#A5D6A7',
  lastMoveFrom: '#FFE4B5',
  lastMoveTo: '#FFDAB9',
  hint: '#FF9800',
} as const

/** 座学の盤の図の強調の色（アプリの orangeMid / orangeSoft と同じ） */
const DIAGRAM_COLORS = {
  strong: '#F6B27E',
  soft: '#FFE7D1',
  arrow: '#E8691E',
  arrowPending: '#B4520F',
  outside: 'rgba(71, 85, 105, 0.35)',
} as const

/**
 * 座学の盤の図の重ね描き（元の盤面座標）
 *
 * - range: 表示する範囲（外のマスを暗くする）。省略で盤全体
 * - highlights: 強調するマス
 * - arrows: 矢印
 * - pendingArrowFrom: 矢印の始まりとして選んだマス
 */
export interface DiagramOverlay {
  range?: { fileMin: number; fileMax: number; rankMin: number; rankMax: number }
  highlights: { pos: Position; tone: 'strong' | 'soft' }[]
  arrows: { from: Position; to: Position }[]
  pendingArrowFrom?: Position | null
}

/** 最後に指された手（ハイライト用） */
interface LastMoveHighlight {
  from?: Position
  to: Position
}

/** ヒントのハイライト情報 */
interface HintHighlight {
  from?: Position
  to: Position
}

interface ShogiBoardProps {
  board: Board
  perspective: Perspective
  cellSize?: number
  /** セルタップ時のコールバック（row, colは元の盤面座標） */
  onCellClick?: (row: number, col: number) => void
  /** 選択中のマス（元の盤面座標） */
  selectedPosition?: Position | null
  /** 移動可能なマス一覧（元の盤面座標） */
  possibleMoves?: Position[]
  /** 最後に指された手（ハイライト用） */
  lastMove?: LastMoveHighlight | null
  /** ヒントのハイライト */
  hintHighlight?: HintHighlight | null
  /** 座学の盤の図の重ね描き（先手視点のときだけ） */
  diagramOverlay?: DiagramOverlay | null
}

// 星の位置（罫線の交点）
const STAR_POSITIONS_SENTE = [
  { row: 2, col: 2 },
  { row: 2, col: 5 },
  { row: 5, col: 2 },
  { row: 5, col: 5 },
]

const STAR_POSITIONS_GOTE = [
  { row: 3, col: 3 },
  { row: 3, col: 6 },
  { row: 6, col: 3 },
  { row: 6, col: 6 },
]

function hasStarAtBottomRight(row: number, col: number, perspective: Perspective): boolean {
  const positions = perspective === 'sente' ? STAR_POSITIONS_SENTE : STAR_POSITIONS_GOTE
  return positions.some((pos) => pos.row === row && pos.col === col)
}

export function ShogiBoard({
  board,
  perspective,
  cellSize = 40,
  onCellClick,
  selectedPosition,
  possibleMoves = [],
  lastMove,
  hintHighlight,
  diagramOverlay,
}: ShogiBoardProps) {
  const labelSize = 16
  const transformedBoard = transformBoardForPerspective(board, perspective)
  const fileLabels = getFileLabels(perspective)
  const rankLabels = getRankLabels(perspective)

  // 表示座標から元の盤面座標に変換
  const toOriginalCoord = (
    displayRow: number,
    displayCol: number,
  ): { row: number; col: number } => {
    if (perspective === 'gote') {
      return { row: 8 - displayRow, col: 8 - displayCol }
    }
    return { row: displayRow, col: displayCol }
  }

  // 元の盤面座標が選択中かどうか
  const isSelected = (displayRow: number, displayCol: number): boolean => {
    if (!selectedPosition) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === selectedPosition.row && orig.col === selectedPosition.col
  }

  // 元の盤面座標が移動可能かどうか
  const isPossibleMove = (displayRow: number, displayCol: number): boolean => {
    const orig = toOriginalCoord(displayRow, displayCol)
    return possibleMoves.some((p) => p.row === orig.row && p.col === orig.col)
  }

  // 最後に指された手のハイライト
  const isLastMoveFrom = (displayRow: number, displayCol: number): boolean => {
    if (!lastMove?.from) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === lastMove.from.row && orig.col === lastMove.from.col
  }

  const isLastMoveTo = (displayRow: number, displayCol: number): boolean => {
    if (!lastMove) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === lastMove.to.row && orig.col === lastMove.to.col
  }

  // ヒントのハイライト
  const isHint = (displayRow: number, displayCol: number): boolean => {
    if (!hintHighlight?.from) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === hintHighlight.from.row && orig.col === hintHighlight.from.col
  }

  const handleCellClick = (displayRow: number, displayCol: number) => {
    if (!onCellClick) return
    const orig = toOriginalCoord(displayRow, displayCol)
    onCellClick(orig.row, orig.col)
  }

  // 座学の盤の図（先手視点で使う。表示座標 = 元の座標）
  const overlay = perspective === 'sente' ? diagramOverlay : null
  const diagramTone = (row: number, col: number) =>
    overlay?.highlights.find((h) => h.pos.row === row && h.pos.col === col)?.tone
  const isOutsideRange = (row: number, col: number): boolean => {
    const r = overlay?.range
    if (!r) return false
    const file = 9 - col
    const rank = row + 1
    return file < r.fileMin || file > r.fileMax || rank < r.rankMin || rank > r.rankMax
  }
  const isPendingArrow = (row: number, col: number) =>
    overlay?.pendingArrowFrom?.row === row && overlay.pendingArrowFrom.col === col

  const getCellBackground = (rowIndex: number, colIndex: number): string | undefined => {
    if (isPendingArrow(rowIndex, colIndex)) return BOARD_COLORS.selected
    const tone = diagramTone(rowIndex, colIndex)
    if (tone) return DIAGRAM_COLORS[tone]
    if (isSelected(rowIndex, colIndex)) return BOARD_COLORS.selected
    if (isPossibleMove(rowIndex, colIndex)) return BOARD_COLORS.possible
    if (isHint(rowIndex, colIndex)) return BOARD_COLORS.hint
    if (isLastMoveTo(rowIndex, colIndex)) return BOARD_COLORS.lastMoveTo
    if (isLastMoveFrom(rowIndex, colIndex)) return BOARD_COLORS.lastMoveFrom
    return undefined
  }

  return (
    <div
      style={{
        backgroundColor: BOARD_COLORS.background,
        padding: 4,
        borderWidth: 2,
        borderStyle: 'solid',
        borderColor: BOARD_COLORS.border,
        borderRadius: 4,
        display: 'inline-block',
      }}
    >
      {/* 筋の番号（上部） */}
      <div style={{ display: 'flex', marginLeft: 0 }}>
        {fileLabels.map((label, index) => (
          <div
            key={index}
            style={{
              width: cellSize,
              height: labelSize,
              fontSize: 12,
              color: BOARD_COLORS.label,
              textAlign: 'center',
              lineHeight: `${labelSize}px`,
            }}
          >
            {label}
          </div>
        ))}
        <div style={{ width: labelSize }} />
      </div>

      {/* 盤面 + 段の番号 */}
      <div style={{ position: 'relative' }}>
        {transformedBoard.map((row, rowIndex) => (
          <div key={rowIndex} style={{ display: 'flex' }}>
            {row.map((piece, colIndex) => (
              <div
                key={`${rowIndex}-${colIndex}`}
                onClick={() => handleCellClick(rowIndex, colIndex)}
                style={{
                  width: cellSize,
                  height: cellSize,
                  borderWidth: 0.5,
                  borderStyle: 'solid',
                  borderColor: BOARD_COLORS.cellBorder,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: onCellClick ? 'pointer' : 'default',
                  position: 'relative',
                  backgroundColor: getCellBackground(rowIndex, colIndex),
                }}
              >
                {piece && (
                  <Piece
                    type={piece.type}
                    isOpponent={piece.owner !== perspective}
                    size={cellSize - 4}
                  />
                )}
                {isOutsideRange(rowIndex, colIndex) && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: DIAGRAM_COLORS.outside,
                      pointerEvents: 'none',
                    }}
                  />
                )}
                {hasStarAtBottomRight(rowIndex, colIndex, perspective) && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: -2,
                      right: -2,
                      width: 4,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: BOARD_COLORS.star,
                      zIndex: 10,
                    }}
                  />
                )}
              </div>
            ))}
            {/* 段の番号（右側） */}
            <div
              style={{
                width: labelSize,
                height: cellSize,
                fontSize: 12,
                color: BOARD_COLORS.label,
                textAlign: 'center',
                lineHeight: `${cellSize}px`,
                paddingLeft: 4,
              }}
            >
              {rankLabels[rowIndex]}
            </div>
          </div>
        ))}
        {overlay && overlay.arrows.length > 0 && (
          <svg
            width={cellSize * 9}
            height={cellSize * 9}
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="diagram-arrow-head"
                viewBox="0 0 10 10"
                refX="6"
                refY="5"
                markerWidth="3.2"
                markerHeight="3.2"
                orient="auto-start-reverse"
              >
                <path d="M0,0 L10,5 L0,10 z" fill={DIAGRAM_COLORS.arrow} />
              </marker>
            </defs>
            {overlay.arrows.map((a) => {
              const x1 = (a.from.col + 0.5) * cellSize
              const y1 = (a.from.row + 0.5) * cellSize
              const x2 = (a.to.col + 0.5) * cellSize
              const y2 = (a.to.row + 0.5) * cellSize
              const len = Math.hypot(x2 - x1, y2 - y1) || 1
              const shorten = cellSize * 0.3
              return (
                <line
                  key={`${a.from.row}-${a.from.col}-${a.to.row}-${a.to.col}`}
                  x1={x1}
                  y1={y1}
                  x2={x2 - ((x2 - x1) / len) * shorten}
                  y2={y2 - ((y2 - y1) / len) * shorten}
                  stroke={DIAGRAM_COLORS.arrow}
                  strokeWidth={cellSize * 0.12}
                  strokeLinecap="round"
                  markerEnd="url(#diagram-arrow-head)"
                  opacity={0.9}
                />
              )
            })}
          </svg>
        )}
      </div>
    </div>
  )
}
