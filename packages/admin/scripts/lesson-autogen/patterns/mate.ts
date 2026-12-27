/**
 * 1手詰めの型: 既存の3手詰めの問題から2手進めて作る（ROADMAP Phase 18 の方針）
 *
 * 1. 3手詰め（詰将棋の初期データ。packages/api/prisma/seed.ts と同じ10問）を読みで解く
 *    （▲王手 → △どの応手にも → ▲詰み、となる1手目を探す）
 * 2. 1手目と、相手の応手（詰ませ方がいちばん少なくなる手）を指して2手進める
 * 3. 残った局面は「1手で詰む」。正解は、合法手のうち指した後に相手が詰んでいる手すべて
 * 4. 入門向けに、詰ませ方（正解の手の集まり）が変わらない範囲で、玉から遠い駒・持ち駒を取り除く
 *
 * 読みの結果は問題ごとにキャッシュする（シードによらず同じ）。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import { HAND_PIECE_TYPES } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves } from '../board'
import type { LegalMove, Pattern } from '../generator'
import { PIECE_LABEL, isDrop, isPromotion, rulePattern, sq } from './rule'

/**
 * 3手詰めの問題（packages/api/prisma/seed.ts の 3手詰め10問と同じ。テストで一致を確かめる）
 * 元データ: mate3.sfen（import-tsumeshogi.ts と同じソース）
 */
export const MATE3_SOURCES: readonly string[] = [
  'lns+R4l/1p1p5/p1pkppB1p/6p2/1R7/6P1P/P1PPnPS2/2+b1G1g2/L3K1sNL b 2GS3Pnp',
  'lnsG5/4g4/prpp1p1pp/1p4p2/4+B3k/2P1P4/P+b1PSP1LP/4K2SL/2G2G1r1 b SP3nl3p',
  'l5+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P2s5/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p',
  'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3PpR2/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p',
  'l1+R5l/2pS5/p2pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp',
  'lnsg4l/1r1b5/p1pp1+N1+R1/4p3p/9/P3SSk2/NpPPPPg1P/2GK5/L1S4NL b 2Pbg4p',
  'l3k2G1/1+B4gPl/n2+Nppsp1/pP2R2bp/9/Pps1P1N1P/2GG1P3/3S5/LNK5L b R6Ps',
  'lnkgp1+R1l/1rs4+P1/p1ppG2p1/4N3p/3S5/P7P/2+lPP4/2G1KP3/L1S4+b1 b BN2Pgsn4p',
  '3g2S1l/3s2k2/3ppplpp/2p3R2/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp',
  'l1G1k2nl/2Rs2+R2/pp2bp2p/4p1p2/1n1p1N2P/4P1P2/PPG1SP3/2p1G4/LN1K1s2L b 3Pbgsp',
]

/** 先手が指した後、後手が詰んでいる手（の SFEN） */
export function matingMoves(state: BoardState): string[] {
  return legalMoves(state, 'sente')
    .filter((m) => {
      const next = applyMove(state, m.move)
      return isCheck(next.board, 'gote') && isCheckmate(next, 'gote')
    })
    .map((m) => m.sfen)
    .sort()
}

/** 3手詰めの解: 1手目と、それに対する後手の応手すべて */
export interface Mate3Line {
  first: LegalMove
  /** 2手目（後手の応手）と、その後の詰ませ方 */
  replies: { reply: LegalMove; mates: string[] }[]
}

/** 3手で詰む1手目を探す（見つかった順。SFEN の辞書順に調べる） */
export function solveMate3(state: BoardState): Mate3Line[] {
  const lines: Mate3Line[] = []
  const firsts = legalMoves(state, 'sente').sort((a, b) => a.sfen.localeCompare(b.sfen))
  for (const first of firsts) {
    const s1 = applyMove(state, first.move)
    if (!isCheck(s1.board, 'gote')) continue
    const replies = legalMoves(s1, 'gote')
    if (replies.length === 0) continue // 1手詰め（3手詰めではない）
    const results: Mate3Line['replies'] = []
    let ok = true
    for (const reply of replies) {
      const s2 = applyMove(s1, reply.move)
      const mates = matingMoves({ ...s2, turn: 'sente' })
      if (mates.length === 0) {
        ok = false
        break
      }
      results.push({ reply, mates })
    }
    if (ok) lines.push({ first, replies: results })
  }
  return lines
}

function toPlacements(state: BoardState): Placement[] {
  const placements: Placement[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (piece) placements.push({ type: piece.type, owner: piece.owner, pos: sq(row, col) })
    }
  }
  return placements
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

/** 盤から1枚取り除いた局面 */
function withoutPiece(state: BoardState, pos: Position): BoardState {
  const board = state.board.map((row) => [...row])
  board[pos.row][pos.col] = null
  return { ...state, board }
}

function withoutHand(state: BoardState, owner: 'sente' | 'gote', type: PieceType): BoardState {
  const hand: CapturedPieces = { ...state.capturedPieces[owner] }
  const n = (hand[type] ?? 0) - 1
  if (n > 0) hand[type] = n
  else delete hand[type]
  return { ...state, capturedPieces: { ...state.capturedPieces, [owner]: hand } }
}

