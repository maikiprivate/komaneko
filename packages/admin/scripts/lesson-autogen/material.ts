/**
 * 駒の損得の浅い読み（正解の手が駒の損得でいちばん良いかを確かめる）
 *
 * - 取り合いの読み（exchange）: 手番の側が「取る手だけ」を続けて読み、得られるいちばん大きい得。
 *   取らずにやめる（0）こともできる。深さは EXCHANGE_DEPTH 手まで
 * - 1手の点（moveGain）: 取った駒の価値 − その後の相手の取り合いの得。詰ませる手は MATE
 * - 2手の問題の1手目の点（seqGain）: 取った駒の価値 − 相手のいちばん良い応手の点（replyGain）。
 *   応手の点 = 応手で取ったこちらの駒の価値 − その後こちらの手のいちばん良い1手の点
 *
 * 成りによる駒の価値の上がりは数えない（成るか成らないかで正解を分けない）。
 * テスト（minimum.test.ts）は同じ読みをアプリ側のルールで書き直して確かめる。
 */

import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../src/lib/shogi/rules'
import type { BoardState, PieceType, Player } from '../../src/lib/shogi/types'
import { legalMoves } from './board'
import type { LegalMove } from './generator'
import { PIECE_VALUES } from './tactics'

/** 取り合いを読む深さ（手数） */
export const EXCHANGE_DEPTH = 4
/** 詰ませる手の点 */
export const MATE = 1000
/** 正解の手が、ほかのどの手より少なくともこれだけ得であること（歩1枚分） */
export const MARGIN = 1

const other = (p: Player): Player => (p === 'sente' ? 'gote' : 'sente')
const withTurn = (s: BoardState, turn: Player): BoardState => ({ ...s, turn })

/** 手 m で取る相手の駒の価値（player から見て） */
export function takenValue(state: BoardState, m: LegalMove, player: Player): number {
  const p = state.board[m.move.to.row][m.move.to.col]
  return p && p.owner !== player ? PIECE_VALUES[p.type] : 0
}

/** player が取る手だけを続けたときの、いちばん大きい得（0 以上） */
export function exchange(state: BoardState, player: Player, depth = EXCHANGE_DEPTH): number {
  if (depth <= 0) return 0
  let best = 0
  for (const m of legalMoves(withTurn(state, player), player)) {
    const v = takenValue(state, m, player)
    if (v === 0) continue
    // 取れる駒の価値が今の最善以下なら、取り返されなくても超えない
    if (v <= best) continue
    const next = applyMove(withTurn(state, player), m.move)
    best = Math.max(best, v - exchange(next, other(player), depth - 1))
  }
  return best
}

function mates(state: BoardState, m: LegalMove, player: Player): boolean {
  const next = applyMove(withTurn(state, player), m.move)
  const enemy = other(player)
  return isCheck(next.board, enemy) && isCheckmate(withTurn(next, enemy), enemy)
}

/** player の1手 m の点 */
export function moveGain(state: BoardState, m: LegalMove, player: Player = 'sente'): number {
  if (mates(state, m, player)) return MATE
  const next = applyMove(withTurn(state, player), m.move)
  return takenValue(state, m, player) - exchange(next, other(player))
}

/** player のいちばん良い1手の点 */
export function bestMoveGain(state: BoardState, player: Player = 'sente'): number {
  let best = Number.NEGATIVE_INFINITY
  for (const m of legalMoves(withTurn(state, player), player)) {
    best = Math.max(best, moveGain(state, m, player))
    if (best >= MATE) break
  }
  return best === Number.NEGATIVE_INFINITY ? 0 : best
}

/** 相手（後手）の応手 r の点（後手から見て。大きいほど後手に良い）。before は先手の1手目の後 */
export function replyGain(before: BoardState, r: LegalMove): number {
  const after = applyMove(withTurn(before, 'gote'), r.move)
  return takenValue(before, r, 'gote') - bestMoveGain(withTurn(after, 'sente'), 'sente')
}

/** 2手の問題の1手目 m1 の点（先手から見て） */
export function seqGain(state: BoardState, m1: LegalMove): number {
  const before = applyMove(withTurn(state, 'sente'), m1.move)
  let worst = Number.NEGATIVE_INFINITY
  for (const r of legalMoves(withTurn(before, 'gote'), 'gote')) {
    worst = Math.max(worst, replyGain(before, r))
  }
  // 後手に指せる手がない（詰み）なら、応手の点は数えない
  return takenValue(state, m1, 'sente') - (worst === Number.NEGATIVE_INFINITY ? 0 : worst)
}

