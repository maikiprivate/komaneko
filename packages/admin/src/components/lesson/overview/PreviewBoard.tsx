/**
 * プレビューの小さな盤（読むだけ）
 *
 * アプリの盤の色合いで、範囲だけを切り出して描く。強調（濃い・淡い）と矢印をのせる。
 * 指す問題では持ち駒の行も出す。
 */

import type { BoardDiagram } from '@komaneko/shared'

import { squareToPosition } from '../../../lib/lesson/lectureStep'
import { buildBoardGrid, rankToKanji } from '../../../lib/lesson/overview'
import { parseSfen } from '../../../lib/shogi/sfen'
import {
  type BoardState,
  type CapturedPieces,
  HAND_PIECE_TYPES,
  type Player,
} from '../../../lib/shogi/types'
import { Piece } from '../../shogi/Piece'
import { boardColors, koma } from './theme'

const LABEL = 12
/** 盤全体の1マス（前の 24px の6割） */
const FULL_CELL = 15
/** 切り出した盤の1マスの上限 */
const MAX_CELL = 24
/** 盤の大きさの目安（長い辺のマス数 × 1マス） */
const TARGET = FULL_CELL * 9

interface PreviewBoardProps {
  sfen: string
  diagram?: BoardDiagram
  perspective?: Player
  showHands?: boolean
  /** 1マスの大きさ（省略で盤の範囲から決める） */
  cellSize?: number
}

function HandRow({
  pieces,
  owner,
  perspective,
  size,
}: {
  pieces: CapturedPieces
  owner: Player
  perspective: Player
  size: number
}) {
  const entries = HAND_PIECE_TYPES.filter((t) => (pieces[t] ?? 0) > 0)
  return (
    <div
      className="flex items-center gap-1 text-[10px] font-bold"
      style={{ color: koma.inkSub, minHeight: size + 2 }}
    >
      <span>{owner === 'sente' ? '☗' : '☖'}持ち駒</span>
      {entries.length === 0 && <span style={{ color: koma.inkFaint }}>なし</span>}
      {entries.map((t) => (
        <span key={t} className="relative inline-flex">
          <Piece type={t} isOpponent={owner !== perspective} size={size} />
          {(pieces[t] ?? 0) > 1 && (
            <span
              className="absolute -right-1 -bottom-1 rounded-full px-[3px] text-[8px] leading-[11px]"
              style={{ background: koma.ink, color: koma.white }}
            >
              {pieces[t]}
            </span>
          )}
        </span>
      ))}
    </div>
  )
}