/**
 * 詰ませ方（正解の手の集まり）が変わらない範囲で、駒を取り除く
 * 相手の玉から遠い駒から順に試す。持ち駒も1枚ずつ試す
 */
export function simplify(state: BoardState): BoardState {
  const goal = matingMoves(state)
  let current = state
  const king = (() => {
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const p = state.board[row][col]
        if (p?.type === 'ou' && p.owner === 'gote') return sq(row, col)
      }
    }
    throw new Error('相手の玉がない')
  })()
  const keep = (next: BoardState) =>
    !isCheck(next.board, 'gote') &&
    legalMoves(next, 'sente').length > 0 &&
    sameSet(matingMoves(next), goal)

  let changed = true
  while (changed) {
    changed = false
    const pieces = toPlacements(current)
      .filter((p) => !(p.type === 'ou' && p.owner === 'gote'))
      .sort((a, b) => {
        const da = Math.max(Math.abs(a.pos.row - king.row), Math.abs(a.pos.col - king.col))
        const db = Math.max(Math.abs(b.pos.row - king.row), Math.abs(b.pos.col - king.col))
        return db - da || a.pos.row - b.pos.row || a.pos.col - b.pos.col
      })
    for (const p of pieces) {
      const next = withoutPiece(current, p.pos)
      if (keep(next)) {
        current = next
        changed = true
      }
    }
    for (const owner of ['gote', 'sente'] as const) {
      for (const type of HAND_PIECE_TYPES) {
        while ((current.capturedPieces[owner][type] ?? 0) > 0) {
          const next = withoutHand(current, owner, type)
          if (!keep(next)) break
          current = next
          changed = true
        }
      }
    }
  }
  return current
}

/** 3手詰めから作った1手詰め */
export interface DerivedMate1 {
  /** MATE3_SOURCES の何番目か */
  source: number
  /** 進めた2手 */
  played: [string, string]
  /** 2手進めた直後の局面（取り除く前） */
  before: BoardState
  /** 駒を取り除いた後の局面 */
  state: BoardState
  mates: string[]
}

const cache = new Map<number, DerivedMate1 | null>()

/** 3手詰めの問題 i から1手詰めを作る。作れなければ null */
export function deriveMate1(source: number): DerivedMate1 | null {
  if (cache.has(source)) return cache.get(source) ?? null
  const start = parseSfen(MATE3_SOURCES[source])
  const lines = solveMate3(start)
  let result: DerivedMate1 | null = null
  if (lines.length > 0) {
    const line = lines[0]
    // 応手は、詰ませ方がいちばん少ない手（答えがしぼれる）。同じなら SFEN の辞書順
    const best = [...line.replies].sort(
      (a, b) => a.mates.length - b.mates.length || a.reply.sfen.localeCompare(b.reply.sfen),
    )[0]
    const s1 = applyMove(start, line.first.move)
    const before = { ...applyMove(s1, best.reply.move), turn: 'sente' as const }
    const state = simplify(before)
    result = {
      source,
      played: [line.first.sfen, best.reply.sfen],
      before,
      state,
      mates: matingMoves(state),
    }
  }
  cache.set(source, result)
  return result
}

function placementsOf(state: BoardState): Placement[] {
  return toPlacements(state)
}

export const mate1Pattern: Pattern = rulePattern<{ source: number }>({
  id: 'mate1-from-mate3',
  description:
    '3手詰めの問題から2手進めた局面（詰ませ方が変わらない範囲で駒を減らす）。相手の玉が詰む手なら正解',
  promotion: 'allow',
  maxCorrect: 3,
  sample: (rng) => {
    const source = rng.int(0, MATE3_SOURCES.length - 1)
    const derived = deriveMate1(source)
    if (!derived) return { placements: [], subject: sq(0, 0), params: { source } }
    return {
      placements: placementsOf(derived.state),
      subject: sq(0, 0),
      hand: derived.state.capturedPieces.sente,
      goteHand: derived.state.capturedPieces.gote,
      params: { source },
    }
  },
  correct: (m, ctx) => {
    const next = applyMove(ctx.state, m.move)
    return isCheck(next.board, 'gote') && isCheckmate(next, 'gote')
  },
  signature: (_ctx, p) => `mate3-${p.source}`,
  instruction: (ctx) =>
    Object.keys(ctx.state.capturedPieces.sente).length > 0
      ? '1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。'
      : '1手で相手の玉を詰ませるにゃ！',
  explanation: (ctx, _p, correct) => {
    const m = correct[0]
    const piece =
      m.move.type === 'drop'
        ? m.move.piece
        : ctx.state.board[m.move.from.row][m.move.from.col]?.type
    const name = piece ? PIECE_LABEL[piece] : '駒'
    const how = isDrop(m)
      ? `持ち駒の${name}を打てば`
      : isPromotion(m)
        ? `${name}を動かして成れば`
        : `${name}を動かせば`
    const more = correct.length > 1 ? 'ほかの詰ませ方もあるにゃ。' : ''
    return `${how}詰みにゃ！相手の玉は、もうどこにも逃げられないにゃ。${more}`
  },
})
