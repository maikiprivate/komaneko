/**
 * レッスン正解のシートに出す「ワンポイント」の 3x3 の図
 *
 * 駒を空の盤の真ん中に置き、まわり8マスのうち動けるマスと行けないマスを示す。
 * 1マスより遠くへ動ける駒（桂・香・飛・角・龍・馬）は 3x3 では正しく表せないので図を出さない。
 * 図はいつも自分（先手）から見た向き。
 */

import { getPossibleMoves } from '../shogi/moveGenerator'
import { createEmptyBoard } from '../shogi/sfen'
import type { PieceType } from '../shogi/types'

export type OnePointCell = 'piece' | 'movable' | 'blocked'

export interface OnePointDiagram {
  /** 真ん中のマスに書く1文字 */
  label: string
  /** 上の段から順に3x3 */
  cells: OnePointCell[][]
}

const LABELS: Record<PieceType, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛',
  ou: '王',
  to: 'と',
  narikyo: '杏',
  narikei: '圭',
  narigin: '全',
  uma: '馬',
  ryu: '龍',
}

const CENTER = 4

export function buildOnePointDiagram(pieceType: PieceType): OnePointDiagram | null {
  const moves = getPossibleMoves(
    createEmptyBoard(),
    { row: CENTER, col: CENTER },
    { type: pieceType, owner: 'sente' },
  )
  if (moves.some((m) => Math.abs(m.row - CENTER) > 1 || Math.abs(m.col - CENTER) > 1)) {
    return null
  }

  const cells = [-1, 0, 1].map((dr) =>
    [-1, 0, 1].map((dc): OnePointCell => {
      if (dr === 0 && dc === 0) return 'piece'
      return moves.some((m) => m.row === CENTER + dr && m.col === CENTER + dc)
        ? 'movable'
        : 'blocked'
    }),
  )
  return { label: LABELS[pieceType], cells }
}