export function PreviewBoard({
  sfen,
  diagram,
  perspective = 'sente',
  showHands = false,
  cellSize,
}: PreviewBoardProps) {
  let state: BoardState
  try {
    state = parseSfen(sfen)
  } catch {
    return <p className="text-xs text-red-600">盤面を読めません</p>
  }
  const grid = buildBoardGrid(diagram?.range, perspective)
  const longest = Math.max(grid.files.length, grid.ranks.length)
  const cell = cellSize ?? Math.min(MAX_CELL, Math.floor(TARGET / longest))
  const width = cell * grid.files.length
  const height = cell * grid.ranks.length

  // 元の位置 → 表示の位置
  const toDisplay = (pos: { row: number; col: number }) => {
    const c = grid.cells.find((g) => g.pos.row === pos.row && g.pos.col === pos.col)
    return c ? { x: c.displayCol, y: c.displayRow } : null
  }
  const tones = new Map<string, 'strong' | 'soft'>()
  for (const h of diagram?.highlights ?? []) {
    const pos = squareToPosition(h.square)
    if (pos) tones.set(`${pos.row}-${pos.col}`, h.tone)
  }
  const arrows = (diagram?.arrows ?? []).flatMap((a) => {
    const from = squareToPosition(a.from)
    const to = squareToPosition(a.to)
    const f = from && toDisplay(from)
    const t = to && toDisplay(to)
    return f && t ? [{ key: `${a.from}${a.to}`, f, t }] : []
  })
  const opponent: Player = perspective === 'sente' ? 'gote' : 'sente'
  // 持ち駒の行は、どちらかに持ち駒があるときだけ出す
  const handsVisible =
    showHands &&
    [state.capturedPieces.sente, state.capturedPieces.gote].some((hand) =>
      Object.values(hand).some((n) => (n ?? 0) > 0),
    )
  const handSize = Math.max(12, cell - 3)

  return (
    <div className="inline-flex flex-col gap-1 break-inside-avoid">
      {handsVisible && (
        <HandRow
          pieces={state.capturedPieces[opponent]}
          owner={opponent}
          perspective={perspective}
          size={handSize}
        />
      )}
      <div
        className="inline-block rounded-lg p-[3px]"
        style={{ background: boardColors.frame, boxShadow: `0 3px 0 ${boardColors.frameStep}` }}
      >
        <div className="flex" style={{ paddingRight: LABEL }}>
          {grid.files.map((f) => (
            <div
              key={f}
              className="text-center text-[9px] leading-[12px] font-bold"
              style={{ width: cell, color: boardColors.mark }}
            >
              {f}
            </div>
          ))}
        </div>
        <div className="flex">
          <div
            className="relative"
            style={{
              width,
              height,
              background: boardColors.board,
              outline: `1px solid ${boardColors.line}`,
            }}
          >
            {grid.cells.map((c) => {
              const piece = state.board[c.pos.row]?.[c.pos.col]
              const tone = tones.get(`${c.pos.row}-${c.pos.col}`)
              return (
                <div
                  key={`${c.pos.row}-${c.pos.col}`}
                  className="absolute flex items-center justify-center"
                  style={{
                    left: c.displayCol * cell,
                    top: c.displayRow * cell,
                    width: cell,
                    height: cell,
                    background: tone ? boardColors[tone] : undefined,
                    borderRight: `0.5px solid ${boardColors.line}`,
                    borderBottom: `0.5px solid ${boardColors.line}`,
                  }}
                >
                  {piece && (
                    <Piece
                      type={piece.type}
                      isOpponent={piece.owner !== perspective}
                      size={cell - 2}
                    />
                  )}
                </div>
              )
            })}
            {arrows.length > 0 && (
              <svg
                width={width}
                height={height}
                className="absolute left-0 top-0 pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="preview-arrow-head"
                    viewBox="0 0 10 10"
                    refX="6"
                    refY="5"
                    markerWidth="3.4"
                    markerHeight="3.4"
                    orient="auto-start-reverse"
                  >
                    <path d="M0,0 L10,5 L0,10 z" fill={boardColors.arrow} />
                  </marker>
                </defs>
                {arrows.map(({ key, f, t }) => {
                  const x1 = (f.x + 0.5) * cell
                  const y1 = (f.y + 0.5) * cell
                  const x2 = (t.x + 0.5) * cell
                  const y2 = (t.y + 0.5) * cell
                  const len = Math.hypot(x2 - x1, y2 - y1) || 1
                  const s = cell * 0.3
                  return (
                    <line
                      key={key}
                      x1={x1}
                      y1={y1}
                      x2={x2 - ((x2 - x1) / len) * s}
                      y2={y2 - ((y2 - y1) / len) * s}
                      stroke={boardColors.arrow}
                      strokeWidth={Math.max(2, cell * 0.14)}
                      strokeLinecap="round"
                      markerEnd="url(#preview-arrow-head)"
                      opacity={0.92}
                    />
                  )
                })}
              </svg>
            )}
          </div>
          <div className="flex flex-col" style={{ width: LABEL }}>
            {grid.ranks.map((r) => (
              <div
                key={r}
                className="flex items-center justify-center text-[9px] font-bold"
                style={{ height: cell, color: boardColors.mark }}
              >
                {rankToKanji(r)}
              </div>
            ))}
          </div>
        </div>
      </div>
      {handsVisible && (
        <HandRow
          pieces={state.capturedPieces[perspective]}
          owner={perspective}
          perspective={perspective}
          size={handSize}
        />
      )}
    </div>
  )
}
