/**
 * 対局のステップの目的の判定
 *
 * 対局の記録（GameRecord）と目的から、いまの状態（続く・達成・失敗）を決める。純粋関数。
 * - 手数はあなたの手だけを数える
 * - すぐ決まる目的: 詰ます・駒を取る（数）・形を作る。あなたの手のあとで見る
 * - 駒猫が応じたあとで決まる目的: 駒を取る（駒得）・マスへ・守りきる。取り返されたら数えない
 * - 詰まされた・千日手（守りきる以外）は失敗。駒猫の玉を詰ませた（駒猫が指せなくなった）ら、どの目的でも達成
 *
 * 詳細: docs/designs/lesson-match.md
 */

import type { MatchPiece, MatchStepContent } from '@komaneko/shared'

import { type GameRecord, currentState, opponentOf } from '../../shogi/game'
import { unpromote } from '../../shogi/moveGenerator'
import { PIECE_VALUES } from '../../shogi/pieceValue'
import type { BoardState, PieceType, Player } from '../../shogi/types'

import { usiToSquare } from './usi'

export type MatchOutcome = 'playing' | 'cleared' | 'failed'

/**
 * 失敗の理由
 * - mated: 詰まされた
 * - moves: 手数を使い切った
 * - repetition: 千日手
 * - loss: 駒損が許す数より大きい（守りきる）
 */
export type MatchFailReason = 'mated' | 'moves' | 'repetition' | 'loss'

export interface MatchStatus {
  outcome: MatchOutcome
  reason?: MatchFailReason
  /** 指したあなたの手の数 */
  movesUsed: number
  /** 残りのあなたの手の数 */
  movesLeft: number
  /** 目的の駒を取った数（駒を取る） */
  captured: number
  /** 駒の損得が始めからいくら変わったか（歩 = 1。あなたから見て） */
  balance: number
}

/** 元の駒の価値（成り駒は元の駒として数える） */
function baseValue(type: PieceType): number {
  return PIECE_VALUES[unpromote(type)]
}

/** 駒の損得（side から見て、盤と持ち駒の価値の差。成り駒は元の駒として数える） */
export function materialBalance(state: BoardState, side: Player): number {
  let total = 0
  for (const row of state.board) {
    for (const piece of row) {
      if (!piece) continue
      total += piece.owner === side ? baseValue(piece.type) : -baseValue(piece.type)
    }
  }
  for (const owner of ['sente', 'gote'] as const) {
    for (const [type, count] of Object.entries(state.capturedPieces[owner])) {
      const v = baseValue(type as PieceType) * (count ?? 0)
      total += owner === side ? v : -v
    }
  }
  return total
}

/** 駒の種類が目的の駒か（成り駒は元の駒として数える） */
function isKind(type: PieceType, kinds: readonly MatchPiece[] | undefined): boolean {
  return !kinds || kinds.length === 0 || kinds.includes(unpromote(type) as MatchPiece)
}

/** あなたが取った駒の数（種類をしぼれる） */
function capturedCount(game: GameRecord, side: Player, kinds?: readonly MatchPiece[]): number {
  let count = 0
  game.moves.forEach((move, k) => {
    const before = game.states[k]
    if (before.turn !== side || move.type !== 'move') return
    const target = before.board[move.to.row][move.to.col]
    if (target && target.owner !== side && isKind(target.type, kinds)) count++
  })
  return count
}

/** あなたの駒が、目的のマスのどれかにいるか */
function reached(
  state: BoardState,
  side: Player,
  goal: Extract<MatchStepContent['goal'], { type: 'reach' }>,
): boolean {
  return goal.squares.some((square) => {
    const pos = usiToSquare(square)
    const piece = pos ? state.board[pos.row][pos.col] : null
    if (!piece || piece.owner !== side) return false
    if (unpromote(piece.type) !== goal.piece) return false
    return !goal.promote || piece.type !== goal.piece
  })
}

/** 形の駒がすべてそろっているか（成り駒は数えない） */
function shaped(
  state: BoardState,
  side: Player,
  goal: Extract<MatchStepContent['goal'], { type: 'shape' }>,
): boolean {
  return goal.placements.every(({ piece, square }) => {
    const pos = usiToSquare(square)
    const p = pos ? state.board[pos.row][pos.col] : null
    return !!p && p.owner === side && p.type === piece
  })
}

/** いまの状態 */
export function judgeMatch(
  game: GameRecord,
  content: Pick<MatchStepContent, 'goal' | 'maxMoves'>,
  side: Player,
): MatchStatus {
  const { goal, maxMoves } = content
  const state = currentState(game)
  const movesUsed = game.moves.filter((_, k) => game.states[k].turn === side).length
  const last = game.moves.length
  // 最後の手があなたの手か（まだ駒猫が応じていない）
  const afterMine = last > 0 && game.states[last - 1].turn === side
  const captured = goal.type === 'capture' ? capturedCount(game, side, goal.pieces) : 0
  // 駒を1枚取ると、差は2枚分動く（相手から減り、自分に増える）。取った駒の価値で数えるため半分にする
  const balance = (materialBalance(state, side) - materialBalance(game.states[0], side)) / 2
  const base = { movesUsed, movesLeft: Math.max(0, maxMoves - movesUsed), captured, balance }
  const cleared = (): MatchStatus => ({ ...base, outcome: 'cleared' })
  const failed = (reason: MatchFailReason): MatchStatus => ({ ...base, outcome: 'failed', reason })

  const result = game.result
  if (result) {
    if (result.winner === side) return cleared()
    if (result.winner === opponentOf(side)) return failed('mated')
    // 千日手
    if (goal.type === 'survive') {
      return goal.maxLoss === undefined || balance >= -goal.maxLoss ? cleared() : failed('loss')
    }
    return failed('repetition')
  }

  const usedUp = movesUsed >= maxMoves
  // 駒猫が応じたあと（あなたの番にもどった）
  const replied = last > 0 && !afterMine

  switch (goal.type) {
    case 'mate':
      return usedUp && afterMine ? failed('moves') : { ...base, outcome: 'playing' }
    case 'capture': {
      if (goal.count !== undefined && captured >= goal.count) return cleared()
      if (goal.material !== undefined && replied && balance >= goal.material) return cleared()
      if (usedUp) {
        // 駒得の目的は、駒猫が応じるまで待つ
        if (goal.material !== undefined ? replied : afterMine) return failed('moves')
      }
      return { ...base, outcome: 'playing' }
    }
    case 'survive':
      if (usedUp && replied) {
        return goal.maxLoss === undefined || balance >= -goal.maxLoss ? cleared() : failed('loss')
      }
      return { ...base, outcome: 'playing' }
    case 'reach':
      if (replied && reached(state, side, goal)) return cleared()
      if (usedUp && replied) return failed('moves')
      return { ...base, outcome: 'playing' }
    case 'shape':
      if (shaped(state, side, goal)) return cleared()
      if (usedUp && afterMine) return failed('moves')
      return { ...base, outcome: 'playing' }
  }
}
