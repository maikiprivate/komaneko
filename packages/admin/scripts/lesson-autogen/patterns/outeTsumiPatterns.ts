/**
 * 第2章「王手と詰み」で新しく足した型
 *
 * - kifuMove: はじめの局面（数手進めたものも）で、棋譜（「▲７六歩」）のとおりに駒を動かす
 *   正解は合法手のうち、棋譜の駒が棋譜のマスへ動く手（成らない・取らない）。同じ駒で同じマスへ行ける手が
 *   2つある（「右」「左」が要る）手は選ばない
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves, toSfen } from '../board'
import type { LegalMove, PatternContext } from '../generator'
import { INITIAL_SFEN, squareLabel, toSquare } from './komaRulesDiagram'
import { KIFU_NAME, kifuLabel } from './outeTsumiDiagram'
import { PIECE_LABEL, rulePattern, sq } from './rule'

/** はじめの局面から、SFEN の手を順に指した局面（先手・後手を交互に） */
export function play(moves: string[]): BoardState {
  let s = parseSfen(INITIAL_SFEN)
  for (const [i, sfen] of moves.entries()) {
    const player = i % 2 === 0 ? 'sente' : 'gote'
    const m = legalMoves({ ...s, turn: player }, player).find((x) => x.sfen === sfen)
    if (!m) throw new Error(`指せない手: ${sfen}`)
    s = applyMove({ ...s, turn: player }, m.move)
  }
  return { ...s, turn: 'sente' }
}

/** 棋譜の問題に使う局面（はじめの局面と、2手進めた局面） */
export const OPENINGS: string[][] = [
  [],
  ['7g7f', '3c3d'],
  ['2g2f', '8c8d'],
  ['7g7f', '8c8d'],
  ['2g2f', '3c3d'],
]

/** 盤の上の駒の並び */
function placementsOf(state: BoardState): Placement[] {
  const placements: Placement[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (piece) placements.push({ type: piece.type, owner: piece.owner, pos: sq(row, col) })
    }
  }
  return placements
}

const typeOf = (ctx: PatternContext, m: LegalMove): PieceType | undefined =>
  m.move.type === 'move' ? ctx.state.board[m.move.from.row][m.move.from.col]?.type : undefined

/** 棋譜だけで1つに決まる手（成らない・取らない・駒を動かす手で、同じ駒が同じマスへ行ける手がほかにない） */
export function kifuCandidates(ctx: PatternContext): LegalMove[] {
  const plain = ctx.legal.filter(
    (m) =>
      m.move.type === 'move' &&
      !m.move.promote &&
      !ctx.state.board[m.move.to.row][m.move.to.col] &&
      KIFU_NAME[typeOf(ctx, m) ?? 'to'] !== undefined,
  )
  const label = (m: LegalMove) => kifuLabel(typeOf(ctx, m) as PieceType, toSquare(m.move.to))
  return plain.filter((m) => plain.filter((x) => label(x) === label(m)).length === 1)
}

export const kifuMove = rulePattern<{ opening: number; pick: number }>({
  id: 'kifu-move',
  description:
    'はじめの局面（2手進めたものも）で、棋譜（「▲７六歩」）のとおりに駒を動かす。棋譜だけで1つに決まる手（取らない・成らない）',
  promotion: 'allow',
  maxCorrect: 1,
  sample: (rng) => {
    const opening = rng.int(0, OPENINGS.length - 1)
    return {
      placements: placementsOf(play(OPENINGS[opening])),
      subject: sq(0, 0),
      params: { opening, pick: rng.next() },
    }
  },
  correct: (m, ctx, p) => {
    const cands = kifuCandidates(ctx)
    const chosen = cands[Math.floor(p.pick * cands.length)]
    return chosen !== undefined && m.sfen === chosen.sfen
  },
  signature: (ctx, p) => {
    const cands = kifuCandidates(ctx)
    const chosen = cands[Math.floor(p.pick * cands.length)]
    return chosen ? `kifu-${chosen.sfen}` : 'kifu-none'
  },
  instruction: (ctx, _p, correct) =>
    `棋譜の「▲${kifuLabel(typeOf(ctx, correct[0]) as PieceType, toSquare(correct[0].move.to))}」のとおりに指すにゃ！`,
  explanation: (ctx, _p, correct) => {
    const to = toSquare(correct[0].move.to)
    const type = typeOf(ctx, correct[0]) as PieceType
    return `「${kifuLabel(type, to)}」は、${squareLabel(to)}のマスへ${PIECE_LABEL[type]}を動かす手にゃ。数字が筋、漢数字が段、最後が駒の名前にゃ。`
  },
})

/** テスト用: 局面の SFEN */
export const openingSfen = (i: number) => toSfen(play(OPENINGS[i]))