/**
 * 2手の問題の1手目 m1 の点が bound 以下か（後手の応手を1つずつ試し、
 * 点を bound 以下にする応手が見つかればそこでやめる）
 */
export function seqGainAtMost(state: BoardState, m1: LegalMove, bound: number): boolean {
  const before = applyMove(withTurn(state, 'sente'), m1.move)
  const taken = takenValue(state, m1, 'sente')
  const replies = legalMoves(withTurn(before, 'gote'), 'gote')
  if (replies.length === 0) return taken <= bound
  // 駒を取る応手から試す（反論になりやすい）
  replies.sort((a, b) => takenValue(before, b, 'gote') - takenValue(before, a, 'gote'))
  for (const r of replies) {
    const after = withTurn(applyMove(withTurn(before, 'gote'), r.move), 'sente')
    const need = bound - taken + takenValue(before, r, 'gote')
    // こちらのどの1手も need 以下なら、m1 の点は bound 以下
    let ok = true
    for (const m2 of legalMoves(after, 'sente')) {
      if (moveGain(after, m2) > need) {
        ok = false
        break
      }
    }
    if (ok) return true
  }
  return false
}

/** 駒の損得の確かめ（型ごとの正解の手と、ほかのすべての手を比べる） */
export interface MaterialCheck {
  ok: boolean
  reason?: string
}

/** 成るか成らないかだけがちがう手（同じ駒を同じマスへ） */
function sameSquares(a: LegalMove, b: LegalMove): boolean {
  if (a.move.type !== b.move.type) return false
  if (a.move.to.row !== b.move.to.row || a.move.to.col !== b.move.to.col) return false
  if (a.move.type === 'drop' && b.move.type === 'drop') return a.move.piece === b.move.piece
  if (a.move.type === 'move' && b.move.type === 'move') {
    return a.move.from.row === b.move.from.row && a.move.from.col === b.move.from.col
  }
  return false
}

/** 比べる「正解でない手」（正解の手と成る・成らないだけがちがう手は比べない） */
function others(legal: LegalMove[], correct: Set<string>): LegalMove[] {
  const good = legal.filter((m) => correct.has(m.sfen))
  return legal.filter((m) => !correct.has(m.sfen) && !good.some((g) => sameSquares(g, m)))
}

/** 1手の問題: 正解の手がどれも、ほかのすべての手より MARGIN 以上得で、得をする（1以上） */
export function checkSingle(
  state: BoardState,
  legal: LegalMove[],
  correct: Set<string>,
): MaterialCheck {
  const good = legal.filter((m) => correct.has(m.sfen)).map((m) => ({ m, g: moveGain(state, m) }))
  const bad = others(legal, correct).map((m) => ({ m, g: moveGain(state, m) }))
  if (good.length === 0) return { ok: false, reason: '正解の手がない' }
  const low = Math.min(...good.map((x) => x.g))
  if (low < 1) return { ok: false, reason: '駒の損得で、正解の手が得にならない' }
  if (bad.some((x) => x.g > low - MARGIN)) {
    return { ok: false, reason: '駒の損得で、正解でない手が正解と同じくらい得（または得）' }
  }
  return { ok: true }
}

/** 2手の問題の1手目: 正解の1手目がどれも、ほかのすべての1手目より MARGIN 以上得で、得をする */
export function checkSeqFirst(
  state: BoardState,
  legal: LegalMove[],
  correct: Set<string>,
): MaterialCheck {
  const good = legal.filter((m) => correct.has(m.sfen))
  if (good.length === 0) return { ok: false, reason: '正解の手がない' }
  const low = Math.min(...good.map((m) => seqGain(state, m)))
  if (low < 1) return { ok: false, reason: '駒の損得で、2手の正解が得にならない' }
  for (const m of others(legal, correct)) {
    if (!seqGainAtMost(state, m, low - MARGIN)) {
      return { ok: false, reason: '駒の損得で、正解でない1手目が正解と同じくらい得（または得）' }
    }
  }
  return { ok: true }
}

export type { PieceType }
