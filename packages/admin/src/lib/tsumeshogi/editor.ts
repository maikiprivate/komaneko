/**
 * 詰将棋の盤面編集の小さな処理（ページから使う。テストしやすいように分ける）
 */

import { boardStateToSfen, parseSfen } from '../shogi/sfen'
import type { BoardState, CapturedPieces, PieceType, Player } from '../shogi/types'

/** 新しい問題のはじめの局面（玉方の玉だけ） */
export const NEW_PROBLEM_SFEN = '4k4/9/9/9/9/9/9/9/9 b -'

/** 将棋の駒の総数（玉を除く。成駒はもとの駒で数える） */
const PIECE_TOTALS: Record<string, number> = {
  hi: 2,
  kaku: 2,
  kin: 4,
  gin: 4,
  kei: 4,
  kyo: 4,
  fu: 18,
}

const UNPROMOTE: Partial<Record<PieceType, PieceType>> = {
  to: 'fu',
  narikyo: 'kyo',
  narikei: 'kei',
  narigin: 'gin',
  uma: 'kaku',
  ryu: 'hi',
}

/** DB に入れる形の SFEN（末尾の手数を外す） */
export function toStoredSfen(state: BoardState): string {
  return boardStateToSfen(state).replace(/ \d+$/, '')
}

/** SFEN の末尾の手数と余分な空白を外す */
export function normalizeSfenText(sfen: string): string {
  const parts = sfen.trim().split(/\s+/)
  if (parts.length >= 4 && /^\d+$/.test(parts[parts.length - 1]!)) parts.pop()
  return parts.join(' ')
}

/** 盤と駒台にある駒の数（玉を除く） */
export function countPieces(state: BoardState): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const row of state.board) {
    for (const p of row) {
      if (!p || p.type === 'ou') continue
      const base = UNPROMOTE[p.type] ?? p.type
      counts[base] = (counts[base] ?? 0) + 1
    }
  }
  for (const hand of [state.capturedPieces.sente, state.capturedPieces.gote]) {
    for (const [type, n] of Object.entries(hand)) counts[type] = (counts[type] ?? 0) + (n ?? 0)
  }
  return counts
}

/** 残りの駒をすべて玉方の持ち駒にする（詰将棋のふつうの決まり） */
export function fillDefenderHand(state: BoardState): BoardState {
  const defender: Player = state.turn === 'sente' ? 'gote' : 'sente'
  const counts = countPieces(state)
  const hand: CapturedPieces = { ...state.capturedPieces[defender] }
  for (const [type, total] of Object.entries(PIECE_TOTALS)) {
    const rest = total - (counts[type] ?? 0)
    if (rest > 0) hand[type as PieceType] = (hand[type as PieceType] ?? 0) + rest
  }
  return { ...state, capturedPieces: { ...state.capturedPieces, [defender]: hand } }
}

/** 持ち駒を1枚足す・減らす */
export function changeHand(
  state: BoardState,
  owner: Player,
  type: PieceType,
  delta: 1 | -1,
): BoardState {
  const hand: CapturedPieces = { ...state.capturedPieces[owner] }
  const next = (hand[type] ?? 0) + delta
  if (next <= 0) delete hand[type]
  else hand[type] = next
  return { ...state, capturedPieces: { ...state.capturedPieces, [owner]: hand } }
}

/** 攻め方（手番）を入れ替える */
export function setAttacker(state: BoardState, attacker: Player): BoardState {
  return { ...state, turn: attacker }
}

/** SFEN を読めるか（読めなければ null） */
export function tryParseSfen(sfen: string): BoardState | null {
  try {
    const state = parseSfen(sfen)
    if (state.board.length !== 9 || state.board.some((r) => r.length !== 9)) return null
    return state
  } catch {
    return null
  }
}
