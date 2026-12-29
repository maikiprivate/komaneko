/**
 * 第2章「王手と詰み」の座学で使う盤の図の部品（komaRulesDiagram.ts に足りないもの）
 *
 * 光らせるマス（玉の逃げられるマス・合駒を打てるマス）は lib/shogi の合法手で計算する。手で書かない。
 * テスト（outeTsumi.test.ts）が、アプリ側のルールで確かめ直す。
 */

import type { BoardDiagram, DiagramRange } from '@komaneko/shared'
import type { CapturedPieces, PieceType } from '../../../src/lib/shogi/types'
import { buildState, legalMoves } from '../board'
import {
  type DiagramPiece,
  marksDiagram,
  sfenOf,
  squareLabel,
  toPos,
  toSquare,
} from './komaRulesDiagram'

/** 棋譜に書く駒の名前（飛車は「飛」） */
export const KIFU_NAME: Partial<Record<PieceType, string>> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛',
  ou: '玉',
}

/** 駒 type が square へ動く手の棋譜（"7f" と歩 → "７六歩"） */
export function kifuLabel(type: PieceType, to: string): string {
  const name = KIFU_NAME[type]
  if (!name) throw new Error(`棋譜の名前がない駒: ${type}`)
  return `${squareLabel(to)}${name}`
}

/** SFEN の駒打ち（"G*5b"） */
export function dropMove(piece: PieceType, to: string): string {
  const ch: Partial<Record<PieceType, string>> = {
    fu: 'P',
    kyo: 'L',
    kei: 'N',
    gin: 'S',
    kin: 'G',
    kaku: 'B',
    hi: 'R',
  }
  return `${ch[piece]}*${to}`
}

function stateOf(pieces: DiagramPiece[], hand: CapturedPieces) {
  return buildState(
    pieces.map((p) => ({ type: p.type, owner: p.owner, pos: toPos(p.square) })),
    hand,
  )
}

/** 自分の玉（from）が逃げられるマスを淡く、玉を濃く光らせた図 */
export function escapesDiagram(
  pieces: DiagramPiece[],
  from: string,
  diagramRange?: DiagramRange,
): BoardDiagram {
  const p = toPos(from)
  const soft = legalMoves(stateOf(pieces, {}), 'sente')
    .filter((m) => m.move.type === 'move' && m.move.from.row === p.row && m.move.from.col === p.col)
    .map((m) => toSquare(m.move.to))
  return marksDiagram(sfenOf(pieces), { strong: [from], soft: [...new Set(soft)] }, diagramRange)
}

/** 持ち駒 piece を打てるマス（王手のときは、王手を防げるマス）を淡く光らせた図 */
export function dropsDiagram(
  pieces: DiagramPiece[],
  hand: CapturedPieces,
  piece: PieceType,
  strong: string[] = [],
  diagramRange?: DiagramRange,
): BoardDiagram {
  const soft = legalMoves(stateOf(pieces, hand), 'sente')
    .filter((m) => m.move.type === 'drop' && m.move.piece === piece)
    .map((m) => toSquare(m.move.to))
  return marksDiagram(sfenOf(pieces, hand), { strong, soft }, diagramRange)
}

/** 盤と、手の矢印（from → to）。to を濃く光らせる */
export function arrowDiagram(
  sfen: string,
  from: string,
  to: string,
  diagramRange?: DiagramRange,
): BoardDiagram {
  return {
    sfen,
    ...(diagramRange && { range: diagramRange }),
    highlights: [{ square: to, tone: 'strong' }],
    arrows: [{ from, to }],
  }
}
