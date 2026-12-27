/**
 * 手筋の判定に使う「浅い読み」（駒の損得だけを見る）
 *
 * 1手目（先手）→ 相手の応手（全部）→ 先手が駒を取る手 → 相手が取り返す手
 * までを読み、駒の損得（駒の価値の合計の差）で評価する。
 *
 * - 2手目は相手のすべての合法手を調べる（＝「相手の1手でどちらも守れない」を確かめる）
 * - 3手目・4手目は駒を取る手だけを調べる（取らないなら、そこで止めてよい）
 *
 * 将棋のルール（合法手・王手）は lib/shogi の getAllLegalMoves に任せる。
 */

import { applyMove, unpromote } from '../../src/lib/shogi/moveGenerator'
import { getAllLegalMoves, hasAnyLegalMove } from '../../src/lib/shogi/rules'
import type { BoardState, Move, PieceType, Player } from '../../src/lib/shogi/types'
import { moveToSfen } from './board'

/** 駒の価値（app/lib/shogi/pieceValue.ts と同じ値。玉は取られないので 0） */
export const PIECE_VALUES: Record<PieceType, number> = {
  fu: 1,
  kyo: 3,
  kei: 4,
  gin: 5,
  kin: 6,
  kaku: 8,
  hi: 10,
  ou: 0,
  to: 7,
  narikyo: 6,
  narikei: 6,
  narigin: 6,
  uma: 10,
  ryu: 12,
}

/** 駒の損得（先手から見て。盤上の駒＋持ち駒） */
export function material(state: BoardState): number {
  let total = 0
  for (const row of state.board) {
    for (const p of row) {
      if (p) total += (p.owner === 'sente' ? 1 : -1) * PIECE_VALUES[p.type]
    }
  }
  for (const [owner, sign] of [
    ['sente', 1],
    ['gote', -1],
  ] as const) {
    for (const [t, n] of Object.entries(state.capturedPieces[owner])) {
      total += sign * PIECE_VALUES[unpromote(t as PieceType)] * (n ?? 0)
    }
  }
  return total
}

function withTurn(state: BoardState, turn: Player): BoardState {
  return { ...state, turn }
}

/** 駒を取る手だけ（打つ手は駒を取らないので、持ち駒を空にして生成を軽くする） */
export function captureMoves(state: BoardState, player: Player): Move[] {
  const noHand: BoardState = {
    ...state,
    capturedPieces: { ...state.capturedPieces, [player]: {} },
    turn: player,
  }
  return getAllLegalMoves(noHand, player).filter(
    (m) => m.type === 'move' && state.board[m.to.row][m.to.col] !== null,
  )
}

/**
 * 先手番で「取る手 → 相手が取り返す手」を読んだ評価（先手から見た駒の損得）
 * 取らない（ここで止める）こともできる。
 */
export function senteCaptureValue(state: BoardState): number {
  let best = material(state)
  for (const c of captureMoves(state, 'sente')) {
    const after = applyMove(withTurn(state, 'sente'), c)
    let worst = material(after)
    for (const r of captureMoves(after, 'gote')) {
      worst = Math.min(worst, material(applyMove(withTurn(after, 'gote'), r)))
    }
    best = Math.max(best, worst)
  }
  return best
}

/** 先手の1手目を指したあとの読み */
export interface FirstMoveAnalysis {
  move: Move
  sfen: string
  /** 相手が詰んだ（合法手がない） */
  mate: boolean
  /** 読みの評価から、指す前の駒の損得を引いたもの（＝この手で得する駒の価値） */
  gain: number
  /** 相手の一番よい応手（得が最小になる手）。詰みなら null */
  bestReply: Move | null
}

/** 先手の1手目を指したあと、相手のすべての応手を調べる */
export function analyzeFirstMove(state: BoardState, move: Move): FirstMoveAnalysis {
  const base = material(state)
  const afterM = applyMove(withTurn(state, 'sente'), move)
  const replies = getAllLegalMoves(withTurn(afterM, 'gote'), 'gote')
  const sfen = moveToSfen(move)
  if (replies.length === 0) return { move, sfen, mate: true, gain: 0, bestReply: null }

  // 同じ値なら SFEN の文字順で先のもの（出力を安定させる）
  const sorted = [...replies].sort((a, b) => moveToSfen(a).localeCompare(moveToSfen(b)))
  let worst = Number.POSITIVE_INFINITY
  let bestReply: Move | null = null
  for (const r of sorted) {
    const afterR = applyMove(withTurn(afterM, 'gote'), r)
    const v = senteCaptureValue(withTurn(afterR, 'sente'))
    if (v < worst) {
      worst = v
      bestReply = r
    }
  }
  return { move, sfen, mate: false, gain: worst - base, bestReply }
}

/** 局面のすべての先手の手を読む */
export function analyzeAll(state: BoardState): FirstMoveAnalysis[] {
  return getAllLegalMoves(withTurn(state, 'sente'), 'sente').map((m) => analyzeFirstMove(state, m))
}

/** 相手の応手のあと、得が最大になる「取る手」すべて（3手目の正解） */
export function bestCaptures(state: BoardState): { move: Move; value: number }[] {
  const s = withTurn(state, 'sente')
  const results = captureMoves(s, 'sente').map((c) => {
    const after = applyMove(s, c)
    let worst = material(after)
    for (const r of captureMoves(after, 'gote')) {
      worst = Math.min(worst, material(applyMove(withTurn(after, 'gote'), r)))
    }
    return { move: c, value: worst }
  })
  if (results.length === 0) return []
  const best = Math.max(...results.map((r) => r.value))
  // 成る／成らないは駒の価値が変わるだけなので、どちらかが一番よければ両方を正解にする
  // （初心者が成らずに取っても不正解にしない）
  const squareKey = (m: Move) =>
    m.type === 'move' ? `${m.from.row},${m.from.col}>${m.to.row},${m.to.col}` : ''
  const bestKeys = new Set(results.filter((r) => r.value === best).map((r) => squareKey(r.move)))
  return results.filter((r) => bestKeys.has(squareKey(r.move)))
}

/** 相手が詰んでいるか（先手が指した後の局面で） */
export function isMated(state: BoardState): boolean {
  return !hasAnyLegalMove(withTurn(state, 'gote'), 'gote')
}

export { applyMove, withTurn }
