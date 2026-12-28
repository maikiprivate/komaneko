/**
 * 座学の「盤の図」を描くための計算（描くのは components/shogi/BoardDiagram.tsx）
 *
 * 盤の一部（範囲）だけを切り出し、マスの強調と矢印を、切り出した中の位置で返す。
 * 図はいつも先手から見た向き（左が9筋、上が一段目）。
 */

import {
  type BoardDiagram,
  type DiagramHighlightTone,
  parseDiagramSquare,
  resolveDiagramRange,
  toDiagramSquare,
} from '@komaneko/shared'

import { parseSfen } from '../shogi/sfen'
import type { Piece } from '../shogi/types'

const RANK_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

export interface DiagramCell {
  /** SFEN のマス（例: "7h"） */
  square: string
  piece: Piece | null
  tone: DiagramHighlightTone | null
}

export interface DiagramArrowLayout {
  /** 切り出した中のマスの位置（左上が 0, 0。マスの中心は +0.5） */
  from: { col: number; row: number }
  to: { col: number; row: number }
}

export interface DiagramGrid {
  cols: number
  rows: number
  /** 上に出す筋の数字（左から） */
  fileLabels: string[]
  /** 右に出す段の漢数字（上から） */
  rankLabels: string[]
  /** 上の段から順に */
  cells: DiagramCell[][]
  arrows: DiagramArrowLayout[]
}

export function buildDiagramGrid(diagram: BoardDiagram): DiagramGrid {
  const range = resolveDiagramRange(diagram.range)
  const { board } = parseSfen(diagram.sfen)
  const tones = new Map((diagram.highlights ?? []).map((h) => [h.square, h.tone]))

  // 筋は左が大きい（9 → 1）、段は上が小さい（1 → 9）
  const files: number[] = []
  for (let f = range.fileMax; f >= range.fileMin; f--) files.push(f)
  const ranks: number[] = []
  for (let r = range.rankMin; r <= range.rankMax; r++) ranks.push(r)

  const cells = ranks.map((rank) =>
    files.map((file): DiagramCell => {
      const square = toDiagramSquare(file, rank)
      return {
        square,
        piece: board[rank - 1]?.[9 - file] ?? null,
        tone: tones.get(square) ?? null,
      }
    }),
  )

  const toLocal = (square: string) => {
    const pos = parseDiagramSquare(square)
    if (!pos) return null
    const col = range.fileMax - pos.file
    const row = pos.rank - range.rankMin
    if (col < 0 || col >= files.length || row < 0 || row >= ranks.length) return null
    return { col, row }
  }

  const arrows = (diagram.arrows ?? []).flatMap((arrow) => {
    const from = toLocal(arrow.from)
    const to = toLocal(arrow.to)
    return from && to ? [{ from, to }] : []
  })

  return {
    cols: files.length,
    rows: ranks.length,
    fileLabels: files.map(String),
    rankLabels: ranks.map((r) => RANK_KANJI[r - 1] ?? String(r)),
    cells,
    arrows,
  }
}

/** 読み上げ用の説明（「筋5〜1・段六〜九の図」） */
export function describeDiagram(grid: DiagramGrid): string {
  const first = (list: string[]) => list[0] ?? ''
  const last = (list: string[]) => list[list.length - 1] ?? ''
  const pieces = grid.cells.flat().filter((c) => c.piece).length
  return `盤の図（${first(grid.fileLabels)}〜${last(grid.fileLabels)}筋、${first(grid.rankLabels)}〜${last(grid.rankLabels)}段、駒${pieces}枚）`
}
