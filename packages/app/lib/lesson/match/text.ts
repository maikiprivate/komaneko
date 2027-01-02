/**
 * 対局のステップの文（対局の前の決まり・失敗の理由・いまの様子）
 */

import {
  MATCH_PIECE_LABELS,
  MATCH_SKIP_AFTER_FAILS,
  MATCH_SOLUTION_AFTER_FAILS,
  type MatchStepContent,
  describeMatchGoal,
} from '@komaneko/shared'

import { getCpuLevel } from '../../cpu/levels'
import { parseSfen } from '../../shogi/sfen'
import { HAND_PIECE_TYPES, PIECE_NAMES } from '../../shogi/types'

import type { MatchFailReason, MatchStatus } from './judge'

/** 目的の一文 */
export function matchGoalText(content: Pick<MatchStepContent, 'goal' | 'maxMoves'>): string {
  return describeMatchGoal(content.goal, content.maxMoves)
}

/** 対局の前に見せる決まり（上から順に） */
export function matchRules(sfen: string, content: MatchStepContent): string[] {
  const rules: string[] = []
  rules.push(
    content.playerSide === 'sente'
      ? 'あなたは先手（▲）・下から指す'
      : 'あなたは後手（△）・下から指す',
  )
  const hand = parseSfen(sfen).capturedPieces[content.playerSide]
  const handText = HAND_PIECE_TYPES.filter((t) => (hand[t] ?? 0) > 0)
    .map((t) => `${PIECE_NAMES[t]}${(hand[t] ?? 0) > 1 ? `${hand[t]}枚` : ''}`)
    .join('・')
  if (handText) rules.push(`持ち駒: ${handText}`)
  const level = getCpuLevel(content.cpuLevel)
  const pieces = content.cpuPieces?.length
    ? `。${content.cpuPieces.map((p) => MATCH_PIECE_LABELS[p]).join('・')}だけ動かす`
    : ''
  rules.push(`駒猫の強さ: ${level.label}${pieces}`)
  rules.push('負けても何回でもやり直せる（ハートは減らない）')
  return rules
}

/** 失敗の理由の一文 */
export function matchFailText(reason: MatchFailReason | undefined, maxMoves: number): string {
  switch (reason) {
    case 'mated':
      return '駒猫に詰まされちゃったにゃ'
    case 'repetition':
      return '千日手になっちゃったにゃ'
    case 'loss':
      return '駒を損しすぎちゃったにゃ'
    default:
      return `${maxMoves}手では目的を果たせなかったにゃ`
  }
}

/** 達成したときの一文 */
export function matchClearText(status: Pick<MatchStatus, 'movesUsed'>, attempts: number): string {
  const tries = attempts <= 1 ? '1回目で' : `${attempts}回目で`
  return `${tries}、${status.movesUsed}手で目的を果たしたにゃ！`
}

/** 失敗のあとに出せるもの（ヒント・お手本・とばす）の案内 */
export function matchNextHelp(fails: number): string | null {
  if (fails >= MATCH_SKIP_AFTER_FAILS) return 'むずかしいときは、とばして先に進んでもいいにゃ'
  if (fails >= MATCH_SOLUTION_AFTER_FAILS) return 'お手本を見てから、もう一度やってみるにゃ'
  if (fails >= 1) return 'ヒントを見て、もう一度やってみるにゃ'
  return null
}

/** 対局中の、目的の進み具合（駒を取る・守りきるなど。なければ null） */
export function matchProgressText(
  content: Pick<MatchStepContent, 'goal'>,
  status: Pick<MatchStatus, 'captured' | 'balance'>,
): string | null {
  const goal = content.goal
  if (goal.type === 'capture') {
    if (goal.count !== undefined) return `取った駒 ${status.captured} / ${goal.count}`
    return `駒得 歩${Math.max(0, status.balance)}枚分 / ${goal.material}`
  }
  if (goal.type === 'survive' && goal.maxLoss !== undefined) {
    return status.balance < 0 ? `駒損 歩${-status.balance}枚分` : '駒損なし'
  }
  return null
}
