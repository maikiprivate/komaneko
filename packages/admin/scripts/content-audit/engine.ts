/**
 * アプリの CPU 対局の探索（packages/app/lib/cpu/engine）を、点検のために読む橋渡し
 *
 * - 盤と手は探索用の局面（SearchPosition）で持つ
 * - 根のすべての手に正確な点数を出す（margin を大きくする）。点数は「歩 ≒ 90」、手番の側から見た値
 * - 詰みは MATE − 手数。MATE_BOUND 以上なら詰み
 */

import * as evaluateNs from '../../../app/lib/cpu/engine/evaluate'
import * as positionNs from '../../../app/lib/cpu/engine/position'
import * as searchNs from '../../../app/lib/cpu/engine/search'
import * as judgeNs from '../../../app/lib/lesson/moveJudge'
import * as sfenNs from '../../../app/lib/shogi/sfen'
import type { BoardState, Move, PieceType } from '../../../app/lib/shogi/types'
import { unwrap } from '../lesson-autogen/appLogic'

const position = unwrap(positionNs, 'SearchPosition')
const search = unwrap(searchNs, 'Searcher')
const evaluate = unwrap(evaluateNs, 'evaluatePosition')
const sfen = unwrap(sfenNs, 'parseSfen')
const judge = unwrap(judgeNs, 'parseSfenMove')

export type SearchPosition = positionNs.SearchPosition
export const MATE = search.MATE
export const MATE_BOUND = search.MATE_BOUND
export const parseSfen = (s: string): BoardState => sfen.parseSfen(s)

export function toPosition(state: BoardState): SearchPosition {
  return position.SearchPosition.fromBoardState(state)
}

/** moveTree の手（USI）→ 探索の手の数値 */
export function encodeUsi(usi: string): number {
  const m = judge.parseSfenMove(usi)
  if (!m) throw new Error(`手を読めない: ${usi}`)
  const move: Move =
    m.type === 'drop'
      ? { type: 'drop', piece: m.piece as PieceType, to: m.to }
      : {
          type: 'move',
          from: m.from as { row: number; col: number },
          to: m.to,
          // encodeMove は駒の種類を見ない（盤のマスから読む）
          piece: 'fu',
          promote: !!m.promote,
        }
  return position.encodeMove(move)
}

/** 成る・成らないを同じに見る手のかぎ（どの駒を・どこから・どこへ） */
export function moveKey(m: number): string {
  const from = position.moveFrom(m)
  const to = position.moveTo(m)
  return `${from}-${to}`
}

const FILES = '987654321'
const RANKS = 'abcdefghi'
const PIECE_CHAR: Record<number, string> = {
  1: 'P',
  2: 'L',
  3: 'N',
  4: 'S',
  5: 'G',
  6: 'B',
  7: 'R',
}
const sq = (s: number) => `${9 - (s % 9)}${RANKS[Math.floor(s / 9)]}`

/** 探索の手の数値 → USI */
export function toUsi(m: number): string {
  const to = position.moveTo(m)
  if (position.isDrop(m)) return `${PIECE_CHAR[position.dropType(m)]}*${sq(to)}`
  return `${sq(position.moveFrom(m))}${sq(to)}${position.movePromote(m) ? '+' : ''}`
}
void FILES

/** USI → 日本語の読み（例: 7六歩、▲3三金打） */
const KANJI_RANK = '一二三四五六七八九'
const ZEN = '０１２３４５６７８９'
const NAME: Record<number, string> = {
  1: '歩',
  2: '香',
  3: '桂',
  4: '銀',
  5: '金',
  6: '角',
  7: '飛',
  8: '玉',
  9: 'と',
  10: '成香',
  11: '成桂',
  12: '成銀',
  13: '馬',
  14: '龍',
}
export function toJapanese(pos: SearchPosition, m: number): string {
  const to = position.moveTo(m)
  const file = ZEN[9 - (to % 9)]
  const rank = KANJI_RANK[Math.floor(to / 9)]
  if (position.isDrop(m)) return `${file}${rank}${NAME[position.dropType(m)]}打`
  const piece = pos.board[position.moveFrom(m)] & 15
  return `${file}${rank}${NAME[piece] ?? '?'}${position.movePromote(m) ? '成' : ''}`
}

export interface Scored {
  move: number
  score: number
}

/** 根のすべての手の点数（手番の側から見た値。高い順） */
export function scoreAll(pos: SearchPosition, depth: number, maxNodes = 3_000_000): Scored[] {
  const searcher = new search.Searcher(pos)
  const gen = searcher.search({
    maxDepth: depth,
    softTimeMs: 1e9,
    hardTimeMs: 1e9,
    margin: 100_000,
    qsearchDepth: 10,
    maxNodes,
  })
  let r = gen.next()
  while (!r.done) r = gen.next()
  return r.value.rootMoves.map((x) => ({ move: x.move, score: x.score }))
}

/** 手番の側のいちばん良い点（指せる手がなければ、詰み（王手されている）か手詰まり） */
export function bestScore(
  pos: SearchPosition,
  depth: number,
): { score: number; move: number | null } {
  const all = scoreAll(pos, depth)
  if (all.length === 0) return { score: pos.inCheck() ? -MATE : 0, move: null }
  return { score: all[0].score, move: all[0].move }
}

export function staticEval(pos: SearchPosition): number {
  return evaluate.evaluatePosition(pos)
}

/** 駒の価値だけの差（先手 − 後手。盤上は BOARD_VALUE、持ち駒は HAND_VALUE） */
export function material(pos: SearchPosition): number {
  let v = 0
  for (let s = 0; s < 81; s++) {
    const c = pos.board[s]
    if (!c) continue
    const t = c & 15
    if (t === 8) continue
    v += (c & 16 ? -1 : 1) * evaluate.BOARD_VALUE[t]
  }
  for (let t = 1; t <= 7; t++) v += (pos.hands[t] - pos.hands[8 + t]) * evaluate.HAND_VALUE[t]
  return v
}

export function hasKing(pos: SearchPosition, side: 0 | 1): boolean {
  return pos.kingSq[side] >= 0
}

export const isMateScore = (s: number) => Math.abs(s) >= MATE_BOUND
/** 詰みまでの手数（手番の側が詰ませる: 正、詰まされる: 負） */
export const mateIn = (s: number) =>
  s >= MATE_BOUND ? MATE - s : s <= -MATE_BOUND ? -(MATE + s) : 0
