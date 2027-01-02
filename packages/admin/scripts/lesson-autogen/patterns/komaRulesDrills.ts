/**
 * 第1章「駒とルール」の、駒の動きの練習（指示文で向きを言わない形）
 *
 * pieceMoves.ts・basicRules.ts の kinTarget（「金を真後ろに1マス下げる」）・ginBack（「銀を右斜め後ろに1マス下げる」）・
 * naruTo（「と金を真後ろに1マス下げる」）は、指示文が向きを言うので、考えずに解ける。
 * ここでは「前に進まずに」「ほかの駒では行けないマス」を問い、向きは自分で考えさせる（答えはその向きの全部）。
 * 前からの型は最小コース（minimum.ts）でも使うので、そのまま残す。
 */

import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { cell, reach } from './pieceMoves'
import { isPromotion, movesFrom, rulePattern } from './rule'

const S = 'sente' as const
const has = (xs: Position[], p: Position) => xs.some((x) => x.row === p.row && x.col === p.col)

/** type の駒1枚だけ。other の駒では行けないマスへ動かせば正解 */
function notReachable(spec: {
  id: string
  type: PieceType
  other: PieceType
  instruction: string
  explanation: string
  promotion?: 'allow'
  rows?: [number, number]
}) {
  return rulePattern<{ pos: Position }>({
    id: spec.id,
    description: `${spec.type}1枚だけ。${spec.other}では行けないマスへ動かせば正解（指示文は向きを言わない）`,
    ...(spec.promotion && { promotion: spec.promotion }),
    sample: (rng) => {
      const pos = cell(rng, spec.rows ?? [4, 6], [1, 7])
      return { placements: [{ type: spec.type, owner: S, pos }], subject: pos, params: { pos } }
    },
    correct: (m, ctx, p) =>
      movesFrom(m, ctx.subject) && !has(reach(spec.other, p.pos), m.move.to) && !isPromotion(m),
    minCorrect: 2,
    instruction: () => spec.instruction,
    explanation: () => spec.explanation,
  })
}

/**
 * 金: 前に進まずに動かす（横の2つと真後ろ。斜め後ろには行けない）。
 * 金の動きは銀より先に習うので、銀とはくらべない
 */
export const kinNoForward = rulePattern<{ pos: Position }>({
  id: 'koma-kin-no-forward',
  description: '金1枚だけ。前に進まない手（横・真後ろ）なら正解（指示文は向きを言わない）',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    return { placements: [{ type: 'kin', owner: S, pos }], subject: pos, params: { pos } }
  },
  correct: (m, ctx, p) =>
    movesFrom(m, ctx.subject) && m.move.to.row >= p.pos.row && !isPromotion(m),
  minCorrect: 3,
  maxCorrect: 3,
  instruction: () => '金を、前に進まずに動かすにゃ！金が行けるマスを思い出して考えるにゃ。',
  explanation: () => '金は横と真後ろにも1マス動けるにゃ。でも、斜め後ろには行けないにゃ。',
})

/** 銀: 金では行けないマス（斜め後ろの2つ） */
export const ginNotKin = notReachable({
  id: 'koma-gin-not-kin',
  type: 'gin',
  other: 'kin',
  instruction: '銀を、金では行けないマスへ動かすにゃ！金の動きを思い出して考えるにゃ。',
  explanation:
    '金は斜め後ろに行けないけど、銀は斜め後ろに1マス下がれるにゃ。そのかわり、銀は横と真後ろには行けないにゃ。',
})

/** と金: 銀では行けないマス（横の2つと真後ろ。と金は金と同じ動き） */
export const toNotGin = notReachable({
  id: 'koma-to-not-gin',
  type: 'to',
  other: 'gin',
  promotion: 'allow',
  rows: [3, 6],
  instruction: 'と金を、銀では行けないマスへ動かすにゃ！と金がどの駒と同じ動きか、思い出すにゃ。',
  explanation:
    'と金は金と同じ動きにゃ。歩のときは前にしか進めなかったけど、と金になると横にも真後ろにも動けるにゃ。',
})
