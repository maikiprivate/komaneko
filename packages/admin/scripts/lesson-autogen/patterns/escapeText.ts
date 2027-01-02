/**
 * ねらった駒が「逃げられない」ことを、盤から確かめて文にする（決まり文句の「逃げようとしても次に取れる」を使わない）
 *
 * - ねらった駒が動けない: 動ける先が、相手自身の駒か盤の外でふさがっている → 「動けない」と理由を言う
 * - 動ける: 動いた先（こちらの駒を取りに来た先も）を全部、こちらの駒で取れる → 「◯◯へ逃げても、△△で取れる」
 * - 取られずに逃げられる先がある → null（「逃げられない」とは書けない。型はその局面を使わない）
 *
 * 解説の決まり文句の点検（content-audit/textCheck.ts）も、同じ読みで「逃げられない」と書いた解説を確かめる。
 */

import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove } from '../generator'
import { reach } from './pieceMoves'
import { PIECE_LABEL } from './rule'
import { play, withTurn } from './yose'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]

/** owner の駒で、sq にいる駒を取れる手（いちばん安い駒から） */
export function capturersOf(state: BoardState, sq: Position, owner: 'sente' | 'gote'): LegalMove[] {
  const order: PieceType[] = [
    'fu',
    'kyo',
    'kei',
    'gin',
    'kin',
    'to',
    'narikyo',
    'narikei',
    'narigin',
    'kaku',
    'hi',
    'uma',
    'ryu',
    'ou',
  ]
  return legalMoves(withTurn(state, owner), owner)
    .filter((m) => m.move.type === 'move' && samePos(m.move.to, sq))
    .sort((a, b) => {
      const ta =
        a.move.type === 'move' ? state.board[a.move.from.row][a.move.from.col]?.type : undefined
      const tb =
        b.move.type === 'move' ? state.board[b.move.from.row][b.move.from.col]?.type : undefined
      return order.indexOf(ta ?? 'ou') - order.indexOf(tb ?? 'ou')
    })
}

export interface EscapeFacts {
  /** ねらった駒の種類 */
  type: PieceType
  /** 動ける手（相手の番として） */
  moves: LegalMove[]
  /** 動いた先ごとの、こちらの取る駒（取れなければ null） */
  caught: { to: Position; by: PieceType | null; grabs: PieceType | null }[]
  /** 動けない先（相手自身の駒がいるマス） */
  blockedByOwn: Position[]
}

/** state（先手が指したあと。手番はどちらでもよい）で、x にいる相手の駒の逃げ道を調べる */
export function escapeFacts(state: BoardState, x: Position): EscapeFacts | null {
  const piece = state.board[x.row][x.col]
  if (!piece || piece.owner !== G) return null
  const s = withTurn(state, G)
  const moves = legalMoves(s, G).filter((m) => m.move.type === 'move' && samePos(m.move.from, x))
  const caught = moves.map((m) => {
    const grabbed = state.board[m.move.to.row][m.move.to.col]
    const after = play(s, m, G)
    const c = capturersOf(after, m.move.to, S)[0]
    const by =
      c && c.move.type === 'move'
        ? (after.board[c.move.from.row][c.move.from.col]?.type ?? null)
        : null
    return { to: m.move.to, by, grabs: grabbed?.owner === S ? grabbed.type : null }
  })
  const blockedByOwn = reach(piece.type, x, G).filter(
    (q) => inBoard(q) && state.board[q.row][q.col]?.owner === G,
  )
  return { type: piece.type, moves, caught, blockedByOwn }
}

/** 逃げ道がない（どこへ動いても取れる・動けない）か */
export function cannotEscape(f: EscapeFacts): boolean {
  return f.caught.every((c) => c.by !== null)
}

/**
 * 「逃げられない」理由の文。逃げられる先があれば null
 * 例: 「相手の桂は、跳ぶ先の２六が自分の歩、１六が相手の歩でふさがっていて、動けないにゃ。」
 *     「相手の角は、３六へ逃げても銀で、２五へ逃げても金で取れるにゃ。」
 */
export function escapeText(state: BoardState, x: Position): string | null {
  const f = escapeFacts(state, x)
  if (!f || !cannotEscape(f)) return null
  const name = `相手の${label(f.type)}`
  if (f.moves.length === 0) {
    const targets = reach(f.type, x, G).filter((q) => inBoard(q))
    if (targets.length === 0) return `${name}は、動ける先が盤の外で、動けないにゃ。`
    const parts = targets.map((q) => {
      const p = state.board[q.row][q.col]
      return `${squareName(q)}が${p?.owner === G ? '相手' : '自分'}の${label(p?.type ?? 'fu')}`
    })
    return `${name}は、動ける先の${parts.join('、')}でふさがっていて、動けないにゃ。`
  }
  // 取る駒ごとにまとめる
  const by = new Map<string, string[]>()
  for (const c of f.caught) {
    const k = label(c.by as PieceType)
    by.set(k, [
      ...(by.get(k) ?? []),
      `${squareName(c.to)}${c.grabs ? `（こちらの${label(c.grabs)}を取る）` : ''}`,
    ])
  }
  // 成る・成らないの2通りで同じマスが2回出るので、まとめる
  const list = [...by.entries()].map(
    ([p, sqs]) => `${[...new Set(sqs)].join('・')}へ動いても${p}で`,
  )
  return `${name}は、${list.join('、')}取れるにゃ。逃げ道がないにゃ。`
}

/** 打った（動かした）駒 m が、相手にタダで取られないか（取られない・取られても取り返せる） */
export function notFreeAfter(state: BoardState, m: LegalMove): boolean {
  const after = play(state, m)
  const takers = capturersOf(after, m.move.to, G)
  if (takers.length === 0) return true
  return takers.every((t) => capturersOf(play(after, t, G), m.move.to, S).length > 0)
}
