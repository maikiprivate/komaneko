/**
 * 終盤の読み（第6章「終盤の勝ち方」の型で使う。生成用）
 *
 * 言葉の決まり（座学・テストと同じ）:
 *   - 詰み: 王手で、相手にかわし方がない
 *   - 1手詰め: 指すと詰みになる手がある
 *   - 詰めろ: 王手ではないが、相手が何もしなければ（もう1手指せれば）1手で詰む形
 *   - 必至: 王手ではなく、相手がどう指しても、次に1手で詰む形
 *   - 3手詰め: 王手 → 相手のどの応手にも → 1手で詰む（王手の連続で3手）
 *   - 自玉の詰めろ: 相手の番なら、相手に1手詰めがある
 *
 * どれも合法手（lib/shogi の getAllLegalMoves。打ち歩詰めの手は入らない）を全部指して確かめる。
 * テストは同じ読みを、アプリ側のルール（appCheck.ts）で書き直して確かめる。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { findKing, isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import type { BoardState, Player } from '../../../src/lib/shogi/types'
import { legalMoves } from '../board'
import type { LegalMove } from '../generator'

const other = (p: Player): Player => (p === 'sente' ? 'gote' : 'sente')
export const withTurn = (s: BoardState, turn: Player): BoardState => ({ ...s, turn })

/** player が指した後の局面（手番は相手） */
export function play(s: BoardState, m: LegalMove, player: Player = 'sente'): BoardState {
  return withTurn(applyMove(withTurn(s, player), m.move), other(player))
}

/** player の手 m で相手の玉が詰むか */
export function matesBy(s: BoardState, m: LegalMove, player: Player = 'sente'): boolean {
  const next = play(s, m, player)
  const enemy = other(player)
  return isCheck(next.board, enemy) && isCheckmate(next, enemy)
}

/** player が指すと相手の玉が詰む手（王手になる手だけ調べる） */
export function mateMoves(s: BoardState, player: Player = 'sente'): LegalMove[] {
  return legalMoves(withTurn(s, player), player).filter((m) => matesBy(s, m, player))
}

/** player に1手詰めがあるか */
export function hasMate1(s: BoardState, player: Player = 'sente'): boolean {
  return legalMoves(withTurn(s, player), player).some((m) => matesBy(s, m, player))
}

/** 先手の手 m が王手か */
export function givesCheck(s: BoardState, m: LegalMove): boolean {
  return isCheck(play(s, m).board, 'gote')
}

/** 先手の手 m のあと、相手の玉が詰めろか（王手でなく、もう1手指せれば1手で詰む） */
export function isTsumero(s: BoardState, m: LegalMove): boolean {
  const next = play(s, m)
  return !isCheck(next.board, 'gote') && hasMate1(next, 'sente')
}

/** 先手の手 m のあと、相手の玉が必至か（王手でなく、相手のどの手のあとにも1手で詰む） */
export function isHisshi(s: BoardState, m: LegalMove): boolean {
  if (!isTsumero(s, m)) return false
  const next = play(s, m)
  const replies = legalMoves(next, 'gote')
  return replies.length > 0 && replies.every((r) => hasMate1(play(next, r, 'gote'), 'sente'))
}

/** 先手の玉が詰めろか（相手の番なら、相手に1手詰めがある） */
export function senteThreatened(s: BoardState): boolean {
  return findKing(s.board, 'sente') !== null && hasMate1(s, 'gote')
}

/** 先手の手 m のあと、相手に1手詰めがない（自玉の詰めろを消した） */
export function defends(s: BoardState, m: LegalMove): boolean {
  return !hasMate1(play(s, m), 'gote')
}

/** 相手の玉が動けるマスの数（相手の番として。王手でも同じ） */
export function escapeCount(s: BoardState): number {
  const king = findKing(s.board, 'gote')
  if (!king) return 0
  const squares = new Set(
    legalMoves(withTurn(s, 'gote'), 'gote')
      .filter(
        (m) =>
          m.move.type === 'move' && m.move.from.row === king.row && m.move.from.col === king.col,
      )
      .map((m) => `${m.move.to.row},${m.move.to.col}`),
  )
  return squares.size
}

/** 手の分類（座学の言葉）。詰み・王手・必至・詰めろ・どれでもない */
export type YoseKind = 'mate' | 'check' | 'hisshi' | 'tsumero' | 'none'

export function yoseKind(s: BoardState, m: LegalMove): YoseKind {
  if (matesBy(s, m)) return 'mate'
  if (givesCheck(s, m)) return 'check'
  if (isHisshi(s, m)) return 'hisshi'
  if (isTsumero(s, m)) return 'tsumero'
  return 'none'
}

// =============================================================================
// 3手詰め
// =============================================================================

/** 3手詰めの1手目と、アプリが指す相手の応手、その後の詰ませ方 */
export interface Mate3Line {
  first: LegalMove
  /** 相手の応手すべてと、それぞれの詰ませ方 */
  replies: { reply: LegalMove; mates: LegalMove[] }[]
  /** アプリが指す応手（replies のうち1つ） */
  pick: { reply: LegalMove; mates: LegalMove[] }
}

/**
 * 王手の連続で3手で詰む1手目をすべて探す（1手目は王手。相手のどの応手にも、1手で詰む手がある）
 *
 * アプリが指す応手は、相手にいちばん良い手（詰ませ方がいちばん少ない手。同じなら、玉で取る・駒で取る手を先、
 * さらに同じなら手の文字の順）。教える形（捨て駒なら取る手）を見せやすいように、取る手を先にする
 */
export function mate3Lines(s: BoardState): Mate3Line[] {
  const lines: Mate3Line[] = []
  const firsts = legalMoves(withTurn(s, 'sente'), 'sente').sort((a, b) =>
    a.sfen.localeCompare(b.sfen),
  )
  for (const first of firsts) {
    const s1 = play(s, first)
    if (!isCheck(s1.board, 'gote')) continue
    const answers = legalMoves(s1, 'gote')
    if (answers.length === 0) continue // 1手詰め
    const replies: Mate3Line['replies'] = []
    let ok = true
    for (const reply of answers) {
      const mates = mateMoves(play(s1, reply, 'gote'))
      if (mates.length === 0) {
        ok = false
        break
      }
      replies.push({ reply, mates })
    }
    if (!ok) continue
    const captures = (r: LegalMove) => (s1.board[r.move.to.row][r.move.to.col] ? 0 : 1)
    const pick = [...replies].sort(
      (a, b) =>
        a.mates.length - b.mates.length ||
        captures(a.reply) - captures(b.reply) ||
        a.reply.sfen.localeCompare(b.reply.sfen),
    )[0]
    lines.push({ first, replies, pick })
  }
  return lines
}

/** 先手に、王手の連続で3手以内に詰ませる手順があるか */
export function hasMateWithin3(s: BoardState): boolean {
  return hasMate1(s) || mate3Lines(s).length > 0
}
